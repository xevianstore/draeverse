import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import {
  AppNotification,
  LIMITS,
  LiveInvitation,
  PlatformPublicConfig,
  UserPrivateInfo,
  UserProfile,
} from '../lib/types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  authReady: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  canCreate: boolean;
  followedUids: Set<string>;
  notifications: AppNotification[];
  unreadCount: number;
  pendingInvites: LiveInvitation[];
  platformConfig: PlatformPublicConfig;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  toggleFollow: (targetUid: string, targetName: string) => Promise<boolean>;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  updateNotificationPrefs: (prefs: Partial<Pick<UserPrivateInfo, 'notifyLiveStart' | 'notifyFollowedLive' | 'notifyGuestInvite' | 'notifyScheduledEvent'>>) => Promise<void>;
  updateProfileFields: (fields: Partial<Pick<UserProfile, 'displayName' | 'username' | 'avatarUrl' | 'bio' | 'communityId'>>) => Promise<void>;
}

const DEFAULT_CONFIG: PlatformPublicConfig = {
  maxShortDurationSec: LIMITS.DEFAULT_SHORT_DURATION_SEC,
  maxLiveParticipants: LIMITS.DEFAULT_LIVE_PARTICIPANTS,
  liveKitUrl: '',
  cloudinaryCloudName: '',
  cloudinaryUploadPreset: '',
  isPublic: true,
};

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  privateInfo: null,
  authReady: false,
  isAdmin: false,
  isStaff: false,
  canCreate: false,
  followedUids: new Set(),
  notifications: [],
  unreadCount: 0,
  pendingInvites: [],
  platformConfig: DEFAULT_CONFIG,
  signIn: async () => {},
  signOut: async () => {},
  toggleFollow: async () => false,
  markNotificationRead: async () => {},
  markAllNotificationsRead: async () => {},
  updateNotificationPrefs: async () => {},
  updateProfileFields: async () => {},
});

function makeUsername(displayName: string, uid: string): string {
  const base = displayName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'traveler';
  return `${base}_${uid.slice(0, 4)}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [followedUids, setFollowedUids] = useState<Set<string>>(new Set());
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pendingInvites, setPendingInvites] = useState<LiveInvitation[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformPublicConfig>(DEFAULT_CONFIG);

  // Startup Firestore connectivity check
  useEffect(() => {
    void testConnection();
  }, []);

  // Sync public platform config (maxShortDurationSec, maxLiveParticipants)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'platformConfig', 'public'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PlatformPublicConfig;
          setPlatformConfig({
            maxShortDurationSec: data.maxShortDurationSec || LIMITS.DEFAULT_SHORT_DURATION_SEC,
            maxLiveParticipants: data.maxLiveParticipants || LIMITS.DEFAULT_LIVE_PARTICIPANTS,
            liveKitUrl: data.liveKitUrl || '',
            cloudinaryCloudName: data.cloudinaryCloudName || '',
            cloudinaryUploadPreset: data.cloudinaryUploadPreset || '',
            isPublic: true,
          });
        }
      },
      (err) => {
        console.warn('Platform config unavailable yet:', err.message);
      }
    );
    return unsub;
  }, []);

  // Auth listener & profile bootstrapping
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setPrivateInfo(null);
        setFollowedUids(new Set());
        setNotifications([]);
        setPendingInvites([]);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', nextUser.uid);
        const snap = await getDoc(userRef);
        const isBootAdmin =
          nextUser.emailVerified && nextUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

        if (!snap.exists()) {
          const newProfile = {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || 'DRAEVERSE Member').slice(0, 80),
            username: makeUsername(nextUser.displayName || 'member', nextUser.uid),
            avatarUrl: nextUser.photoURL || '',
            bio: isBootAdmin ? 'DRAEVERSE Steward & Platform Administrator' : 'Explorer of the emerald realms.',
            role: isBootAdmin ? 'admin' : 'fan',
            isVerified: isBootAdmin,
            followerCount: 0,
            followingCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
        }

        const privRef = doc(db, 'users', nextUser.uid, 'private', 'info');
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid: nextUser.uid,
            email: nextUser.email || '',
            notifyLiveStart: true,
            notifyFollowedLive: true,
            notifyGuestInvite: true,
            notifyScheduledEvent: true,
            blockedUserIds: [],
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.error('Profile bootstrap issue:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Subscribe to signed-in user's public & private docs, follows, notifications, and live invites
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) setProfile(snap.data() as UserProfile);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubPriv = onSnapshot(
      doc(db, 'users', uid, 'private', 'info'),
      (snap) => {
        if (snap.exists()) setPrivateInfo(snap.data() as UserPrivateInfo);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`)
    );

    const followsQ = query(collection(db, 'follows'), where('followerUid', '==', uid), limit(100));
    const unsubFollows = onSnapshot(
      followsQ,
      (snap) => {
        const next = new Set<string>();
        snap.docs.forEach((d) => next.add(d.data().targetUid as string));
        setFollowedUids(next);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
    );

    const notifQ = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      limit(30)
    );
    const unsubNotifs = onSnapshot(
      notifQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const invitesQ = query(
      collection(db, 'liveInvitations'),
      where('guestUid', '==', uid),
      where('status', '==', 'pending'),
      limit(10)
    );
    const unsubInvites = onSnapshot(
      invitesQ,
      (snap) => {
        setPendingInvites(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LiveInvitation, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'liveInvitations')
    );

    return () => {
      unsubProfile();
      unsubPriv();
      unsubFollows();
      unsubNotifs();
      unsubInvites();
    };
  }, [authReady, uid]);

  const isAdmin =
    Boolean(user?.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL) ||
    profile?.role === 'admin';
  const isStaff = isAdmin || profile?.role === 'staff' || profile?.role === 'moderator';
  const canCreate = Boolean(user);

  const signIn = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const toggleFollow = useCallback(
    async (targetUid: string, targetName: string): Promise<boolean> => {
      if (!user) throw new Error('Masuk terlebih dahulu untuk mengikuti pengguna.');
      if (!targetUid || targetUid === user.uid) return false;
      const followId = `${user.uid}_${targetUid}`;
      const followRef = doc(db, 'follows', followId);
      const targetRef = doc(db, 'users', targetUid);
      const selfRef = doc(db, 'users', user.uid);
      try {
        if (followedUids.has(targetUid)) {
          await deleteDoc(followRef);
          const [targetSnap, selfSnap] = await Promise.all([
            getDoc(targetRef).catch(() => null),
            getDoc(selfRef).catch(() => null),
          ]);
          if (targetSnap?.exists() && Number(targetSnap.data().followerCount || 0) > 0) {
            await updateDoc(targetRef, {
              followerCount: increment(-1),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          if (selfSnap?.exists() && Number(selfSnap.data().followingCount || 0) > 0) {
            await updateDoc(selfRef, {
              followingCount: increment(-1),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          return false;
        }
        await setDoc(followRef, {
          followerUid: user.uid,
          targetUid,
          targetName: targetName.slice(0, 80),
          createdAt: serverTimestamp(),
        });
        const [targetSnap, selfSnap] = await Promise.all([
          getDoc(targetRef).catch(() => null),
          getDoc(selfRef).catch(() => null),
        ]);
        if (targetSnap?.exists()) {
          await updateDoc(targetRef, {
            followerCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        if (selfSnap?.exists()) {
          await updateDoc(selfRef, {
            followingCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
      }
    },
    [user, followedUids]
  );

  const markNotificationRead = useCallback(async (notifId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notifId), { isRead: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.isRead);
    if (!unread.length) return;
    const batch = writeBatch(db);
    unread.forEach((n) => batch.update(doc(db, 'notifications', n.id), { isRead: true }));
    await batch.commit();
  }, [notifications]);

  const updateNotificationPrefs = useCallback(
    async (
      prefs: Partial<
        Pick<
          UserPrivateInfo,
          'notifyLiveStart' | 'notifyFollowedLive' | 'notifyGuestInvite' | 'notifyScheduledEvent'
        >
      >
    ) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'private', 'info'), {
          ...prefs,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/private/info`);
      }
    },
    [user]
  );

  const updateProfileFields = useCallback(
    async (fields: Partial<Pick<UserProfile, 'displayName' | 'username' | 'avatarUrl' | 'bio' | 'communityId'>>) => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          ...fields,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user]
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        privateInfo,
        authReady,
        isAdmin,
        isStaff,
        canCreate,
        followedUids,
        notifications,
        unreadCount,
        pendingInvites,
        platformConfig,
        signIn,
        signOut,
        toggleFollow,
        markNotificationRead,
        markAllNotificationsRead,
        updateNotificationPrefs,
        updateProfileFields,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

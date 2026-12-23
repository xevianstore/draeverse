import { collection, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function loadStarterRealmData(actorUid: string, actorName: string): Promise<{ created: boolean; message: string }> {
  try {
    const sentinelRef = doc(db, 'communities', 'emerald-conservatory');
    const existing = await getDoc(sentinelRef);
    const hasCore = existing.exists();

    const chatSentinel = doc(db, 'chatRooms', 'lounge-utama');
    const hasSocial = (await getDoc(chatSentinel)).exists();

    if (hasCore && hasSocial) {
      return { created: false, message: 'Data awal Draevens Ent sudah dimuat sebelumnya.' };
    }

    const batch = writeBatch(db);

    if (!hasCore) {
      // Pengumuman Resmi Pembukaan
      batch.set(doc(collection(db, 'notices'), 'welcome-gate-launch'), {
        title: 'Selamat Datang di DRAEVERSE — Draevens Ent',
        body: `Halo, ${actorName}. DRAEVERSE adalah aplikasi resmi penggemar dan artis Draevens Ent. Sekarang tersedia fitur Diskusi, Chat grup & DM, Video & Shorts, dan Live multi-guest.`,
        category: 'Announcement',
        authorUid: actorUid,
        isPinned: true,
        isPublic: true,
        createdAt: serverTimestamp(),
      });

      // Konfigurasi Publik Platform
      batch.set(doc(db, 'platformConfig', 'public'), {
        maxShortDurationSec: 180,
        maxLiveParticipants: 4,
        liveKitUrl: '',
        isPublic: true,
        updatedAt: serverTimestamp(),
      });
    }

    if (!hasSocial) {
      // 3 Ruang Chat Publik Dasar (bisa dikustomisasi langsung di halaman Chat)
      batch.set(doc(db, 'chatRooms', 'lounge-utama'), {
        name: 'Lounge Utama',
        description: 'Ruang ngobrol santai untuk seluruh penggemar dan artis Draevens Ent.',
        kind: 'public',
        topic: 'Umum',
        accentColor: 'emerald',
        participantUids: [],
        createdByUid: actorUid,
        lastMessageText: 'Selamat datang di Lounge Utama DRAEVERSE!',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'chatRooms', 'obrolan-artis'), {
        name: 'Ruang Artis & Q&A',
        description: 'Diskusi langsung seputar jadwal, balik layar, dan pertanyaan untuk artis.',
        kind: 'public',
        topic: 'Artis',
        accentColor: 'forest',
        participantUids: [],
        createdByUid: actorUid,
        lastMessageText: 'Tulis pertanyaanmu untuk sesi Q&A berikutnya!',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'chatRooms', 'diskusi-musik'), {
        name: 'Diskusi Musik & Shorts',
        description: 'Berbagi rekomendasi lagu, cover vokal, dan video terbaru.',
        kind: 'public',
        topic: 'Musik',
        accentColor: 'ocean',
        participantUids: [],
        createdByUid: actorUid,
        lastMessageText: 'Lagu apa yang paling sering kamu putar hari ini?',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });

      // 1 Postingan Sambutan Resmi
      batch.set(doc(db, 'posts', 'welcome-post-draevens'), {
        authorUid: actorUid,
        authorName: 'DRAEVERSE Official',
        authorHandle: 'draevensent',
        authorAvatar: '',
        authorRole: 'admin',
        content: 'Halo semua! Ruang Diskusi & Chat resmi Draevens Ent sudah aktif. Tulis sapaan pertama kalian di bawah ini! #DRAEVERSE #DraevensEnt',
        topic: 'Umum',
        hashtags: ['draeverse', 'draevensent'],
        likesCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        isPinned: true,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { created: true, message: 'Ruang Chat dasar dan postingan sambutan berhasil dimuat!' };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'chatRooms/lounge-utama');
  }
}

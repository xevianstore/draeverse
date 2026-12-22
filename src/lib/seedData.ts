import { collection, doc, getDoc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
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
    const now = Date.now();

    if (!hasCore) {
      // 3 Komunitas Resmi Draevens Ent
      batch.set(doc(db, 'communities', 'emerald-conservatory'), {
        name: 'Emerald Sanctuary',
        slug: 'emerald-conservatory',
        description: 'Komunitas vokalis resmi Draevens Ent untuk balada akustik, cover vokal, dan sesi dengar malam.',
        crestType: 'botanical',
        bannerUrl: '',
        memberCount: 1284,
        isFeatured: true,
        isPublic: true,
        createdByUid: actorUid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'communities', 'ivory-pavilion'), {
        name: 'Obsidian Stage',
        slug: 'ivory-pavilion',
        description: 'Arena penampilan untuk koreografer, penari solo, dan klip panggung vertikal Draevens Ent.',
        crestType: 'emerald',
        bannerUrl: '',
        memberCount: 942,
        isFeatured: true,
        isPublic: true,
        createdByUid: actorUid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'communities', 'gilded-lyre'), {
        name: 'Gilded Lyre Order',
        slug: 'gilded-lyre',
        description: 'Wadah penulis lagu, komposer, dan produser musik resmi Draevens Ent.',
        crestType: 'gold',
        bannerUrl: '',
        memberCount: 718,
        isFeatured: true,
        isPublic: true,
        createdByUid: actorUid,
        createdAt: serverTimestamp(),
      });

      // 2 Artis Resmi Draevens Ent
      batch.set(doc(db, 'artists', 'lyra-valen'), {
        ownerUid: actorUid,
        stageName: 'Lyra Valen',
        handle: 'lyravalen',
        kind: 'artist',
        communityId: 'emerald-conservatory',
        communityName: 'Emerald Sanctuary',
        avatarUrl: '',
        bannerUrl: '',
        bio: 'Vokalis utama di bawah naungan Draevens Ent, dikenal lewat balada fantasi dan konser akustik live.',
        isVerified: true,
        isFeatured: true,
        isPublic: true,
        followerCount: 14800,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'artists', 'veridian-ensemble'), {
        ownerUid: actorUid,
        stageName: 'Veridian Unit',
        handle: 'veridian',
        kind: 'group',
        communityId: 'ivory-pavilion',
        communityName: 'Obsidian Stage',
        avatarUrl: '',
        bannerUrl: '',
        bio: 'Grup penampilan resmi 4 anggota dari Draevens Ent yang memadukan koreografi tajam dan vokal live.',
        isVerified: true,
        isFeatured: true,
        isPublic: true,
        followerCount: 9320,
        createdAt: serverTimestamp(),
      });

      // 2 Jadwal Live
      batch.set(doc(db, 'scheduledLives', 'evening-glasshouse-recital'), {
        hostUid: actorUid,
        hostName: 'Lyra Valen',
        hostAvatar: '',
        communityId: 'emerald-conservatory',
        communityName: 'Emerald Sanctuary',
        title: 'Live Akustik Tengah Malam',
        description: 'Sesi vokal intim bersama Lyra Valen dengan tanya jawab penggemar dan kejutan duet multi-guest.',
        coverUrl: '',
        scheduledAt: Timestamp.fromMillis(now + 1000 * 60 * 60 * 18),
        reminderCount: 0,
        status: 'upcoming',
        isPublic: true,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'scheduledLives', 'pavilion-choreo-workshop'), {
        hostUid: actorUid,
        hostName: 'Veridian Unit',
        hostAvatar: '',
        communityId: 'ivory-pavilion',
        communityName: 'Obsidian Stage',
        title: 'Latihan Tari & Ngobrol Bareng',
        description: 'Sesi latihan split-screen bersama anggota Veridian Unit dari Draevens Ent.',
        coverUrl: '',
        scheduledAt: Timestamp.fromMillis(now + 1000 * 60 * 60 * 42),
        reminderCount: 0,
        status: 'upcoming',
        isPublic: true,
        createdAt: serverTimestamp(),
      });

      // 2 Pengumuman Resmi
      batch.set(doc(collection(db, 'notices'), 'welcome-gate-launch'), {
        title: 'Selamat Datang di DRAEVERSE — Draevens Ent',
        body: `Halo, ${actorName}. DRAEVERSE adalah aplikasi resmi penggemar dan artis Draevens Ent. Sekarang tersedia fitur Diskusi (seperti X), Chat ruang publik & DM, Shorts vertikal, dan Live multi-guest.`,
        category: 'Announcement',
        authorUid: actorUid,
        isPinned: true,
        isPublic: true,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(collection(db, 'notices'), 'winter-conservatory-festival'), {
        title: 'Pendaftaran Showcase Musim Ini Dibuka',
        body: 'Penggemar dan artis resmi dapat mengunggah video Shorts 9:16 (maks. 180 detik) untuk tampil di beranda utama.',
        category: 'Event',
        authorUid: actorUid,
        isPinned: false,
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
      // 3 Ruang Chat Publik
      batch.set(doc(db, 'chatRooms', 'lounge-utama'), {
        name: 'Lounge Utama',
        description: 'Ruang ngobrol santai untuk seluruh penggemar dan artis Draevens Ent.',
        kind: 'public',
        topic: 'Umum',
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
        participantUids: [],
        createdByUid: actorUid,
        lastMessageText: 'Tulis pertanyaanmu untuk sesi Q&A berikutnya!',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'chatRooms', 'diskusi-musik'), {
        name: 'Diskusi Musik & Shorts',
        description: 'Berbagi rekomendasi lagu, cover vokal, dan tantangan tari terbaru.',
        kind: 'public',
        topic: 'Musik',
        participantUids: [],
        createdByUid: actorUid,
        lastMessageText: 'Lagu apa yang paling sering kamu putar hari ini?',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });

      // 2 Postingan Diskusi ala X
      batch.set(doc(db, 'posts', 'welcome-post-draevens'), {
        authorUid: actorUid,
        authorName: 'DRAEVERSE Official',
        authorHandle: 'draevensent',
        authorAvatar: '',
        authorRole: 'admin',
        content: 'Halo semua! Fitur Diskusi & Chat resmi Draevens Ent sudah aktif. Tulis sapaan pertama kalian atau sebutkan artis favorit di bawah ini! #DRAEVERSE #DraevensEnt',
        topic: 'Umum',
        hashtags: ['draeverse', 'draevensent'],
        likesCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        isPinned: true,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'posts', 'sample-qa-lyra'), {
        authorUid: actorUid,
        authorName: 'Lyra Valen',
        authorHandle: 'lyravalen',
        authorAvatar: '',
        authorRole: 'artist',
        content: 'Lagi siapin daftar lagu buat sesi Live Akustik nanti malam. Ada request lagu atau pertanyaan yang pengen kalian bahas di kolom balasan? #Akustik #TanyaJawab',
        topic: 'Tanya Jawab',
        hashtags: ['akustik', 'tanyajawab'],
        likesCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        isPinned: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { created: true, message: 'Data awal Draevens Ent, ruang Chat, dan Diskusi berhasil dimuat!' };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'communities/emerald-conservatory');
  }
}

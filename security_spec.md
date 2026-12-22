# DRAEVERSE Security Specification (Payload-First TDD)

## 1. Core Data Invariants
1. **No Self-Assigned Privileges**: Creating a `users/{userId}` document must force `role == 'fan'` and `isVerified == false` (unless performed by an authenticated, email-verified admin). Users can never update `role` or `isVerified`.
2. **PII Isolation**: Emails, notification preferences, and blocked-user lists live strictly in `users/{userId}/private/info` and are readable/writable only by the owning UID or verified admin.
3. **Immutable Ownership & Timestamps**: `creatorUid`, `hostUid`, `authorUid`, `userId`, `followerUid`, `reporterUid`, and `createdAt` cannot be modified after creation.
4. **No Shadow Fields**: Every `create` validates exact `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` validates `affectedKeys().hasOnly(...)`.
5. **Path Hardening**: All single-document operations (`get`, `create`, `update`, `delete`) validate `isValidId(docId)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).
6. **LiveKit Secret Isolation**: `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` never live in Firestore or browser bundles. Only the Express server reads and signs tokens.
7. **Terminal State Protection**: Once a `liveStreams` document transitions to `ended`, non-admin users cannot revert it to `live` or `preparing`.
8. **Query Scoping**: `notifications`, `reports`, `users/{uid}/private/info`, and `liveInvitations` enforce owner/participant checks directly in `allow list`.

## 2. Dirty Dozen Malicious Payloads
1. **Role Escalation on Signup**: `{ uid: "u1", role: "admin", isVerified: true, ... }` -> DENIED (`role != 'fan'`).
2. **Self-Verification Update**: `updateDoc(users/u1, { isVerified: true })` -> DENIED (`affectedKeys` blocks `isVerified`).
3. **Cross-User PII Read**: `getDoc(users/victim/private/info)` as `attacker` -> DENIED.
4. **Shadow Field Injection on Short**: `{ ..., isFeatured: true, extraHack: 1 }` -> DENIED (`hasOnly`).
5. **Spoofed Video Comment Author**: `{ videoId: "v1", authorUid: "victim", ... }` -> DENIED (`authorUid == request.auth.uid`).
6. **Oversized ID Poisoning**: `setDoc(shortVideos/<1500 char id>, ...)` -> DENIED (`isValidId`).
7. **Unverified Admin Email Spoof**: token email matches admin, `email_verified: false` -> DENIED.
8. **Orphan Live Message on Ended Stream**: create `liveMessages` with `streamId` whose status is `ended` -> DENIED.
9. **Unauthorized Guest Removal / Stream End**: viewer tries `updateDoc(liveStreams/s1, { status: 'ended' })` -> DENIED.
10. **Revert Ended Live Stream**: host tries `updateDoc(liveStreams/ended1, { status: 'live' })` -> DENIED.
11. **Blanket Notification Scraping**: viewer runs `getDocs(collection(db, 'notifications'))` without `recipientUid == uid` -> DENIED.
12. **Mutating Platform Limits as Non-Admin**: fan runs `updateDoc(platformConfig/public, { maxShortDurationSec: 99999 })` -> DENIED.

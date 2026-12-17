# Security Specification — AppCollectie Firestore Rules

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and its subcollections (`studio`, `sudoku`, `kijkkompas`) is readable and writable exclusively by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. **Master Gate Relational Sync**: No subcollection document (`studio/current`, `sudoku/current`, `kijkkompas/current`) may be read or written unless the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid`.
3. **Immutable Identity & Timestamps**: `ownerId` and `createdAt` can never be changed after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
4. **Strict Schema & Bounds**: Every write validates exact required/allowed keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), strict string lengths and regex patterns (`^[a-zA-Z0-9_\-]+$`, `^[0-9]{81}$`, `^[1-9]{81}$`), numeric ranges, and bounded array lengths with element-type guards.
5. **No Blanket Reads / No Listing**: Zero `allow list` rules exist; all documents are accessed directly by deterministic ID (`current`).

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Cross-User Read**: User B attempts `get` on `/users/userA/kijkkompas/current`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create` on `/users/userA`.
3. **Identity Spoofing on Create**: User A creates `/users/userA` with `{ ownerId: "userB", ... }`.
4. **Shadow Field Injection**: User A creates `/users/userA` with an extra ghost key `{ isAdmin: true }`.
5. **Client Timestamp Forgery**: User A creates `/users/userA/studio/current` with a backdated `createdAt` instead of `serverTimestamp()`.
6. **Immutable Field Tampering**: User A updates `/users/userA/sudoku/current` attempting to modify `ownerId` or `createdAt`.
7. **Orphaned Subcollection Write**: User A writes `/users/userA/studio/current` before `/users/userA` exists.
8. **ID Poisoning**: User A attempts to write `/users/userA/studio/bad$id_too_long...` (invalid `docId` != `'current'`).
9. **Sudoku Grid Poisoning**: User A writes `/users/userA/sudoku/current` with `puzzleStr: "invalid"` (fails 81-digit regex).
10. **Array Exhaustion (Denial of Wallet)**: User A writes `/users/userA/studio/current` with 25 tracks (exceeds `<= 24` limit) or non-map first element.
11. **Value Poisoning on Update**: User A updates `/users/userA/studio/current` with `bpm: 9999` or `scale: "<100-char string>"`.
12. **Blanket Collection Listing**: User A attempts `list` on `/users` or `/users/userA/kijkkompas`.

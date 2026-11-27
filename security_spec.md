# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Verified Authentication Gate**: Every read and write on user collections requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Author Identity Integrity**: All documents (`cornerNotes`, `noteComments`, `frontPolaroids`, `constellationStars`, `constellationLines`, `savedConstellations`, `cornerStatuses`) enforce `authorUid == request.auth.uid` on creation and immutability of `authorUid` and `createdAt` on updates.
3. **Referential Consistency**:
   - `noteComments` cannot be created unless `/cornerNotes/$(noteId)` exists.
   - `constellationLines` cannot be created unless both `/constellationStars/$(fromStarId)` and `/constellationStars/$(toStarId)` exist and `fromStarId != toStarId`.
4. **Strict Payload Boundaries**: Every string, array, and coordinate field enforces explicit type checks and `.size()` / numeric bounds, plus `keys().hasAll(...) && keys().hasOnly(...)` on creation and `affectedKeys().hasOnly(...)` on updates.
5. **Path Hardening**: All document IDs enforce `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. Dirty Dozen Attack Payloads
1. **Unauthenticated Write**: Create `cornerNotes/n1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Create `cornerNotes/n1` with `email_verified: false` matching admin email -> `PERMISSION_DENIED`.
3. **Author UID Spoofing**: Create `cornerNotes/n1` with `authorUid: "victim-uid"` != `request.auth.uid` -> `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: Create `frontPolaroids/p1` adding `"isAdmin": true` -> `PERMISSION_DENIED`.
5. **Timestamp Forgery**: Create `constellationStars/s1` with `createdAt` set to a client-chosen past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Create `cornerNotes/` with a 500-char ID or invalid characters -> `PERMISSION_DENIED`.
7. **Orphaned Comment**: Create `noteComments/c1` referencing non-existent `noteId: "does_not_exist"` -> `PERMISSION_DENIED`.
8. **Orphaned Constellation Line**: Create `constellationLines/l1` referencing missing star IDs -> `PERMISSION_DENIED`.
9. **Unauthorized Update-Gap**: Non-author attempts to overwrite `bodyHtml` of someone else's `cornerNotes/n1` -> `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: Author updates `cornerNotes/n1` attempting to alter `createdAt` or `authorUid` -> `PERMISSION_DENIED`.
11. **Denial-of-Wallet Oversized String**: Create `cornerNotes/n1` with `title` > 120 chars or `bodyText` > 8000 chars -> `PERMISSION_DENIED`.
12. **Blanket Query Scraping**: Query `cornerNotes` without `visibility == 'shared'` filter -> `PERMISSION_DENIED`.

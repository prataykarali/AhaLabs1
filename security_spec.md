# Firestore Security Specification (Phase 0 TDD)

## Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`boards`, `scratchpads`, `courses`, `roadmaps`) is owned exclusively by `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. Path IDs (`userId`, `boardId`, `scratchpadId`, `courseId`, `roadmapId`) must match `^[a-zA-Z0-9_\-]+$` and stay `<= 128` characters.
3. Student drawings (`scratchpads`) are isolated in their own subcollection and never modify AI lecture steps.
4. `createdAt` and `ownerId` / `uid` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. No shadow fields are permitted (`keys().hasOnly(...)` on create and `diff(existing()).affectedKeys().hasOnly(...)` on update).

## Adversarial Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/u1/boards/b1`.
2. Unverified email token (`email_verified: false`) attempting create on `/users/u1`.
3. Cross-tenant read/list on `/users/u2/roadmaps`.
4. Path traversal ID `../admin` on `/users/{userId}/boards/{boardId}`.
5. Oversized `> 128` char document ID on `scratchpads`.
6. Ghost shadow field `isAdmin: true` injected on `UserProfile` create.
7. Owner ID spoofing (`ownerId: "victim"`) when writing to `/users/attacker/boards/b1`.
8. Mutating immutable `createdAt` or `ownerId` during `update`.
9. Client-forged past `updatedAt` timestamp (`!= request.time`).
10. Unbounded array (`steps.size() > 60` or `annotations.size() > 250`) resource exhaustion payload.
11. Invalid `planMode: "arbitrary"` or `mode: "hack"` enum injection.
12. Deleting another user's `scratchpads` or `roadmaps` document.

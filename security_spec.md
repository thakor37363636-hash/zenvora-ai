# ZENVORA AI Firestore Security Specification

## 1. Data Invariants
1. A user document `/users/{userId}` can only be read, created, or updated by the verified owner (`request.auth.uid == userId` and `request.auth.token.email_verified == true`).
2. A conversation `/users/{userId}/conversations/{conversationId}` must belong to the parent `userId` (`incoming().userId == userId`), enforce valid IDs, strict field allowlists, valid `AgentId`, and server timestamps (`request.time`).
3. A message `/users/{userId}/conversations/{conversationId}/messages/{messageId}` can only be created if the parent conversation exists (`exists(...)`) and belongs to `request.auth.uid`, with immutable `id`, `conversationId`, `userId`, and `createdAt`.
4. A task plan `/users/{userId}/taskPlans/{planId}` cannot be mutated once `status` reaches `'completed'` (terminal state lock), and must preserve `userId`, `conversationId`, and `createdAt`.
5. A memory entry `/users/{userId}/memories/{memoryId}` is strictly private to `request.auth.uid`, bounded in string sizes, and protected against shadow fields.
6. All `list` operations on `/conversations`, `/messages`, `/taskPlans`, and `/memories` require `resource.data.userId == request.auth.uid` so client queries must filter by `where('userId', '==', userId)` and never bypass owner isolation.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/u1/conversations/c1` -> DENIED.
2. Unverified email user (`email_verified: false`) writing `/users/u1` -> DENIED.
3. Cross-user access: `u2` reading `/users/u1/memories/m1` -> DENIED.
4. Identity spoofing: `u1` creating conversation with `userId: "u2"` -> DENIED.
5. Shadow field injection: `u1` creating conversation with `{ ..., isAdmin: true }` -> DENIED.
6. Oversized ID poisoning: document ID > 128 chars or containing `/` or spaces -> DENIED.
7. Oversized payload DoW: `content` > 50000 chars on message or > 5000 on memory -> DENIED.
8. Client timestamp tampering: `createdAt` != `request.time` -> DENIED.
9. Orphaned message creation: creating message under non-existent `conversationId` -> DENIED.
10. Immutable field tampering on update: changing `createdAt` or `userId` on conversation or memory update -> DENIED.
11. Terminal state bypass: updating a `TaskPlan` after `status == 'completed'` -> DENIED.
12. Unconstrained or cross-user query scraping: `list` on `/users/u1/memories` by `u2`, or `list` without `where('userId', '==', uid)` -> DENIED.


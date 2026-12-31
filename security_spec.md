# SocietyMitra Firestore Security Specification

## 1. Data Invariants
- Every user profile at `/users/{userId}` is strictly isolated to `userId == request.auth.uid` (or verified bootstrapped admin `sabatasantanu@gmail.com`).
- Non-admin users cannot self-assign `role: 'admin'` or `'super_admin'` on profile creation or update.
- Every society workspace at `/workspaces/{ownerId}` is strictly owned by `ownerId == request.auth.uid` (or verified admin).
- Every subcollection record under `/workspaces/{ownerId}/<collection>/{docId}` requires:
  - Authenticated user with `email_verified == true`
  - Valid regex document IDs on single-document operations (`get`, `create`, `update`, `delete`)
  - Parent workspace existence and ownership verification (`get(/databases/$(database)/documents/workspaces/$(ownerId)).data.ownerId == request.auth.uid`)
  - Strict key allowlists (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update)
  - Server timestamp integrity (`request.time`) and immutable `ownerId`, `numId`, `createdAt`
  - Explicit `resource.data.ownerId == request.auth.uid` check on `allow list`

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice` or `/workspaces/alice/residents/1`
2. Unverified email (`email_verified: false`) pretending to be `sabatasantanu@gmail.com`
3. Privilege escalation: creating `/users/bob` with `role: "admin"`
4. Cross-tenant read: Alice listing `/workspaces/bob/invoices`
5. Cross-tenant write: Alice creating `/workspaces/bob/notices/1`
6. Shadow field injection on create: adding `isAdmin: true` to `/workspaces/alice/notices/1`
7. Shadow field injection on update: adding `extra: "hack"` in update payload
8. Client timestamp spoofing: creating record with `createdAt: "2020-01-01"`
9. Immutable field mutation: changing `ownerId` or `numId` on update
10. ID poisoning: creating doc with ID containing special characters or >128 chars
11. Orphaned record write: writing `/workspaces/nonexistent/notices/1` without parent workspace
12. Value poisoning: setting `payload` to a string/array or >45 keys

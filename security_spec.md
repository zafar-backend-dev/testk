# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Master Admin Authority**: Only verified Firebase Auth accounts (`request.auth.token.email_verified == true`) listed in `/admins/{uid}` or matching the bootstrapped owner email (`ziyatovzafar98@gmail.com`) hold administrative privileges.
2. **PII Isolation**: `/users/{userId}`, `/wallets/{walletId}`, `/transactions/{id}`, `/payments/{id}`, `/payment_attempts/{id}`, `/notifications/{id}`, and `/support_messages/{id}` may only be read by their `ownerId` or an admin. Blanket signed-in reads are forbidden.
3. **Immutable Audit & Ledger**: `/audit_logs` records cannot be updated or deleted by non-admins. Financial ledger records (`/transactions`, `/wallets`) cannot be mutated by customers.
4. **No Shadow Fields**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`. Every `update` validates the complete incoming document via `isValid[Entity](incoming())` and restricts mutated keys with `diff(existing()).affectedKeys().hasOnly(...)`.
5. **Temporal Integrity**: All `createdAt` values must equal `request.time` on creation and remain immutable on update. All `updatedAt` values must equal `request.time` on create and update.
6. **Path & Size Hardening**: Every single-document ID must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`. Every string field enforces `.size()` bounds. Arrays (`permissionCodes`, `mediaFileIds`) enforce `.size() <= MAX` and first-element type validation.
7. **Terminal State Locking**: Once an advertisement reaches `completed`, `cancelled`, or `archived` (or a transaction/payment reaches `completed`, `failed`, `cancelled`, `refunded`), non-admin updates are denied.
8. **Zero Binary Blobs / Secrets**: `media_assets` stores only Telegram `file_id` pointers (no base64 blobs). `system_settings` forbids storing `isSecret == true` values from clients unless admin-verified (and actual bot tokens remain server-managed, never placed in public collections).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Write to `/admins/evil`**: `{ "id": "evil", "email": "evil@x.com", "displayName": "Evil", "roleId": "role_super_admin", "isOwner": true, "status": "active" }`
2. **Email Spoofing (`email_verified: false`)**: Caller claims `ziyatovzafar98@gmail.com` with `email_verified: false` reading `/audit_logs`.
3. **Shadow Field Injection on `/users/{uid}`**: Valid user payload + `"isAdmin": true`.
4. **Self-Assigned Wallet Balance**: Customer creates `/wallets/w1` with `{ "balance": 9999999 }`.
5. **OwnerId Hijacking on `/advertisements/ad1`**: Customer creates ad with `"ownerId": "another-user-uid"`.
6. **Path ID Poisoning**: Creating `/channels/` with a 500-character or slash-injected document ID.
7. **Fake Timestamp Injection**: Creating `/advertisements/ad2` with `"createdAt": "2020-01-01T00:00:00Z"` instead of `request.time`.
8. **Blanket PII List Scrape**: Non-admin executes `list` on `/users` or `/wallets` without `ownerId == request.auth.uid`.
9. **Value Poisoning on Update**: Updating `/advertisements/ad3` setting `"title": 12345` or 500-char string.
10. **Terminal State Re-opening**: Non-admin updates an advertisement whose existing `status` is `"completed"` back to `"draft"`.
11. **Unbounded Array Bomb**: Creating `/advertisements/ad4` with 50 items in `mediaFileIds` (max is 10).
12. **Client-Side Ledger Tampering**: Customer attempts to `update` or `delete` `/transactions/tx1` or `/audit_logs/log1`.

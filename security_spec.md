# Security Spec — Deep & Musu X FF Store (Firestore)

## 1. Data Invariants
1. Only verified admins (`request.auth.token.email_verified == true` matching `soumya721429@gmail.com` or registered in `/admins/{uid}`) may create, update, or delete `/accounts`, `/settings`, `/auditLogs`, or `/admins`.
2. Buyers may read public `/accounts`, `/settings/rules`, `/settings/meta`, known `/media/{mediaId}` assets, and `published` `/reviews`. Hidden reviews and ALL `/orders` and `/auditLogs` remain strictly hidden from non-admins.
3. Buyers may create `/reviews` permanently (with or without an order reference) only with `status == 'published'`, `isStoreSeed == false`, bounded strings, rating `1..5`, and server `createdAt == request.time`.
4. Buyers may upload `/media/{mediaId}` only when `kind == 'review'` with strict JPEG/PNG/WebP base64 header and `<= 920KB` size cap. `kind == 'account'` media uploads are admin-only.
5. Buyers may create `/orders/{orderId}` only with `status == 'reserved'`, `createdAt == request.time`, and an existing `/accounts/{accountId}` parent document.
6. Every document ID path variable is validated with `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, `<= 128` chars).
7. Every write operation validates strict keys (`hasAll` + `hasOnly`), types, and string/array size limits via standalone `isValid*` helper functions.
8. Once an account is edited or a review is submitted, no TTL/cleanup logic deletes it; only an authenticated admin can modify or remove it.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Account Edit**: `update /accounts/nexz-x { price: 1 }` without admin auth.
2. **Email Spoof Attack**: `update /accounts/nexz-x` with `email: 'soumya721429@gmail.com'` and `email_verified: false`.
3. **Self-Assigned Admin Role**: `create /admins/attacker { uid: 'attacker', role: 'admin', email: 'evil@test.com' }`.
4. **Shadow Field Injection on Review**: `create /reviews/r1 { ...valid, isAdmin: true }`.
5. **Hidden Review Snooping**: `get /reviews/hidden1` as unauthenticated user when `status == 'hidden'`.
6. **Public Order PII Scraping**: `list /orders` or `get /orders/ord1` as unauthenticated buyer.
7. **Orphan Order Creation**: `create /orders/o1 { ...valid, accountId: 'does-not-exist' }`.
8. **Fake Timestamp Spoofing**: `create /reviews/r2 { ...valid, createdAt: '2020-01-01' }`.
9. **Account Media Spoofing by Buyer**: `create /media/m1 { ...valid, kind: 'account' }` without admin auth.
10. **Oversized/Non-Image Media Payload**: `create /media/m2 { ...valid, kind: 'review', dataUrl: 'text/html;...' }`.
11. **ID Poisoning Attack**: `create /reviews/<1500-char-id>` or invalid characters (`../bad`).
12. **Rule Tampering by Non-Admin**: `update /settings/rules { noticeBanner: 'HACKED' }`.

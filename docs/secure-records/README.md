# Secure Records Phase 1 — draft, not deployable

Issue #95. No live records, Drive dependency, production configuration, or reveal API in this checkpoint. This repository is public; all examples are fictional.

## What is being prepared
- `schema-review.sql`: deny-by-default design for records, devices, utility/vendor accounts, ciphertext versions, per-record permissions, audit metadata and document references.
- `record-draft.cjs`: narrow metadata-only intake contract with synthetic tests. It rejects unexpected fields and starts new records unverified. It is not an authentication or persistence mechanism.
- First release: staff-only create, verify, search, reveal, rotate/revoke and individual document import; no bulk export and no ChatGPT plaintext. A separate connector may locate metadata/deep links after independent consent. Ops works without Drive or ChatGPT.

## Confirmed integration
Live metadata only: `public.properties.id`, `public.units.id/property_id`, and `public.staff_memberships.user_id/role/is_active` exist. Use existing cloud.js staff session, not another login. Private DB schema cannot be exposed through generic REST. No staff role grants at this checkpoint. Initial storage choice for review is envelope encryption (AES-GCM with unique per-key nonce, authenticated context binding record ID/version/type, server-managed wrapped per-record keys). Evaluate Vault as alternative; no generic access to vault.decrypted_secrets. Key custody/rotation/recovery and provider availability are unresolved, so this is deliberately not an encrypted write implementation.

## Import and reveal contract
1. Staff searches exact property/unit from existing portfolio, selects a separately registered device, or selects an authorized account; unresolved/duplicate mappings stop. Never infer a device identity from an address alone.
2. Staff selects source kind and enters verified value only via protected UI after activation. No secrets in metadata, local/session storage, URLs, chat, logs or frontend bundle. Owner-supplied and transcript-derived values remain unverified until independently reviewed.
3. Server revalidates current staff session, active membership, explicit record capability, scope, step-up MFA, record version/status/expiry, and purpose on every operation. Deny OAuth task-client tokens. No client-supplied role as authority. Reject cross-property unit/device combinations in database transaction.
4. Encrypt and persist with an atomic metadata/version and audit transaction. Audit access decisions without plaintext; require durable audit before returning any protected payload. Implement rate limits, replay checks, concurrency/rotation rules, and revocation. No reveal for stale, revoked, unverified, or unauthorized records.
5. Private files: opaque storage object keys, server-authorized upload/download, private bucket and scoped object policies; integrity hash, version and safe filename. No public links or search indexing of secret document contents.
6. Browser: default masked, explicit reveal, brief transient display and clear on sign-out/navigation; no cache, analytics or service worker. Server uses no-store. Metadata must not expose actual account identifiers or secrets.
7. Future ChatGPT: safe metadata and authenticated Ops link only; no raw codes in tool responses, no general SQL workaround, and no Drive dependency.

## Release gates
- Create migration with Supabase CLI on a disposable project; inspect exact FKs, unique constraints, RLS and role grants; add DB-enforced matching of unit/device/record kind/account type, source review and version transitions. The current SQL candidate is incomplete on these cross-table invariants.
- Implement server-side encryption and key recovery; define private least-privilege service identity and narrow API, atomic audit, current session checks, MFA and explicit scoped grants. No service-role shortcut.
- Run disposable migration/rollback, anonymous/nonstaff/cross-unit/revoked/expired tests, duplicate and race checks, synthetic crypto and file round-trip, browser leak/security and workflow inventory tests. Private bucket and UI not yet created.
- Review code, exact migration, storage and grants, then obtain separate approval for production deployment. Only then authorize one verified real-record import via the protected staff UI.
- No real information supplied in conversation is seeded, stored in Git, or migrated during this PR.

## References
- https://supabase.com/docs/guides/database/vault
- https://supabase.com/docs/guides/storage/buckets/fundamentals
- https://supabase.com/docs/guides/database/postgres/row-level-security

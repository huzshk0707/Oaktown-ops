-- REVIEW CANDIDATE ONLY. Not a Supabase migration. Never run on live data.
-- Use the Supabase CLI to generate a new migration after review and disposable tests.
-- Private schema; no app/API role can read or write anything at this checkpoint.
begin;
create schema oaktown_secure;
revoke all on schema oaktown_secure from public, anon, authenticated, service_role;
alter default privileges in schema oaktown_secure revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema oaktown_secure revoke execute on functions from public, anon, authenticated, service_role;

create table oaktown_secure.accounts (
 id uuid primary key default gen_random_uuid(),
 -- Opaque label selected by an authorized administrator; no account number or verifier.
 account_type text not null check(account_type in ('utility','vendor')),
 created_at timestamptz not null default now()
);
create table oaktown_secure.devices (
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id),
 unit_id uuid references public.units(id),
 kind text not null check(kind in ('lockbox','door','gate')),
 created_at timestamptz not null default now()
);
-- Unit/property membership must be validated atomically before insert/update:
-- foreign keys alone do not ensure that the unit belongs to the selected property.
create table oaktown_secure.records (
 id uuid primary key default gen_random_uuid(),
 device_id uuid references oaktown_secure.devices(id),
 account_id uuid references oaktown_secure.accounts(id),
 kind text not null check(kind in ('lockbox','door','gate','utility_reference','utility_verifier','vendor_reference')),
 source_kind text not null check(source_kind in ('owner_confirmation','staff_report','legacy_document','transcript')),
 status text not null default 'unverified' check(status in ('unverified','verified','revoked','superseded')),
 verified_by uuid references public.staff_memberships(user_id),
 verified_at timestamptz,
 expires_at timestamptz,
 version integer not null default 1 check(version > 0),
 created_at timestamptz not null default now(),
 created_by uuid not null references public.staff_memberships(user_id),
 check((kind in ('lockbox','door','gate') and device_id is not null and account_id is null)
    or (kind in ('utility_reference','utility_verifier','vendor_reference') and account_id is not null and device_id is null)),
 check(status <> 'verified' or (verified_by is not null and verified_at is not null))
);
create unique index secure_current_device_kind on oaktown_secure.records(device_id,kind) where status in ('verified','unverified') and device_id is not null;
create unique index secure_current_account_kind on oaktown_secure.records(account_id,kind) where status in ('verified','unverified') and account_id is not null;

-- Provisional envelope-encryption model: separate ciphertext and wrapped key.
-- No plaintext columns. Exact encryption/key custody and authenticated context
-- must be reviewed and tested before any payload writes are enabled.
create table oaktown_secure.payloads (
 record_id uuid not null references oaktown_secure.records(id),
 version integer not null check(version > 0),
 ciphertext bytea not null check(octet_length(ciphertext) >= 16),
 nonce bytea not null check(octet_length(nonce) = 12),
 wrapped_key bytea not null check(octet_length(wrapped_key) > 0),
 key_version integer not null check(key_version > 0),
 primary key(record_id,version)
);
create table oaktown_secure.record_grants (
 record_id uuid not null references oaktown_secure.records(id),
 staff_id uuid not null references public.staff_memberships(user_id),
 capability text not null check(capability in ('metadata','reveal','edit','document')),
 granted_by uuid not null references public.staff_memberships(user_id),
 granted_at timestamptz not null default now(),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 primary key(record_id,staff_id,capability),
 check(expires_at > granted_at)
);
create table oaktown_secure.audit_events (
 id uuid primary key default gen_random_uuid(),
 record_id uuid references oaktown_secure.records(id),
 actor_id uuid not null references public.staff_memberships(user_id),
 action text not null check(action in ('search','reveal','create','verify','rotate','revoke','grant','document_view','document_import')),
 outcome text not null check(outcome in ('allowed','denied','failed')),
 purpose_code text not null check(purpose_code in ('utility_service','property_access','record_review','administration')),
 occurred_at timestamptz not null default now()
);
-- No secret, arbitrary request body, user-supplied message, or decrypted payload in audit.
create table oaktown_secure.documents (
 id uuid primary key default gen_random_uuid(),
 record_id uuid not null references oaktown_secure.records(id),
 object_id uuid not null unique,
 sha256 bytea not null check(octet_length(sha256)=32),
 version integer not null check(version>0),
 created_by uuid not null references public.staff_memberships(user_id),
 created_at timestamptz not null default now()
);
-- Actual private Storage bucket/policies and object write/read path deferred until review.
-- No policies/grants for app roles: even authenticated staff cannot access these tables directly.
alter table oaktown_secure.accounts enable row level security;
alter table oaktown_secure.devices enable row level security;
alter table oaktown_secure.records enable row level security;
alter table oaktown_secure.payloads enable row level security;
alter table oaktown_secure.record_grants enable row level security;
alter table oaktown_secure.audit_events enable row level security;
alter table oaktown_secure.documents enable row level security;
revoke all on all tables in schema oaktown_secure from public,anon,authenticated,service_role;
-- No public functions; no production grants; no inserts; no calls to Vault.
commit;

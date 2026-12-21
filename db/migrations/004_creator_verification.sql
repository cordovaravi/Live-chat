-- Creator identity verification (PAN + Aadhaar offline e-KYC), automatic approval and a manual review queue.
--
-- Aadhaar rules followed here:
--   * The full Aadhaar number is never stored, logged or hashed. Only its last 4 digits are kept (masked Aadhaar).
--   * Aadhaar data comes from UIDAI's offline e-KYC through a licensed provider, with the creator's consent.
--   * Aadhaar is voluntary: a creator can use another government photo ID instead, which goes to manual review.
--   * Aadhaar card images are not accepted for upload.

create table creator_verifications (
  user_id text primary key references "user"("id") on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'pending_review', 'approved', 'rejected')),
  consent_at timestamptz,
  consent_version text,

  -- PAN (encrypted; last 4 for display; keyed hash to stop one PAN backing several accounts)
  pan_encrypted text,
  pan_last4 text,
  pan_hash text,
  pan_name_entered text,
  pan_registered_name text,
  pan_dob_entered date,
  pan_valid boolean,
  pan_aadhaar_linked boolean,
  pan_checked_at timestamptz,

  -- Aadhaar (masked only)
  id_route text check (id_route in ('aadhaar', 'alternate_id')),
  aadhaar_last4 text,
  aadhaar_ref_id text,          -- provider's OTP reference, not Aadhaar data
  aadhaar_otp_sent_at timestamptz,
  aadhaar_otp_attempts int not null default 0,
  aadhaar_name text,
  aadhaar_dob date,
  aadhaar_yob int,
  aadhaar_state text,
  aadhaar_verified_at timestamptz,

  -- Outcome
  checks jsonb not null default '[]',
  decided_by text,             -- 'auto' or the admin's user id
  decision_note text,
  submitted_at timestamptz,
  decided_at timestamptz,
  provider text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index creator_verifications_status_idx on creator_verifications(status, submitted_at);
-- One PAN can back only one creator account that is approved or waiting.
create index creator_verifications_pan_hash_idx on creator_verifications(pan_hash);

-- Uploaded documents, encrypted (AES-256-GCM) and deleted after the retention period.
create table kyc_documents (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"("id") on delete cascade,
  kind text not null check (kind in ('pan_card', 'alternate_id')),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 5242880),
  sha256 text not null,
  content_encrypted bytea not null,
  purge_after timestamptz,
  created_at timestamptz not null default now()
);
create index kyc_documents_user_idx on kyc_documents(user_id, kind);
create index kyc_documents_purge_idx on kyc_documents(purge_after) where purge_after is not null;

-- Audit trail: every check, OTP request and decision. Never holds PAN or Aadhaar numbers.
create table kyc_events (
  id bigserial primary key,
  user_id text not null references "user"("id") on delete cascade,
  kind text not null,
  actor text not null,          -- 'creator', 'auto' or an admin user id
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index kyc_events_user_idx on kyc_events(user_id, kind, created_at);

-- Payout details now take the legal name and PAN from the verified record.
alter table kyc alter column pan_encrypted drop not null;
alter table kyc alter column pan_last4 drop not null;

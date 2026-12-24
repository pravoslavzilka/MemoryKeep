-- MemoryKeep accounts (run once in Supabase: SQL Editor -> New query -> paste -> Run).
-- The server only ever stores public keys and keys wrapped on the device (E2E).
-- Rows are written by the admin script (scripts/create-member.ts) with the secret key, never by the app.

-- Who is who: visible to every signed-in member (needed to share trip keys with them).
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9._-]{1,31}$'),
  display_name text not null check (length(display_name) between 1 and 80),
  public_key text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Wrapped secret keys: each member sees only their own row.
create table if not exists public.account_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  wrapped_secret_key text not null,
  recovery_wrapped_secret_key text not null,
  recovery_verifier text not null,
  kdf jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.account_keys enable row level security;

-- Nothing for anonymous visitors; signed-in members may only read.
revoke all on public.profiles, public.account_keys from anon, authenticated;
grant select on public.profiles, public.account_keys to authenticated;

drop policy if exists "members read profiles" on public.profiles;
create policy "members read profiles" on public.profiles
  for select to authenticated using (true);

drop policy if exists "own keys only" on public.account_keys;
create policy "own keys only" on public.account_keys
  for select to authenticated using (user_id = (select auth.uid()));

-- MemoryKeep sync (run once in Supabase: SQL Editor -> New query -> paste -> Run).
-- E2E: the server stores only encrypted blobs. It sees which trip a record belongs to, its kind,
-- its owner, its version and its size; never titles, notes, places, names or photos.

-- Helpers (security definer, so policies can use them without recursing into each other's RLS).
create or replace function public.is_trip_member(t text) returns boolean
  language sql stable security definer set search_path = public as $$
    select exists (select 1 from trip_members where trip_id = t and user_id = auth.uid());
  $$;

create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as $$
    select coalesce((select is_admin from profiles where user_id = auth.uid()), false);
  $$;

-- Trips: only an id and who created it.
create table if not exists public.trips (
  id text primary key check (length(id) between 1 and 64),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- Who may read a trip: each member holds the trip key sealed to their own public key.
create table if not exists public.trip_members (
  trip_id text not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sealed_key text not null,
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create sequence if not exists public.record_version_seq;

-- Everything inside a trip, one encrypted blob per row.
create table if not exists public.records (
  trip_id text not null references public.trips (id) on delete cascade,
  kind text not null check (kind in ('trip', 'person', 'tripPerson', 'media', 'variant', 'entry', 'song', 'post', 'day')),
  id text not null check (length(id) between 1 and 100),
  owner_id uuid not null default auth.uid() references auth.users (id),
  blob text not null check (length(blob) < 2000000),
  deleted_at timestamptz,
  version bigint not null default nextval('public.record_version_seq'),
  updated_at timestamptz not null default now(),
  primary key (trip_id, kind, id)
);
create index if not exists records_trip_version_idx on public.records (trip_id, version);

-- Encrypted files in B2 (written by the storage-sign function on behalf of the signed-in member).
create table if not exists public.files (
  key text primary key check (key ~ '^trips/[^/]+/[0-9a-f-]{36}$'),
  trip_id text not null references public.trips (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id),
  bytes bigint not null check (bytes >= 0),
  created_at timestamptz not null default now()
);

-- Server-side rules no client can skip.
create or replace function public.records_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
  begin
    if tg_op = 'INSERT' then
      new.owner_id := auth.uid();
    else
      -- Owner, place and kind never change; a record only moves forward.
      new.owner_id := old.owner_id;
      new.trip_id := old.trip_id;
      new.kind := old.kind;
      new.id := old.id;
      if new.kind = 'trip' and new.deleted_at is not null and old.deleted_at is null and not is_admin() then
        raise exception 'only the admin can delete a trip' using errcode = '42501';
      end if;
    end if;
    new.version := nextval('public.record_version_seq');
    new.updated_at := now();
    return new;
  end;
  $$;

drop trigger if exists records_guard on public.records;
create trigger records_guard before insert or update on public.records
  for each row execute function public.records_guard();

alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.records enable row level security;
alter table public.files enable row level security;

revoke all on public.trips, public.trip_members, public.records, public.files from anon, authenticated;
grant select, insert, delete on public.trips to authenticated;
grant select, insert, delete on public.trip_members to authenticated;
grant select, insert, update on public.records to authenticated;
grant select, insert, delete on public.files to authenticated;
grant usage on sequence public.record_version_seq to authenticated;

-- trips
drop policy if exists "trips: members read" on public.trips;
create policy "trips: members read" on public.trips for select to authenticated
  using (created_by = (select auth.uid()) or is_trip_member(id));
drop policy if exists "trips: create own" on public.trips;
create policy "trips: create own" on public.trips for insert to authenticated
  with check (created_by = (select auth.uid()));
drop policy if exists "trips: admin deletes" on public.trips;
create policy "trips: admin deletes" on public.trips for delete to authenticated using (is_admin());

-- trip_members
drop policy if exists "members: members read" on public.trip_members;
create policy "members: members read" on public.trip_members for select to authenticated
  using (is_trip_member(trip_id) or user_id = (select auth.uid()));
drop policy if exists "members: add" on public.trip_members;
create policy "members: add" on public.trip_members for insert to authenticated
  with check (
    added_by = (select auth.uid())
    and exists (select 1 from profiles where profiles.user_id = trip_members.user_id)
    and (
      is_trip_member(trip_id)
      or (user_id = (select auth.uid()) and exists (select 1 from trips where trips.id = trip_id and trips.created_by = (select auth.uid())))
    )
  );
drop policy if exists "members: remove" on public.trip_members;
create policy "members: remove" on public.trip_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or is_admin()
    or exists (select 1 from trips where trips.id = trip_id and trips.created_by = (select auth.uid()))
  );

-- records: members read; anyone in the trip adds; only the owner changes owned kinds
-- (photos, files, notes, songs, posts), anyone in the trip edits shared ones (trip, days, people).
drop policy if exists "records: members read" on public.records;
create policy "records: members read" on public.records for select to authenticated using (is_trip_member(trip_id));
drop policy if exists "records: members add" on public.records;
create policy "records: members add" on public.records for insert to authenticated
  with check (is_trip_member(trip_id) and owner_id = (select auth.uid()));
drop policy if exists "records: owner or shared edits" on public.records;
create policy "records: owner or shared edits" on public.records for update to authenticated
  using (is_trip_member(trip_id) and (owner_id = (select auth.uid()) or kind in ('trip', 'person', 'tripPerson', 'day')))
  with check (is_trip_member(trip_id));

-- files
drop policy if exists "files: members read" on public.files;
create policy "files: members read" on public.files for select to authenticated using (is_trip_member(trip_id));
drop policy if exists "files: members add own" on public.files;
create policy "files: members add own" on public.files for insert to authenticated
  with check (is_trip_member(trip_id) and owner_id = (select auth.uid()));
drop policy if exists "files: owner deletes" on public.files;
create policy "files: owner deletes" on public.files for delete to authenticated using (owner_id = (select auth.uid()));

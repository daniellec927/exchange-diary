-- ============================================================
--  교환일기 (Exchange Diary) — database schema
--  Paste this whole file into Supabase → SQL Editor → Run.
--  It is safe to re-run: every statement is "create if missing".
-- ============================================================
--
--  BIG IDEA: Row Level Security (RLS)
--  Your Supabase "anon key" ships inside the website, so anyone can
--  read it. That's fine, because Postgres itself checks every query
--  against the POLICIES below. No policy = no access.
--
--  Who counts as a friend? Anyone with a row in `members`.
--  The only way to get a row there is the join_club() function,
--  which checks the shared server code on the SERVER, so it can't be
--  bypassed by editing the website's JavaScript.
-- ============================================================


-- ---------- 1. The secret server code ----------
-- One row, one code. Nobody can read this table from the app
-- (RLS on + zero policies), only the join_club() function can.
create table if not exists public.club_secret (
  id   int primary key default 1 check (id = 1),  -- forces a single row
  code text not null
);
alter table public.club_secret enable row level security;

-- 👉 CHANGE THIS to your own code before sharing with friends!
insert into public.club_secret (id, code) values (1, 'change-me-123')
on conflict (id) do nothing;
-- To change it later:  update public.club_secret set code = 'new-code';


-- ---------- 2. Members (friend profiles) ----------
create table if not exists public.members (
  id           uuid primary key references auth.users(id) on delete cascade,
  username     text not null unique,
  display_name text not null,
  avatar       text not null default '🐰',     -- an emoji
  color        text not null default '#ffb7c5', -- their card colour
  joined_at    timestamptz not null default now()
);
alter table public.members enable row level security;


-- ---------- 3. Diary entries ----------
create table if not exists public.entries (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references public.members(id) on delete cascade,
  entry_date  date not null default current_date, -- the diary day (writer's local date)
  title       text not null default '',
  body        text not null check (char_length(body) between 1 and 10000),
  mood        text not null default '😊',
  photos      text[] not null default '{}',       -- storage paths, e.g. '<uid>/abc.jpg'
  created_at  timestamptz not null default now()
);
create index if not exists entries_date_idx   on public.entries (entry_date desc, created_at desc);
create index if not exists entries_author_idx on public.entries (author_id, entry_date);
alter table public.entries enable row level security;


-- ---------- 4. Comments ----------
create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null references public.entries(id) on delete cascade,
  author_id   uuid not null references public.members(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists comments_entry_idx on public.comments (entry_id, created_at);
alter table public.comments enable row level security;


-- ---------- 5. Helper: "is the logged-in user a member?" ----------
-- SECURITY DEFINER = runs with the table owner's rights, so it can
-- look inside `members` without tripping over members' own RLS.
create or replace function public.is_member()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.members where id = auth.uid());
$$;


-- ---------- 6. Joining the club ----------
-- Called from the app right after sign-up:  rpc('join_club', {...})
create or replace function public.join_club(
  p_code text, p_username text, p_display_name text, p_avatar text default '🐰'
)
returns public.members
language plpgsql security definer set search_path = public
as $$
declare
  result public.members;
begin
  if auth.uid() is null then
    raise exception 'not logged in';
  end if;
  if p_code is distinct from (select code from public.club_secret where id = 1) then
    raise exception 'wrong server code';
  end if;

  insert into public.members (id, username, display_name, avatar)
  values (auth.uid(), lower(p_username), p_display_name, coalesce(p_avatar, '🐰'))
  on conflict (id) do update set display_name = excluded.display_name
  returning * into result;
  return result;
end;
$$;

-- Lets the login screen ask "is this code right?" before creating an account.
create or replace function public.check_code(p_code text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_code = (select code from public.club_secret where id = 1);
$$;
grant execute on function public.check_code(text) to anon, authenticated;


-- ---------- 7. Policies (the actual security rules) ----------
-- Postgres has no "create policy if not exists", so drop first.

-- members: friends can see each other; you can edit only yourself.
drop policy if exists "members read"   on public.members;
drop policy if exists "members update" on public.members;
create policy "members read"   on public.members for select to authenticated using (public.is_member());
create policy "members update" on public.members for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- entries: friends read all; you write/edit/delete only your own.
drop policy if exists "entries read"   on public.entries;
drop policy if exists "entries insert" on public.entries;
drop policy if exists "entries update" on public.entries;
drop policy if exists "entries delete" on public.entries;
create policy "entries read"   on public.entries for select to authenticated using (public.is_member());
create policy "entries insert" on public.entries for insert to authenticated
  with check (author_id = auth.uid() and public.is_member());
create policy "entries update" on public.entries for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "entries delete" on public.entries for delete to authenticated using (author_id = auth.uid());

-- comments: same pattern.
drop policy if exists "comments read"   on public.comments;
drop policy if exists "comments insert" on public.comments;
drop policy if exists "comments delete" on public.comments;
create policy "comments read"   on public.comments for select to authenticated using (public.is_member());
create policy "comments insert" on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.is_member());
create policy "comments delete" on public.comments for delete to authenticated using (author_id = auth.uid());


-- ---------- 7b. Table permissions ----------
-- GRANTs say which tables a role may touch at all; the policies above
-- then filter row by row. Logged-out visitors ("anon") get nothing,
-- and nobody but join_club() can read the secret code.
revoke all on public.club_secret from anon, authenticated;
revoke all on public.members, public.entries, public.comments from anon;
grant select, update                 on public.members  to authenticated;
grant select, insert, update, delete on public.entries  to authenticated;
grant select, insert, delete         on public.comments to authenticated;
revoke execute on function public.join_club(text, text, text, text) from public, anon;
grant  execute on function public.join_club(text, text, text, text) to authenticated;
grant  execute on function public.is_member() to authenticated;


-- ---------- 8. Photo storage ----------
-- A PRIVATE bucket: photos are only viewable through short-lived
-- signed links that members can request.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "photos read"   on storage.objects;
drop policy if exists "photos upload" on storage.objects;
drop policy if exists "photos delete" on storage.objects;
-- Files live at  photos/<your-user-id>/<random>.jpg
create policy "photos read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member());
create policy "photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_member()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

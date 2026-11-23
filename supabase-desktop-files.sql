-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Desktop files for the "Windows desktop" layout. One row per path, readable
-- and writable only by the signed-in owner. Signed-out visitors never write
-- here; their desktop lives in memory for the tab only.
begin;

create table if not exists public.slipstream_desktop_files (
  user_id uuid not null references auth.users (id) on delete cascade,
  path text not null check (path like '/%'),
  name text not null,
  parent text not null,
  kind text not null check (kind in ('dir', 'file')),
  mime text,
  -- Text files keep their content here; binaries are base64 in `content`.
  text_content text,
  content text,
  size bigint not null default 0,
  updated bigint not null default 0,
  primary key (user_id, path)
);

alter table public.slipstream_desktop_files enable row level security;
revoke all on public.slipstream_desktop_files from anon, authenticated;

drop policy if exists "Users manage their own desktop files"
  on public.slipstream_desktop_files;
create policy "Users manage their own desktop files"
  on public.slipstream_desktop_files
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete
  on public.slipstream_desktop_files
  to authenticated;

commit;

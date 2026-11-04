-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Private account data is accessible only to its authenticated owner.
begin;

create table if not exists public.slipstream_account_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null
    check (jsonb_typeof(data) = 'object')
    check (octet_length(data::text) <= 2097152),
  updated_at timestamptz not null default now()
);

alter table public.slipstream_account_data enable row level security;
revoke all on public.slipstream_account_data from anon, authenticated;

drop policy if exists "Users manage their own Tardigrade account data"
  on public.slipstream_account_data;
create policy "Users manage their own Tardigrade account data"
  on public.slipstream_account_data
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete
  on public.slipstream_account_data
  to authenticated;

commit;

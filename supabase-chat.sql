-- Tardigrade public #general chat. Run in Supabase Dashboard -> SQL Editor.
-- (Separate from supabase-setup.sql, which creates the apps tables.)
--
-- Messages and display names are public. Tables are locked (RLS on, NO policies); the site uses
-- only the bounded functions below. This chat does not authenticate accounts.

create table if not exists public.chat_messages (
  id          uuid primary key,
  room_code   text        not null check (room_code ~ '^[A-Z0-9]{4,8}$'),
  user_id     text        not null check (char_length(user_id) between 1 and 64),
  name        text        not null check (char_length(name) between 1 and 24),
  body        text        not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);

create index if not exists chat_messages_room_time_idx
  on public.chat_messages (room_code, created_at desc);

alter table public.chat_messages enable row level security;   -- no policies on purpose

create table if not exists public.chat_registered_names (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 24),
  created_at timestamptz not null default now()
);

alter table public.chat_registered_names enable row level security;
revoke all on public.chat_registered_names from anon, authenticated;

-- Snapshot names once, so later profile edits do not change a registered chat name.
create or replace function public.capture_chat_registered_name()
returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare
  chosen_name text;
begin
  chosen_name := left(trim(coalesce(
    new.raw_user_meta_data ->> 'display_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), 24);
  if char_length(chosen_name) < 2 then
    chosen_name := 'Player';
  end if;

  insert into public.chat_registered_names (user_id, display_name)
  values (new.id, chosen_name)
  on conflict (user_id) do nothing;
  return new;
end $$;

revoke all on function public.capture_chat_registered_name() from public, anon, authenticated;

drop trigger if exists capture_chat_registered_name on auth.users;
create trigger capture_chat_registered_name
  after insert on auth.users
  for each row execute function public.capture_chat_registered_name();

-- Existing accounts are snapshotted once too; metadata wins, then their current saved profile name.
do $$
begin
  if to_regclass('public.slipstream_account_data') is not null then
    execute $seed$
      insert into public.chat_registered_names (user_id, display_name)
      select
        auth_user.id,
        coalesce(
          nullif(case when char_length(trim(auth_user.raw_user_meta_data ->> 'display_name')) >= 2
            then left(trim(auth_user.raw_user_meta_data ->> 'display_name'), 24) end, ''),
          nullif(case when char_length(trim(account.data #>> '{profile,name}')) >= 2
            then left(trim(account.data #>> '{profile,name}'), 24) end, ''),
          nullif(case when char_length(trim(auth_user.raw_user_meta_data ->> 'name')) >= 2
            then left(trim(auth_user.raw_user_meta_data ->> 'name'), 24) end, ''),
          'Player'
        )
      from auth.users as auth_user
      left join public.slipstream_account_data as account on account.user_id = auth_user.id
      on conflict (user_id) do nothing
    $seed$;
  else
    insert into public.chat_registered_names (user_id, display_name)
    select auth_user.id,
      coalesce(
      nullif(case when char_length(trim(auth_user.raw_user_meta_data ->> 'display_name')) >= 2
        then left(trim(auth_user.raw_user_meta_data ->> 'display_name'), 24) end, ''),
      nullif(case when char_length(trim(auth_user.raw_user_meta_data ->> 'name')) >= 2
        then left(trim(auth_user.raw_user_meta_data ->> 'name'), 24) end, ''),
      'Player'
    )
    from auth.users as auth_user
    on conflict (user_id) do nothing;
  end if;
end $$;

-- Save one message (idempotent: re-sending the same id is ignored). Light flood protection included.
create or replace function public.post_chat_message(
  p_id uuid, p_room text, p_user text, p_name text, p_body text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to a Tardigrade account to use chat' using errcode = '42501';
  end if;
    if upper(coalesce(p_room, '')) <> 'GENERAL' then
    raise exception 'only the GENERAL chat is available';
  end if;

  if auth.uid() is not null then
    if p_user <> auth.uid()::text then
      raise exception 'chat user does not match signed-in user';
    end if;
    select registered.display_name into p_name
      from public.chat_registered_names as registered
      where registered.user_id = auth.uid();
  end if;

  if (select count(*) from public.chat_messages
        where user_id = p_user and created_at > now() - interval '10 seconds') >= 12 then
    raise exception 'rate limit' using errcode = 'P0001';
  end if;

  insert into public.chat_messages (id, room_code, user_id, name, body)
  values (p_id, 'GENERAL', left(p_user, 64), left(p_name, 24), left(p_body, 500))
  on conflict (id) do nothing;
end $$;

-- Load the public room's recent history (oldest first, max 300).
create or replace function public.get_chat_messages(p_room text, p_limit int default 300)
returns table (id uuid, user_id text, name text, body text, created_at timestamptz)
language plpgsql security definer set search_path = public stable as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to a Tardigrade account to use chat' using errcode = '42501';
  end if;
    if upper(coalesce(p_room, '')) <> 'GENERAL' then
    raise exception 'only the GENERAL chat is available';
  end if;

  return query
    select t.id, t.user_id, t.name, t.body, t.created_at
    from (
      select m.id, m.user_id, m.name, m.body, m.created_at
      from public.chat_messages m
      where m.room_code = 'GENERAL'
      order by m.created_at desc
      limit least(greatest(coalesce(p_limit, 300), 1), 300)
    ) t
    order by t.created_at asc;
end $$;

create table if not exists public.chat_presence (
  user_id   text primary key check (char_length(user_id) between 1 and 64),
  name      text not null check (char_length(name) between 1 and 24),
  last_seen timestamptz not null default now()
);

alter table public.chat_presence enable row level security;   -- no policies on purpose

-- A nickname and local browser ID identify presence only; neither proves account ownership.
drop function if exists public.refresh_chat_presence(text, text);

create function public.refresh_chat_presence(p_user text, p_name text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to a Tardigrade account to use chat' using errcode = '42501';
  end if;
    if char_length(coalesce(p_user, '')) not between 1 and 64 then
    raise exception 'invalid user id';
  end if;

  if auth.uid() is not null and auth.uid()::text <> p_user then
    raise exception 'presence user does not match signed-in user';
  end if;

  if auth.uid() is not null then
    select registered.display_name into p_name
      from public.chat_registered_names as registered
      where registered.user_id = auth.uid();
  end if;

  insert into public.chat_presence as current_presence (user_id, name, last_seen)
  values (p_user, coalesce(nullif(left(trim(p_name), 24), ''), 'Guest'), now())
  on conflict (user_id) do update
    set name = excluded.name, last_seen = excluded.last_seen;

  delete from public.chat_presence as stale
    where stale.last_seen < now() - interval '1 day';
end $$;

-- Public directory: display names only; never return email addresses or account IDs.
create or replace function public.get_registered_chat_users()
returns table (display_name text, online boolean, is_you boolean)
language plpgsql security definer set search_path = public stable as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to a Tardigrade account to use chat' using errcode = '42501';
  end if;
  return query
  select directory.display_name, directory.online, directory.is_you
  from (
    select
      coalesce(
        registered.display_name,
        'Player'
      ) as display_name,
      coalesce(presence.last_seen > now() - interval '75 seconds', false) as online,
      auth.uid() = auth_user.id as is_you,
      auth_user.created_at
    from auth.users as auth_user
    left join public.chat_registered_names as registered on registered.user_id = auth_user.id
    left join public.chat_presence as presence
      on presence.user_id = auth_user.id::text
  ) as directory
  order by directory.online desc, directory.display_name collate "C", directory.created_at;
end $$;

create or replace function public.leave_chat_presence(p_user text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to a Tardigrade account to use chat' using errcode = '42501';
  end if;
  if auth.uid()::text <> p_user then
    raise exception 'presence user does not match signed-in user';
  end if;
  delete from public.chat_presence where user_id = p_user;
end $$;

revoke all on function public.post_chat_message(uuid, text, text, text, text) from public;
revoke all on function public.get_chat_messages(text, int) from public;
revoke all on function public.refresh_chat_presence(text, text) from public;
revoke all on function public.get_registered_chat_users() from public;
revoke all on function public.leave_chat_presence(text) from public;
grant execute on function public.post_chat_message(uuid, text, text, text, text) to anon, authenticated;
grant execute on function public.get_chat_messages(text, int) to anon, authenticated;
grant execute on function public.refresh_chat_presence(text, text) to anon, authenticated;
grant execute on function public.get_registered_chat_users() to anon, authenticated;
grant execute on function public.leave_chat_presence(text) to anon, authenticated;

-- Optional housekeeping: delete messages older than 30 days (run manually or schedule it).
-- delete from public.chat_messages where room_code = 'GENERAL' and created_at < now() - interval '30 days';

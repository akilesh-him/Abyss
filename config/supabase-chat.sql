-- ==============================================================================
-- TARDIGRADE DISCORD-INSPIRED GLASSMORPHIC CHAT SYSTEM - SUPABASE SCHEMA
-- ==============================================================================
-- Scope: chat rooms are addressed by p_room. public.chat_channel_id() maps each
-- seeded channel to its fixed uuid, so # general, # introductions, # gaming and
-- # movies each keep their own feed; unknown rooms fall back to # general.

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Remove prior chat policies by table, including older policy names from previous schema revisions.
-- The policies below are recreated explicitly, so this migration remains safe to rerun.
do $cleanup$
declare
  existing_policy record;
begin
  for existing_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'profiles','servers','server_members','channels',
        'direct_messages','friendships','messages','message_reactions',
        'chat_registered_names'
      ])
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      existing_policy.policyname,
      existing_policy.schemaname,
      existing_policy.tablename
    );
  end loop;
end $cleanup$;


-- ------------------------------------------------------------------------------
-- 1. PROFILES TABLE & AUTOMATIC AUTH TRIGGER
-- ------------------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      text not null check (char_length(trim(username)) between 2 and 32),
  avatar_url    text default '',
  banner_url    text default '',
  bio           text default 'Hey there! I am using Tardigrade Chat.',
  status        text not null default 'online' check (status in ('online', 'idle', 'dnd', 'offline')),
  custom_status text default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Automatic Profile Creation on User Signup Trigger
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare
  raw_name text;
begin
  raw_name := left(trim(coalesce(
    new.raw_user_meta_data ->> 'username',
    new.raw_user_meta_data ->> 'display_name',
    new.raw_user_meta_data ->> 'name',
    split_part(new.email, '@', 1),
    'User_' || substring(new.id::text from 1 for 6)
  )), 32);
  if char_length(raw_name) < 2 then
    raw_name := 'User_' || substring(new.id::text from 1 for 6);
  end if;

  insert into public.profiles (id, username, avatar_url, bio, status)
  values (
    new.id,
    raw_name,
    coalesce(new.raw_user_meta_data ->> 'avatar_url', ''),
    'Hey there! I am using Tardigrade Chat.',
    'online'
  )
  on conflict (id) do update set
    username = excluded.username,
    updated_at = now();
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles RLS Policies
drop policy if exists "Profiles are viewable by authenticated users" on public.profiles;
create policy "Profiles are viewable by authenticated users" on public.profiles for select
  to authenticated using (auth.uid() is not null);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile" on public.profiles for update
  to authenticated using (auth.uid() = id);

-- Preserve the account's original public chat name for the legacy chat UI.
create table if not exists public.chat_registered_names (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 32),
  created_at timestamptz not null default now()
);
alter table public.chat_registered_names enable row level security;
drop policy if exists "Registered chat names are visible to signed-in users" on public.chat_registered_names;
create policy "Registered chat names are visible to signed-in users"
  on public.chat_registered_names for select to authenticated using (auth.uid() is not null);

create or replace function public.capture_chat_registered_name()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_name text;
begin
  select left(trim(coalesce(
    auth_user.raw_user_meta_data ->> 'username',
    auth_user.raw_user_meta_data ->> 'display_name',
    auth_user.raw_user_meta_data ->> 'name',
    split_part(coalesce(auth_user.email, ''), '@', 1),
    'User_' || left(auth_user.id::text, 6)
  )), 32)
  into v_name
  from auth.users as auth_user
  where auth_user.id = new.id;

  if char_length(coalesce(v_name, '')) < 2 then
    v_name := 'User_' || left(new.id::text, 6);
  end if;

  insert into public.chat_registered_names (user_id, display_name)
  values (new.id, v_name)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists capture_chat_registered_name on auth.users;
create trigger capture_chat_registered_name
  after insert on auth.users
  for each row execute function public.capture_chat_registered_name();

-- ------------------------------------------------------------------------------
-- 2. SERVERS & SERVER MEMBERS
-- ------------------------------------------------------------------------------
create table if not exists public.servers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 2 and 50),
  icon_url    text default '',
  owner_id    uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.servers enable row level security;
alter table public.servers alter column owner_id drop not null;

create table if not exists public.server_members (
  id          uuid primary key default gen_random_uuid(),
  server_id   uuid not null references public.servers(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at   timestamptz not null default now(),
  unique(server_id, user_id)
);

alter table public.server_members enable row level security;

-- RLS helper: SECURITY DEFINER avoids recursive server_members policy evaluation.
create or replace function public.is_server_member(p_server_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.server_members sm
    where sm.server_id = p_server_id and sm.user_id = p_user_id
  );
$$;
revoke all on function public.is_server_member(uuid, uuid) from public;
grant execute on function public.is_server_member(uuid, uuid) to authenticated;

-- Server owner membership trigger.
-- The public server seeded below has no owner until a real account claims it, so
-- this must not try to insert a membership row with a null user_id.
create or replace function public.add_server_owner()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is not null then
    insert into public.server_members (server_id, user_id, role)
    values (new.id, new.owner_id, 'owner')
    on conflict do nothing;
  end if;
  return new;
end $$;

-- Default Public Server ID
do $$
declare
  default_server_id uuid := '00000000-0000-0000-0000-000000000001';
begin
  if not exists (select 1 from public.servers where id = default_server_id) then
    insert into public.servers (id, name, icon_url, owner_id)
    values (default_server_id, 'Tardigrade Community', '', null)
    on conflict do nothing;
  end if;
end $$;

drop policy if exists "Servers viewable by members or default public server" on public.servers;
create policy "Servers viewable by members or default public server" on public.servers for select
  to authenticated using (
    id = '00000000-0000-0000-0000-000000000001'::uuid
    or public.is_server_member(id, auth.uid())
  );

drop policy if exists "Authenticated users can create servers" on public.servers;
create policy "Authenticated users can create servers" on public.servers for insert
  to authenticated with check (auth.uid() = owner_id);

drop policy if exists "Server owners can update their servers" on public.servers;
create policy "Server owners can update their servers" on public.servers for update
  to authenticated using (auth.uid() = owner_id);

drop policy if exists "Server members viewable by server participants" on public.server_members;
create policy "Server members viewable by server participants" on public.server_members for select
  to authenticated using (
    server_id = '00000000-0000-0000-0000-000000000001'::uuid
    or public.is_server_member(server_id, auth.uid())
  );

drop policy if exists "Users can join servers" on public.server_members;
create policy "Users can join servers" on public.server_members for insert
  to authenticated with check (
    user_id = auth.uid()
    and role = 'member'
    and exists (select 1 from public.servers s where s.id = server_id)
  );

drop policy if exists "Owners/Admins can delete members or users can leave" on public.server_members;
create policy "Owners/Admins can delete members or users can leave" on public.server_members for delete
  to authenticated using (
    user_id = auth.uid() or
    exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  );

-- ------------------------------------------------------------------------------
-- 3. CHANNELS
-- ------------------------------------------------------------------------------
create table if not exists public.channels (
  id          uuid primary key default gen_random_uuid(),
  server_id   uuid not null references public.servers(id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 40),
  type        text not null default 'text' check (type in ('text', 'voice')),
  category    text default 'TEXT CHANNELS',
  created_at  timestamptz not null default now()
);

alter table public.channels enable row level security;

-- Seed Default Channels for Tardigrade Community
insert into public.channels (id, server_id, name, type, category)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000001', 'general', 'text', 'TEXT CHANNELS'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000001', 'introductions', 'text', 'TEXT CHANNELS'),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000001', 'gaming', 'text', 'TEXT CHANNELS'),
  ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000001', 'Lounge', 'voice', 'VOICE CHANNELS'),
  ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000001', 'movies', 'text', 'TEXT CHANNELS')
on conflict (id) do nothing;

drop policy if exists "Channels viewable by server members" on public.channels;
create policy "Channels viewable by server members" on public.channels for select
  to authenticated using (
    server_id = '00000000-0000-0000-0000-000000000001'::uuid
    or exists (select 1 from public.server_members sm where sm.server_id = server_id and sm.user_id = auth.uid())
  );

drop policy if exists "Server owners can manage channels" on public.channels;
create policy "Server owners can manage channels" on public.channels for insert
  to authenticated with check (
    exists (select 1 from public.servers s where s.id = server_id and s.owner_id = auth.uid())
  );

-- ------------------------------------------------------------------------------
-- 4. DIRECT MESSAGES THREADS & FRIENDSHIPS
-- ------------------------------------------------------------------------------
create table if not exists public.direct_messages (
  id          uuid primary key default gen_random_uuid(),
  user1_id    uuid not null references public.profiles(id) on delete cascade,
  user2_id    uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique(user1_id, user2_id)
);

alter table public.direct_messages enable row level security;

drop policy if exists "Users can view their DM threads" on public.direct_messages;
create policy "Users can view their DM threads" on public.direct_messages for select
  to authenticated using (auth.uid() in (user1_id, user2_id));

drop policy if exists "Users can initiate DM threads" on public.direct_messages;
create policy "Users can initiate DM threads" on public.direct_messages for insert
  to authenticated with check (auth.uid() in (user1_id, user2_id));

create table if not exists public.friendships (
  id            uuid primary key default gen_random_uuid(),
  requester_id  uuid not null references public.profiles(id) on delete cascade,
  addressee_id  uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  created_at    timestamptz not null default now(),
  unique(requester_id, addressee_id)
);

alter table public.friendships enable row level security;

drop policy if exists "Users can view their friendships" on public.friendships;
create policy "Users can view their friendships" on public.friendships for select
  to authenticated using (auth.uid() in (requester_id, addressee_id));

drop policy if exists "Users can send or update friend requests" on public.friendships;
create policy "Users can send or update friend requests" on public.friendships for insert
  to authenticated with check (auth.uid() = requester_id);

drop policy if exists "Users can respond to friend requests" on public.friendships;
create policy "Users can respond to friend requests" on public.friendships for update
  to authenticated using (auth.uid() in (requester_id, addressee_id));

drop policy if exists "Users can remove friendships" on public.friendships;
create policy "Users can remove friendships" on public.friendships for delete
  to authenticated using (auth.uid() in (requester_id, addressee_id));

-- ------------------------------------------------------------------------------
-- 5. MESSAGES & REACTIONS
-- ------------------------------------------------------------------------------
create table if not exists public.messages (
  id            uuid primary key default gen_random_uuid(),
  channel_id    uuid references public.channels(id) on delete cascade,
  dm_id         uuid references public.direct_messages(id) on delete cascade,
  sender_id     uuid not null references public.profiles(id) on delete cascade,
  content       text not null,
  attachments   jsonb default '[]'::jsonb,
  reply_to_id   uuid references public.messages(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((channel_id is not null and dm_id is null) or (channel_id is null and dm_id is not null))
);

alter table public.messages enable row level security;

create index if not exists messages_channel_idx on public.messages (channel_id, created_at desc);
create index if not exists messages_dm_idx on public.messages (dm_id, created_at desc);

drop policy if exists "Users can read channel or DM messages they belong to" on public.messages;
create policy "Users can read channel or DM messages they belong to" on public.messages for select
  to authenticated using (
    (channel_id is not null and (
      channel_id in (select id from public.channels where server_id = '00000000-0000-0000-0000-000000000001'::uuid)
      or exists (
        select 1 from public.channels c
        where c.id = channel_id
          and public.is_server_member(c.server_id, auth.uid())
      )
    ))
    or
    (dm_id is not null and exists (
      select 1 from public.direct_messages dm
      where dm.id = dm_id and auth.uid() in (dm.user1_id, dm.user2_id)
    ))
  );

drop policy if exists "Users can send messages to accessible channels/DMs" on public.messages;
create policy "Users can send messages to accessible channels/DMs" on public.messages for insert
  to authenticated with check (
    auth.uid() = sender_id
    and (
      (channel_id is not null and exists (
        select 1 from public.channels c
        where c.id = channel_id
          and (
            c.server_id = '00000000-0000-0000-0000-000000000001'::uuid
            or public.is_server_member(c.server_id, auth.uid())
          )
      ))
      or (dm_id is not null and exists (
        select 1 from public.direct_messages dm
        where dm.id = dm_id and auth.uid() in (dm.user1_id, dm.user2_id)
      ))
    )
  );

drop policy if exists "Users can edit or delete their own messages" on public.messages;
create policy "Users can edit or delete their own messages" on public.messages for update
  to authenticated using (auth.uid() = sender_id);

drop policy if exists "Users can delete their own messages" on public.messages;
create policy "Users can delete their own messages" on public.messages for delete
  to authenticated using (auth.uid() = sender_id);

-- Message Reactions
create table if not exists public.message_reactions (
  id          uuid primary key default gen_random_uuid(),
  message_id  uuid not null references public.messages(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  emoji       text not null,
  created_at  timestamptz not null default now(),
  unique(message_id, user_id, emoji)
);

alter table public.message_reactions enable row level security;

drop policy if exists "Reactions viewable by message audience" on public.message_reactions;
create policy "Reactions viewable by message audience" on public.message_reactions for select
  to authenticated using (true);

drop policy if exists "Users can add reactions" on public.message_reactions;
create policy "Users can add reactions" on public.message_reactions for insert
  to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users can remove reactions" on public.message_reactions;
create policy "Users can remove reactions" on public.message_reactions for delete
  to authenticated using (auth.uid() = user_id);

-- Legacy Compatibility RPCs for public room
create or replace function public.chat_channel_id(p_room text)
returns uuid
language sql immutable as $$
  select case lower(coalesce(nullif(trim(p_room), ''), 'general'))
    when 'general' then '11111111-1111-1111-1111-111111111111'::uuid
    when 'introductions' then '22222222-2222-2222-2222-222222222222'::uuid
    when 'gaming' then '33333333-3333-3333-3333-333333333333'::uuid
    when 'lounge' then '44444444-4444-4444-4444-444444444444'::uuid
    when 'movies' then '55555555-5555-5555-5555-555555555555'::uuid
    else '11111111-1111-1111-1111-111111111111'::uuid
  end;
$$;

create or replace function public.get_chat_messages(p_room text, p_limit int default 300)
returns table (id uuid, user_id text, name text, body text, created_at timestamptz)
language plpgsql security definer set search_path = public stable as $$
begin
  return query
    select
      m.id,
      m.sender_id::text as user_id,
      coalesce(p.username, 'Player') as name,
      m.content as body,
      m.created_at
    from public.messages m
    left join public.profiles p on p.id = m.sender_id
    where auth.uid() is not null
      and m.channel_id = public.chat_channel_id(p_room)
    order by m.created_at asc
    limit least(greatest(coalesce(p_limit, 300), 1), 300);
end $$;

create or replace function public.post_chat_message(
  p_id uuid, p_room text, p_user text, p_name text, p_body text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Sign in to send chat messages' using errcode = '42501';
  end if;
  if p_body is null or char_length(trim(p_body)) = 0 or char_length(p_body) > 1000 then
    raise exception 'Message must contain 1 to 1000 characters' using errcode = '22023';
  end if;

  insert into public.messages (id, channel_id, sender_id, content)
  values (coalesce(p_id, gen_random_uuid()), public.chat_channel_id(p_room), v_uid, trim(p_body))
  on conflict (id) do nothing;
end $$;

drop function if exists public.refresh_chat_presence(text, text);
create or replace function public.refresh_chat_presence(p_user text, p_name text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    update public.profiles set status = 'online', updated_at = now() where id = auth.uid();
  end if;
end $$;

create or replace function public.get_registered_chat_users()
returns table (display_name text, online boolean, is_you boolean)
language plpgsql security definer set search_path = public stable as $$
begin
  return query
  select
    p.username as display_name,
    p.status <> 'offline' as online,
    auth.uid() = p.id as is_you
  from public.profiles p
  where auth.uid() is not null
  order by (p.status <> 'offline') desc, p.username asc;
end $$;

create or replace function public.leave_chat_presence(p_user text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    update public.profiles set status = 'offline', updated_at = now() where id = auth.uid();
  end if;
end $$;

revoke all on function public.post_chat_message(uuid, text, text, text, text) from public, anon;
revoke all on function public.get_chat_messages(text, int) from public, anon;
revoke all on function public.chat_channel_id(text) from public, anon;
revoke all on function public.refresh_chat_presence(text, text) from public, anon;
revoke all on function public.get_registered_chat_users() from public, anon;
revoke all on function public.leave_chat_presence(text) from public, anon;
grant execute on function public.post_chat_message(uuid, text, text, text, text) to authenticated;
grant execute on function public.get_chat_messages(text, int) to authenticated;
grant execute on function public.chat_channel_id(text) to authenticated;
grant execute on function public.refresh_chat_presence(text, text) to authenticated;
grant execute on function public.get_registered_chat_users() to authenticated;
grant execute on function public.leave_chat_presence(text) to authenticated;

-- Realtime Setup: add only the chat tables; never drop the project's shared publication.
do $chat$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['messages','message_reactions','profiles','friendships'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end $chat$;

-- Channel ids are derived from the room name by public.chat_channel_id().
-- Brand the default community as Abyss.
update public.servers
set name = 'Abyss'
where id = '00000000-0000-0000-0000-000000000001'::uuid;

-- Fix channel visibility: members can see channels in servers they belong to;
-- the default public server remains visible to all signed-in users.
drop policy if exists "Channels viewable by server members" on public.channels;
create policy "Channels viewable by server members"
on public.channels for select
to authenticated
using (
  server_id = '00000000-0000-0000-0000-000000000001'::uuid
  or public.is_server_member(server_id, auth.uid())
);

-- Attach the owner-membership trigger function that the original script defined
-- but never connected to the servers table.
drop trigger if exists add_server_owner_membership on public.servers;
create trigger add_server_owner_membership
after insert or update of owner_id on public.servers
for each row
when (new.owner_id is not null)
execute function public.add_server_owner();

-- Prevent self-friend requests.
alter table public.friendships
  drop constraint if exists friendships_no_self_request;
alter table public.friendships
  add constraint friendships_no_self_request
  check (requester_id <> addressee_id);

-- A friendship's participants cannot be changed after creation.
-- Only the addressee may accept or block a pending request.
create or replace function public.guard_friendship_update()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.requester_id <> old.requester_id
     or new.addressee_id <> old.addressee_id then
    raise exception 'Friendship participants cannot be changed'
      using errcode = '42501';
  end if;

  if auth.uid() is distinct from old.addressee_id then
    raise exception 'Only the recipient can respond to a friend request'
      using errcode = '42501';
  end if;

  if old.status <> 'pending'
     or new.status not in ('accepted', 'blocked') then
    raise exception 'Only pending requests can be accepted or blocked'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_friendship_update on public.friendships;
create trigger guard_friendship_update
before update on public.friendships
for each row execute function public.guard_friendship_update();

drop policy if exists "Users can respond to friend requests" on public.friendships;
create policy "Users can respond to friend requests"
on public.friendships for update
to authenticated
using (auth.uid() = addressee_id and status = 'pending')
with check (auth.uid() = addressee_id);

-- Limit reaction reads to people who can read the associated message.
drop policy if exists "Reactions viewable by message audience"
on public.message_reactions;
create policy "Reactions viewable by message audience"
on public.message_reactions for select
to authenticated
using (
  exists (
    select 1
    from public.messages m
    where m.id = message_id
      and (
        (
          m.channel_id is not null
          and exists (
            select 1
            from public.channels c
            where c.id = m.channel_id
              and (
                c.server_id = '00000000-0000-0000-0000-000000000001'::uuid
                or public.is_server_member(c.server_id, auth.uid())
              )
          )
        )
        or (
          m.dm_id is not null
          and exists (
            select 1
            from public.direct_messages dm
            where dm.id = m.dm_id
              and auth.uid() in (dm.user1_id, dm.user2_id)
          )
        )
      )
  )
);

-- Prevent users from changing the sender of their messages when editing.
-- Also ensure an edited message remains in a channel/DM they can access.
drop policy if exists "Users can edit or delete their own messages"
on public.messages;
create policy "Users can edit or delete their own messages"
on public.messages for update
to authenticated
using (auth.uid() = sender_id)
with check (
  auth.uid() = sender_id
  and (
    (
      channel_id is not null
      and dm_id is null
      and exists (
        select 1
        from public.channels c
        where c.id = channel_id
          and (
            c.server_id = '00000000-0000-0000-0000-000000000001'::uuid
            or public.is_server_member(c.server_id, auth.uid())
          )
      )
    )
    or (
      dm_id is not null
      and channel_id is null
      and exists (
        select 1
        from public.direct_messages dm
        where dm.id = dm_id
          and auth.uid() in (dm.user1_id, dm.user2_id)
      )
    )
  )
);

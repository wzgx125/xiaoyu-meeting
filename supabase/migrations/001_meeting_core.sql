-- Xiaoyu Meeting: secure database foundation
-- Apply with Supabase CLI or SQL Editor after creating the Supabase project.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'employee' check (role in ('admin','employee')),
  created_at timestamptz not null default now()
);

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null references public.profiles(id),
  title text not null default '小宇会议',
  status text not null default 'active' check (status in ('active','ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists public.meeting_participants (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (meeting_id, user_id)
);

create index if not exists meeting_participants_active_idx
  on public.meeting_participants(meeting_id) where left_at is null;

-- Create a profile automatically for every authenticated account.
-- Employee accounts must be created by a trusted admin process; never trust a
-- client-supplied role. New accounts are employees unless explicitly promoted
-- through a server-side admin operation.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    'employee'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_xiaoyu on auth.users;
create trigger on_auth_user_created_xiaoyu
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Create a meeting with a short invitation code and reserve the host as participant.
create or replace function public.create_meeting(p_title text default '小宇会议')
returns table(meeting_id uuid, meeting_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_code text;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception '账号资料不存在';
  end if;
  loop
    v_code := upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8));
    exit when not exists (select 1 from public.meetings m where m.code = v_code);
  end loop;
  insert into public.meetings(code, host_id, title)
  values (v_code, auth.uid(), coalesce(nullif(trim(p_title), ''), '小宇会议'))
  returning id into v_id;
  insert into public.meeting_participants(meeting_id, user_id)
  values (v_id, auth.uid());
  return query select v_id, v_code;
end;
$$;
revoke all on function public.create_meeting(text) from public;
grant execute on function public.create_meeting(text) to authenticated;

-- Atomically reserve a seat. The meeting row lock prevents two simultaneous
-- join requests from exceeding the five-person limit.
create or replace function public.join_meeting(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_id uuid;
  v_status text;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  select m.id, m.status
    into v_meeting_id, v_status
    from public.meetings m
   where m.code = upper(trim(p_code))
   for update;

  if v_meeting_id is null then
    raise exception '会议号不存在';
  end if;
  if v_status <> 'active' then
    raise exception '会议已结束';
  end if;

  select count(*) into v_count
    from public.meeting_participants p
   where p.meeting_id = v_meeting_id
     and p.left_at is null;

  if not exists (
    select 1 from public.meeting_participants p
     where p.meeting_id = v_meeting_id
       and p.user_id = auth.uid()
       and p.left_at is null
  ) and v_count >= 5 then
    raise exception '会议人数已满（最多 5 人）';
  end if;

  insert into public.meeting_participants (meeting_id, user_id, joined_at, left_at)
  values (v_meeting_id, auth.uid(), now(), null)
  on conflict (meeting_id, user_id)
  do update set joined_at = now(), left_at = null;

  return v_meeting_id;
end;
$$;

create or replace function public.leave_meeting(p_meeting_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;
  update public.meeting_participants
     set left_at = now()
   where meeting_id = p_meeting_id
     and user_id = auth.uid()
     and left_at is null;
end;
$$;

alter table public.profiles enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_participants enable row level security;

drop policy if exists "profile read self" on public.profiles;
create policy "profile read self" on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists "meeting read host or participant" on public.meetings;
create policy "meeting read host or participant" on public.meetings
  for select to authenticated using (
    host_id = auth.uid() or exists (
      select 1 from public.meeting_participants p
       where p.meeting_id = id and p.user_id = auth.uid()
    )
  );

drop policy if exists "host create meeting" on public.meetings;
create policy "host create meeting" on public.meetings
  for insert to authenticated with check (host_id = auth.uid());

-- SECURITY DEFINER helper avoids recursive RLS evaluation on the
-- meeting_participants table while checking whether the caller is in the room.
create or replace function public.is_active_meeting_member(p_meeting_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $
  select exists (
    select 1 from public.meeting_participants p
     where p.meeting_id = p_meeting_id
       and p.user_id = auth.uid()
       and p.left_at is null
  );
$;
revoke all on function public.is_active_meeting_member(uuid) from public;
grant execute on function public.is_active_meeting_member(uuid) to authenticated;

drop policy if exists "participant list visible to meeting members" on public.meeting_participants;
create policy "participant list visible to meeting members" on public.meeting_participants
  for select to authenticated using (
    user_id = auth.uid() or exists (
      select 1 from public.meetings m
       where m.id = meeting_id and m.host_id = auth.uid()
    ) or public.is_active_meeting_member(meeting_id)
  );

revoke all on function public.join_meeting(text) from public;
grant execute on function public.join_meeting(text) to authenticated;
revoke all on function public.leave_meeting(uuid) from public;
grant execute on function public.leave_meeting(uuid) to authenticated;

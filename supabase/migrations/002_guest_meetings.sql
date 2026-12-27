-- Guest access for employees without accounts.
-- Deploy after 001_meeting_core.sql. Guest tokens are stored only as SHA-256 hashes.

create table if not exists public.guest_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  joined_at timestamptz not null default now(),
  left_at timestamptz
);

create index if not exists guest_participants_active_idx
  on public.guest_participants(meeting_id) where left_at is null;

alter table public.guest_participants enable row level security;
-- No client-side policies: only service-role Edge Functions can read/write guest tokens.

create or replace function public.join_guest_meeting(
  p_code text,
  p_display_name text,
  p_token_hash text
)
returns table(meeting_id uuid, guest_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_id uuid;
  v_status text;
  v_count integer;
  v_guest_id uuid;
  v_name text := trim(coalesce(p_display_name, ''));
begin
  if v_name = '' or char_length(v_name) > 40 then
    raise exception '请输入 1 到 40 个字符的参会姓名';
  end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception '访客凭证无效';
  end if;

  select m.id, m.status into v_meeting_id, v_status
    from public.meetings m
   where m.code = upper(trim(coalesce(p_code, '')))
   for update;

  if v_meeting_id is null then raise exception '会议号不存在'; end if;
  if v_status <> 'active' then raise exception '会议已结束'; end if;

  select
    (select count(*) from public.meeting_participants p
      where p.meeting_id = v_meeting_id and p.left_at is null)
    +
    (select count(*) from public.guest_participants g
      where g.meeting_id = v_meeting_id and g.left_at is null)
    into v_count;

  if v_count >= 5 then raise exception '会议人数已满（最多 5 人）'; end if;

  insert into public.guest_participants(meeting_id, display_name, token_hash)
  values (v_meeting_id, v_name, p_token_hash)
  returning id into v_guest_id;

  return query select v_meeting_id, v_guest_id;
end;
$$;

revoke all on function public.join_guest_meeting(text, text, text) from public, anon, authenticated;
grant execute on function public.join_guest_meeting(text, text, text) to service_role;

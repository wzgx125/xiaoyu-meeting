-- Fix meeting-code generation without relying on pgcrypto.gen_random_bytes/search_path.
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
    v_code := upper(substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));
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

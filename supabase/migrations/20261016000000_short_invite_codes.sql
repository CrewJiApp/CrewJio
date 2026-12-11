-- Group invite codes: 6 characters (was 12), easier to read out and type.
-- Letters and digits that are hard to mix up (no 0/o, 1/l/i). Existing groups keep their codes.
create function public.new_invite_code() returns text
language plpgsql set search_path = '' as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.groups where invite_code = v_code);
  end loop;
  return v_code;
end;
$$;

alter table public.groups alter column invite_code set default public.new_invite_code();

-- Joining ignores capital letters and stray spaces.
create or replace function public.join_group(p_invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_group uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  select id into v_group from public.groups where invite_code = lower(trim(p_invite_code));
  if v_group is null then
    raise exception 'invite not found';
  end if;
  insert into public.group_members (group_id, user_id)
  values (v_group, (select auth.uid()))
  on conflict do nothing;
  return v_group;
end;
$$;

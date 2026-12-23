-- Partner invite codes: 6 characters (was 10), easier to read out and type.
-- Capital letters and digits that are hard to mix up (no 0/O, 1/I/L). Codes already handed out
-- (10 characters) keep working until they expire. Digits alone would be only a million
-- combinations; a partner sees the whole roster, so the code keeps letters in it.
create function public.new_partner_code() returns text
language plpgsql set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.partner_invites where code = v_code);
  end loop;
  return v_code;
end;
$$;

alter table public.partner_invites alter column code set default public.new_partner_code();

-- Accepting ignores capitals, stray spaces and dashes ("k7m-4pq" works).
create or replace function public.accept_partner_invite(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_owner uuid;
begin
  if v_me is null then
    raise exception 'not signed in';
  end if;
  select owner_id into v_owner from public.partner_invites
  where code = upper(regexp_replace(p_code, '[\s-]', '', 'g')) and expires_at > now();
  if v_owner is null then
    raise exception 'invite not found';
  end if;
  if v_owner = v_me then
    raise exception 'this is your own invite';
  end if;
  if exists (
    select 1 from public.partners
    where status = 'active' and (v_me in (requester_id, addressee_id) or v_owner in (requester_id, addressee_id))
  ) then
    raise exception 'already has a partner';
  end if;
  -- Replace any earlier pending request between the two.
  delete from public.partners
  where (requester_id = v_owner and addressee_id = v_me) or (requester_id = v_me and addressee_id = v_owner);
  insert into public.partners (requester_id, addressee_id, status, accepted_at)
  values (v_owner, v_me, 'active', now());
  delete from public.partner_invites where owner_id = v_owner;
  return v_owner;
end;
$$;

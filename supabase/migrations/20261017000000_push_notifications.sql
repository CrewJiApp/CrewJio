-- Push notifications (CrewJio 1.0.2). A phone that agrees to notifications stores one Expo push
-- token. The Edge Functions send the messages; the app never sends one itself.
--
-- * push_tokens: who may be notified, on which phone. Owner-only. A token is a random address for
--   one phone, not a name or number. People turn it off in Me, which deletes the row.
-- * push_sends: a log used only to cap how many alerts one person can trigger a day. Not readable
--   by the app. Holds no message text.
-- The text of a message is built on the server from the sender's display name and the kind of
-- event, never from the roster, so nothing about flights or places leaves through a notification.

create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,60}\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index push_tokens_user on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

-- People can see and remove their own tokens. Adding goes through register_push_token, because
-- a phone that changes hands (sign out, sign in as someone else) must move its token.
create policy push_tokens_select_own on public.push_tokens
  for select to authenticated using (user_id = (select auth.uid()));
create policy push_tokens_delete_own on public.push_tokens
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, delete on public.push_tokens to authenticated;

create function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  -- The same phone may have belonged to someone else a moment ago.
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, (select auth.uid()), p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- Log of alerts someone caused, for the daily cap. Only the Edge Functions (service role) use it.
create table public.push_sends (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);

create index push_sends_sender_time on public.push_sends (sender_id, created_at);

alter table public.push_sends enable row level security;
-- No policies and no grants: not reachable from the app at all.

-- Reserve one alert for this person, or say they have sent too many in the last 24 hours.
create function public.claim_push_send(p_sender uuid, p_kind text, p_limit int)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_used int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_sender::text, 1));
  select count(*) into v_used from public.push_sends
    where sender_id = p_sender and created_at >= now() - interval '24 hours';
  if v_used >= p_limit then
    return false;
  end if;
  insert into public.push_sends (sender_id, kind) values (p_sender, p_kind);
  return true;
end;
$$;

revoke all on function public.claim_push_send(uuid, text, int) from public, anon, authenticated;
grant execute on function public.claim_push_send(uuid, text, int) to service_role;

-- Old log lines are of no use after a week.
create function public.prune_push_sends()
returns void
language sql security definer set search_path = '' as $$
  delete from public.push_sends where created_at < now() - interval '7 days';
$$;

revoke all on function public.prune_push_sends() from public, anon, authenticated;
grant execute on function public.prune_push_sends() to service_role;

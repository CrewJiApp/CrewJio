-- Announcements from the CrewJio owner, now and scheduled (CrewJio 1.0.3).
--
-- * push_tokens gets two choices per phone: partner_alerts (the 1.0.2 alerts, on by default for a phone that
--   registered under 1.0.2) and news (announcements, OFF until the person switches "News from CrewJio" on,
--   because Apple only allows promotional notifications to people who opted in). Announcements go only to
--   phones with news = true.
-- * scheduled_notifications: what the owner has queued. Closed to the app completely (no policies, no
--   grants); only the Edge Function (service role) reads and writes it.

alter table public.push_tokens
  add column partner_alerts boolean not null default true,
  add column news boolean not null default false;

-- A phone that changes hands starts again from the defaults; the same person registering again keeps their choices.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, (select auth.uid()), p_platform)
  on conflict (token) do update set
    partner_alerts = case when public.push_tokens.user_id = excluded.user_id then public.push_tokens.partner_alerts else true end,
    news = case when public.push_tokens.user_id = excluded.user_id then public.push_tokens.news else false end,
    user_id = excluded.user_id,
    platform = excluded.platform,
    updated_at = now();
end;
$$;

-- The person's two choices for this phone. Neither on means the phone is forgotten.
create function public.set_push_choices(p_token text, p_platform text, p_partner boolean, p_news boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;
  if not (p_partner or p_news) then
    delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
    return;
  end if;
  insert into public.push_tokens (token, user_id, platform, partner_alerts, news)
  values (p_token, (select auth.uid()), p_platform, p_partner, p_news)
  on conflict (token) do update set
    user_id = excluded.user_id, platform = excluded.platform,
    partner_alerts = excluded.partner_alerts, news = excluded.news, updated_at = now();
end;
$$;

revoke all on function public.set_push_choices(text, text, boolean, boolean) from public, anon;
grant execute on function public.set_push_choices(text, text, boolean, boolean) to authenticated;

create table public.scheduled_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 178),
  send_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'sending', 'sent', 'cancelled', 'failed')),
  sent_count int,
  failed_count int,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index scheduled_notifications_due on public.scheduled_notifications (send_at) where status = 'scheduled';

alter table public.scheduled_notifications enable row level security;
-- No policies and no grants: not reachable from the app at all.
revoke all on public.scheduled_notifications from public, anon, authenticated;

-- Takes the next due message and marks it "sending" in one step, so two runs at once can never send it twice.
create function public.claim_due_notification()
returns setof public.scheduled_notifications
language sql security definer set search_path = '' as $$
  update public.scheduled_notifications
     set status = 'sending'
   where id = (
     select id from public.scheduled_notifications
      where status = 'scheduled' and send_at <= now()
      order by send_at
      limit 1
      for update skip locked
   )
  returning *;
$$;

revoke all on function public.claim_due_notification() from public, anon, authenticated;
grant execute on function public.claim_due_notification() to service_role;

-- The phones of the person with this email, for "send a test to me". Service role only.
create function public.push_tokens_for_email(p_email text)
returns table (token text)
language sql security definer set search_path = '' as $$
  select t.token
    from auth.users u
    join public.push_tokens t on t.user_id = u.id
   where lower(u.email) = lower(trim(p_email));
$$;

revoke all on function public.push_tokens_for_email(text) from public, anon, authenticated;
grant execute on function public.push_tokens_for_email(text) to service_role;

# Setting up notifications (CrewJio 1.0.2)

What it does: a person switches on **Me → Alerts from your partner**. After that, their partner gets a short alert when they save a flight change (if they leave "Alert my partner" on) and when the two of them connect. The alert only says the person's first name and the kind of change ("Aisha has a delayed flight. Open CrewJio to see the updated days."). It never shows flights, places or times. Groups are never alerted. You can also send everyone with alerts on an announcement.

Do these once, in this order. Nothing here changes what people see until the new app version is out.

## 1. Run the database change (about 1 minute)
Supabase → SQL Editor → New query → paste the whole of `supabase/migrations/20261017000000_push_notifications.sql` → Run. It adds two tables (`push_tokens`, `push_sends`) and three small functions. It does not touch any existing data.

## 2. Deploy the two functions (about 2 minutes)
In Terminal, in the project folder:
```
npx supabase functions deploy notify-partner
npx supabase functions deploy announce
```
Then set the secret for announcements. Pick a long random phrase (at least 20 characters) and keep it private. It is **not** the same as any other key:
```
npx supabase secrets set ANNOUNCE_SECRET="paste-a-long-random-phrase-here"
```
(Optional) `PUSH_DAILY_LIMIT` is how many alerts one person can set off per day. It defaults to 20.

## 3. Give the app its Expo project id (about 2 minutes)
Notifications need the Expo project id inside the app. In Terminal, in the `app/` folder:
```
npx eas-cli project:info
```
It prints an ID that looks like `1a2b3c4d-....`. Send it to Claude and it goes into `app/app.json` (under `extra.eas.projectId`). Without it the "Alerts" switch will say it could not turn on.

## 4. Apple's push key (EAS asks you during the build)
When you run `npx eas-cli build --platform ios --profile production`, EAS may ask: **"Generate a new Apple Push Notifications service key?"** Answer **Yes**. If it does not ask, run `npx eas-cli credentials`, choose iOS, production, "Push Notifications: Manage your Apple Push Notifications Service key", and let it create one. This needs your Apple Developer login, like the build already does.

## 5. Build, test, submit
Build as usual (the `app.json` version is already 1.0.2). In TestFlight, with **two phones and two accounts that are partners**:
1. On phone B: Me → switch on "Alerts from your partner" → Allow.
2. On phone A: open a flight → "Delayed, stuck or changed?" → make a change → leave "Alert my partner" on → Save.
3. Phone B should show: "<A's first name> has a delayed flight. Open CrewJio to see the updated days." Tapping it opens the Partner tab.
4. Switch the alerts off on phone B, repeat step 2: nothing arrives.
Tell me if step 3 does not work and I will look at the function logs with you (Supabase → Edge Functions → notify-partner → Logs).

## 6. App Store Connect
- **App Privacy**: add **Device ID** (the push token): collected, linked to the user, not used for tracking, purpose **App Functionality**. Everything else stays as it is.
- When you submit 1.0.2, say in the review notes: "Me → Alerts from your partner is optional. It sends a short alert to the person's own partner, with no flight details." (The text is already in `docs/store-listing.md`.)
- The website privacy policy needs one line about alerts. It is in a pull request for you to approve (see the chat).

## Sending news to everyone (now or scheduled), from the website
Needs migration `20261019000000_news_and_scheduled_notifications.sql` (`npx supabase db push`) and the redeployed function (`npx supabase functions deploy announce`). The website page is `https://crewjio.com/admin/notify` (it is not linked anywhere and search engines are told to skip it).

0. **One time, in Vercel** (Project → Settings → Environment Variables, then Redeploy): add `ADMIN_PASSWORD` (a password you choose, at least 12 characters) and `ANNOUNCE_SECRET` (the same value as the Supabase secret). Both stay on the server.
1. Open the page and sign in with your password. The sign-in lasts 8 hours.
2. Write the title (up to 60 characters) and message (up to 178). The preview shows how it looks on a locked phone.
3. Under **Check before sending**, use **Send a test to me only** first, using the email you sign in to CrewJio with. It goes only to your own phone.
4. **See who would get it** shows how many phones would get it. Nothing is sent.
5. Choose **Send now** or **Schedule** (times are Singapore time), then press the button. The right side lists what is coming up and what was already sent, with how many phones got it, and lets you cancel one that has not gone yet.

**Who gets it:** only people who switched on **Me → Notifications → News from CrewJio**. It is off until they switch it on (Apple only allows promotional notifications to people who agreed). People who already had partner alerts on in 1.0.2 do not get news until they switch that second option on in 1.0.3.

**Scheduled messages need a one-time schedule** that wakes the function every minute (Supabase pg_cron). In the Supabase dashboard, SQL editor, once:
```
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('PASTE_YOUR_ANNOUNCE_SECRET_HERE', 'announce_secret');
select cron.schedule('send-scheduled-news', '* * * * *', $$
  select net.http_post(
    url := 'https://hbkgdboajxosbzvsorfr.supabase.co/functions/v1/announce',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'announce_secret')),
    body := '{"action":"run_due"}'::jsonb
  );
$$);
```
(Replace the placeholder with the secret in the SQL editor only, never in chat.) To switch it off later: `select cron.unschedule('send-scheduled-news');`. A message goes out within about a minute of its time.

You can also call the function directly, for example the dry run: `curl -s -X POST "https://hbkgdboajxosbzvsorfr.supabase.co/functions/v1/announce" -H "Authorization: Bearer YOUR_ANNOUNCE_SECRET" -H "Content-Type: application/json" -d '{"title":"Hello","body":"Test","dryRun":true}'`. Other actions: `test` (with `email`), `list`, `cancel` (with `id`), `run_due`.

## What is stored
`push_tokens`: one random address per phone that switched alerts or news on (no name or number), with two yes/no choices (partner alerts, news), removed when the person switches both off, signs out or deletes the account. `scheduled_notifications`: the owner's queued messages (title, text, time, result), closed to the app. `push_sends`: who set off an alert and when, with no text, only to apply the daily limit; cleared after a week.

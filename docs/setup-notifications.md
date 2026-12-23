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

## Sending an announcement to everyone with alerts on
First do a dry run, which only counts who would get it:
```
curl -s -X POST "https://hbkgdboajxosbzvsorfr.supabase.co/functions/v1/announce" \
  -H "Authorization: Bearer YOUR_ANNOUNCE_SECRET" -H "Content-Type: application/json" \
  -d '{"title":"CrewJio 1.0.2 is out","body":"Flight changes, place names and partner alerts. Update in the App Store.","dryRun":true}'
```
It answers `{"ok":true,"dryRun":true,"wouldSendTo":12}`. Run it again with `"dryRun":true` removed to send for real. The title can be up to 60 characters and the text up to 178. Only send things people would want: it goes to everyone with alerts on, and they can switch it off.

## What is stored
`push_tokens`: one random address per phone that switched alerts on (no name or number), removed when the person switches alerts off, signs out or deletes the account. `push_sends`: who set off an alert and when, with no text, only to apply the daily limit; cleared after a week.

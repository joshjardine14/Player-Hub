# Player Hub

A player-facing app with a staff hub. Players log in on their phone and see **their own** data:

- **Home**: this week's schedule, latest session vs squad average, week-so-far vs last week, today's gym, staff messages
- **Sessions**: every training session's GPS, compared with the squad and with their own recent average, plus trends
- **Weekly**: weekly totals vs the previous week and the squad, distance by day, and staff comments
- **Matches**: their match output vs the team average, and the full team table
- **Gym**: their own programmes plus any squad programme, with today's session highlighted
- **Nutrition**: plan and targets, supplements, food preferences, and body composition trend
- **Testing**: every test with latest, previous, change and best, with a trend chart
- **Squad**: named leaderboards, squad averages by session type, and the week schedule

Staff get a hub to manage players and logins, **import straight from the Sport Science & Medical dashboard**, upload GPS CSVs, build gym programmes, publish schedules, enter results, testing and nutrition, and write weekly comments. Staff can also open any player's view to see exactly what that player sees.

It's a static website (no build step) that runs free on **GitHub Pages**, with its data in **Supabase**, a free hosted database that handles the logins.

---

## How privacy works

- A player can only ever **read** data. Only staff can change anything.
- Personal data (testing, nutrition, personal gym programmes, personal comments) is locked to that player **by the database itself** (row-level security in `supabase/schema.sql`), not just hidden by the app. Even someone who edits the app's code can't load another player's rows.
- Squad-wide data that every player can see: GPS (for leaderboards and averages), match results, schedules, squad gym programmes and squad messages.
- **No medical data is in this app.** The dashboard importer uses an allow-list and only reads GPS, match GPS, gym plans, testing, skinfolds, food preferences, supplements, schedules and squad numbers. Injuries, availability, rehab, readiness and medical notes are never read.
- Someone who signs up with an email that isn't on your list sees nothing.

---

## 1. Try it first (demo mode)

With `config.js` left as it is, the app runs in **demo mode** with made-up players, stored only in your browser. You can enter as staff or as any player.

To run it on your computer you need a small local web server, because it won't work by double-clicking `index.html`. The easiest way is to push it to GitHub Pages (step 3) and open it there. It works in demo mode online too.

---

## 2. Create the database (Supabase, free)

1. Go to **supabase.com** → sign up → **New project**. Pick a name, set a database password (keep it safe), and choose the region nearest you (e.g. London).
2. When it's ready, open **SQL Editor → New query**. Paste the whole of `supabase/schema.sql` and press **Run**.
3. Still in the SQL editor, make yourself the first staff member (use the email you'll log in with):
   ```sql
   insert into public.staff(email) values (lower('you@yourclub.com'));
   ```
4. **Authentication → Sign In / Providers → Email**: make sure **Confirm email is ON** (it is by default). This matters: logins are linked by email, so people must prove they own the email address.
5. **Authentication → URL Configuration**: set **Site URL** to your GitHub Pages address from step 3 (e.g. `https://yourname.github.io/player-hub/`) and add the same address under **Redirect URLs**.
6. **Project Settings → API**: copy the **Project URL** and the **anon public** key into `config.js`:
   ```js
   supabaseUrl: 'https://xxxxxxxx.supabase.co',
   supabaseAnonKey: 'eyJhbGciOi...',
   ```
   The anon key is meant to be public, so it's safe to commit. **Never** put the `service_role` key anywhere in this project.

> **Emails:** Supabase's built-in email sender only allows a handful of emails per hour, which is fine for testing. Before inviting the whole squad, connect a free email provider under **Authentication → Emails → SMTP Settings** (Resend, Brevo, etc.) so sign-up and password-reset emails all go out.
>
> **Free plan:** a free Supabase project pauses after a week with no activity. Opening the app regularly keeps it awake, and you can un-pause it from the Supabase dashboard.

---

## 3. Put it on GitHub Pages

1. Create a new repository on github.com (e.g. `player-hub`). It can be **private** if you're on a GitHub plan that allows Pages for private repos; otherwise public is fine, since no data lives in the code.
2. Upload everything in this folder (keep the folder structure), or with git:
   ```
   git init
   git add .
   git commit -m "Player Hub"
   git branch -M main
   git remote add origin https://github.com/YOURNAME/player-hub.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / root → Save**. After a minute your app is live at `https://YOURNAME.github.io/player-hub/`.
4. Edit `config.js` with your Supabase details (step 2.6), plus `clubName` and optionally `logoUrl`, then commit. Refresh, and you'll see the login screen instead of demo mode.

---

## 4. Set up the squad

1. Open the app and choose **First time? Create account** with your staff email and a password. Confirm via the email link, then log in.
2. **Import from dashboard** (recommended): in the Sport Science & Medical dashboard, add `#export-standalone` to the end of its address. On the export screen press **1. Download data** (you don't need the photos file). Then in Player Hub go to **Staff hub → Import from dashboard**, choose that file, tick what to bring across and press **Import now**. Players are created automatically from the names in your data.
3. **Players** tab: check names, numbers and positions, and enter each player's **login email**.
4. Tell the players to open the app link, press **First time? Create account** with **that same email**, confirm the email, and log in. On a phone, use the browser's "Add to Home Screen" option so it behaves like an app.

---

## Weekly workflow

| You want to… | Do this |
|---|---|
| Bring everything across from the dashboard | Dashboard → `#export-standalone` → *Download data* → Player Hub → **Import from dashboard**. Re-importing updates existing rows and never duplicates them, so you can do this daily. |
| Add one day's GPS without the dashboard | **GPS upload** → choose the Catapult CSV → check the date, type and MD code → Save |
| Give someone a gym programme | **Gym programmes** → New programme → choose the player (or *Whole squad*). Use **Copy to other players…** to hand out individual copies. |
| Publish the week | **Schedule** → pick the week → fill in the days (*Copy from last week* saves time) → Publish |
| Comment on a player's week | **Weekly comments** → choose the week → type comments (and an optional squad message) → Save |
| Add testing | **Testing** → single result, or upload a CSV with `Name, Date, Test, <measures…>` |
| Check what a player sees | **Overview → See what a player sees**, or the *Player view* switch at the top |

Names must match exactly between your exports and the Players list. If a name is spelled differently, rename the player in **Players** and re-import.

---

## Files

```
index.html              page shell
config.js               ← the only file you normally edit
css/app.css             styling
js/app.js               login, loading, navigation
js/player.js            player screens
js/staff.js             staff hub screens
js/importer.js          dashboard export + CSV readers (medical allow-list lives here)
js/metrics.js           GPS metric names and Catapult column matching
js/data.js              averages, weekly totals
js/store.js             database access (Supabase, or demo mode)
js/demo.js              made-up demo data
supabase/schema.sql     database tables + security rules
test-data/              a small made-up dashboard export, for trying the importer
```

### Changing the GPS columns
If your GPS export uses different column names, add them to `COLUMN_GUESS` in `js/metrics.js`. You can also match columns by hand on the GPS upload screen ("Column matching").

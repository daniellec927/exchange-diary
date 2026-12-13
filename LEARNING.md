# Learning notes: how 교환일기 works

Read this alongside the code. Every file also has comments that explain the *why*.

## 1. The big picture

```
 iPhone (Safari / home-screen app)
 ├─ index.html + css + js   ← static files, served by GitHub Pages (free)
 │
 └─ talks over HTTPS to ──► Supabase (free tier)
                             ├─ Auth      : IDs + passwords, login sessions
                             ├─ Postgres  : members, entries, comments tables
                             └─ Storage   : the photos bucket
```

**Why two services?** GitHub Pages can only serve *files*: it can't run code or store anything. So the "backend" (database + logins) lives at Supabase, and the website talks to it directly from the browser. This setup is often called **"static frontend + Backend-as-a-Service"**.

## 2. If the key is public, why is the data safe? (Row Level Security)

`js/config.js` contains your Supabase key, and anyone can read it with View Source. That is **by design**. The key only lets someone *ask* the database something. Postgres then checks every request against the **policies** in `supabase/schema.sql`:

```sql
create policy "entries insert" on public.entries for insert to authenticated
  with check (author_id = auth.uid() and public.is_member());
```

In plain words: *you can only add an entry if it's signed with your own ID and you're in the club.* `auth.uid()` comes from the login token, which can't be faked, so editing the JavaScript doesn't help an attacker.

**The server code** works the same way. `join_club()` is a database function that compares the code *on the server*. The code itself sits in a table with RLS on and **zero** policies, so no one can read it through the app. A stranger who makes an account without the code can't see a single entry.

👉 Try it: in the Supabase SQL editor, run `select * from club_secret;` (works, since you're the admin). From the app, the same query returns nothing.

## 3. Database design (relational modelling)

```
auth.users 1──1 members 1──* entries 1──* comments
                     └──────────────────────* comments (author)
```

- **Primary key** (`id`): the unique ID of each row.
- **Foreign key** (`references members(id)`): an entry must point to a real member.
- **`on delete cascade`**: delete an entry and its comments are deleted too.
- **`check (...)`**: the database itself refuses empty or huge diary text.
- **Indexes**: like a book's index, they make "newest entries first" fast.

In `api.js` this one line is a **join**:
```js
.select('*, author:members(*), comments(count)')
```
It means: *give me each entry, plus its author's profile, plus how many comments it has*, all in one request.

## 4. The frontend: one page, many screens (hash routing)

`index.html` has an empty `<main id="app">`. `app.js` reads the URL after `#` (`#/feed`, `#/entry/42`, `#/stats`) and draws the matching screen. Everything after `#` stays in the browser and never goes to the server, so GitHub Pages only ever serves `index.html`. That's what makes a **single-page app** work on static hosting.

Things to notice in `app.js`:
- **`esc()`**: every bit of user text is escaped before it goes into HTML. Without it, a friend could type `<script>` into a diary and run code on your phone. That attack is **XSS**. (Try writing `<b>hi</b>` in an entry; it shows the tags as text.)
- **`renderId`**: if you tap away while a screen is loading, the old screen stops itself, so a slow response can't paint over the new one (a **race condition**).
- **Drafts**: the write screen saves to `localStorage` as you type.

## 5. Separation of concerns: api.js vs demo.js

The screens never talk to Supabase directly; they call `api.listEntries()` and similar functions. `demo.js` implements the *same functions* on top of `localStorage`. Because both share one **interface**, the UI doesn't care which backend it gets. That's how demo mode works, and it's the same idea as "mocking" in tests.

## 6. Analytics: pure functions + tests

`stats.js` takes a list of dates (`'2026-12-13'`) and returns numbers. It never touches the database or the screen, so it's easy to test:

```bash
node tests/stats.test.mjs
```

Ideas worth reading:
- **Streaks**: put dates in a `Set`, then walk backwards from today while each day is in the set. Missing today doesn't break the streak until midnight (a "grace period").
- **Weeks**: every date maps to its Monday (`weekStart`), and we count per Monday. That's **bucketing**, the same thing SQL's `GROUP BY date_trunc('week', ...)` does.
- **Why UTC math?** When clocks change for daylight saving, a "day" can last 23 or 25 hours, which breaks naive millisecond math. Doing the math in UTC on dates avoids that.

**Challenge:** move the weekly counts into SQL as a view:
```sql
create view weekly_counts as
select author_id, date_trunc('week', entry_date)::date as week, count(*)
from entries group by 1, 2;
```

## 7. Making it feel like an iPhone app (PWA)

- `manifest.webmanifest`: name, icon, `"display": "standalone"` (no Safari bars).
- `<meta name="apple-mobile-web-app-capable">` + `apple-touch-icon`: iOS-specific bits.
- `viewport-fit=cover` + `env(safe-area-inset-top)` in CSS: content stays clear of the notch and home bar.
- `font-size: 16px` on inputs: below that, iOS zooms in when you tap a field.
- `sw.js` (**service worker**): a background script that caches the app's files, so it opens instantly and works offline. It uses a *network-first* strategy, so you always get the newest version when online.

## 8. Photos

iPhone photos are 3–8 MB. `compressImage()` in `api.js` draws each photo onto a `<canvas>` at most 1280px wide and exports a ~200 KB JPEG before uploading. The `photos` bucket is **private**: the app asks for **signed URLs** (links that expire after an hour) to display them.

## Ideas for next steps

- ❤️ Reactions (a `reactions` table: entry_id, member_id, emoji, with a unique pair)
- 🔔 "Your turn!" mode: a real 교환일기 passes the diary around in order
- ✏️ Editing entries (the policy already allows it; add a screen)
- 🌙 Dark mode with `@media (prefers-color-scheme: dark)`
- ⏱ Realtime: `sb.channel('entries').on('postgres_changes', ...)` to show new entries live

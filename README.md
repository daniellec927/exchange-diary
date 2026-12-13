# 교환일기 · Exchange Diary

A small, cute shared diary for a group of friends: an iPhone-installable web app hosted on GitHub Pages, with Supabase for logins, the database and photo storage.

- ✏️ Write diary entries with a mood, title and up to 4 photos (shrunk in the browser before upload)
- 💬 Comment on each other's entries
- 🔥 Analytics: current and longest writing streaks, entries per week and per month, a monthly calendar, and a friend leaderboard
- 🔐 Friends join with an ID, a password and a shared server code, checked on the server
- 📱 Add to Home Screen on iPhone for a full-screen app with an icon

No build step and no frameworks: plain HTML, CSS and JavaScript modules.

## Try it right now (demo mode)

With `js/config.js` left empty, the app runs in **demo mode**: data lives only in your browser, and there are two made-up friends.

```bash
cd exchange-diary
python3 -m http.server 8000
```

Open http://localhost:8000 and log in as `mina` / `demo123`, or sign up with server code `demo`.

## Set up the real backend (about 10 minutes)

1. **Create a Supabase project:** go to [supabase.com](https://supabase.com) → New project (the free tier is plenty).
2. **Create the tables and rules:** open SQL Editor → New query, paste all of [`supabase/schema.sql`](supabase/schema.sql), and **first change `'change-me-123'`** to your group's server code. Then click Run.
3. **Turn off email confirmation:** go to Authentication → Sign In / Providers → Email, and switch **Confirm email** off. Friends sign up with an ID, not a real email.
4. **Connect the app:** in Project Settings → API, copy the **Project URL** and the **anon / publishable key** into [`js/config.js`](js/config.js).
5. **Publish:** push this folder to a GitHub repo named `exchange-diary`, then go to Settings → Pages → Deploy from branch → `main` / root. It will be live at `https://<your-username>.github.io/exchange-diary/`.
6. **Invite friends:** send them the link and the server code. On iPhone: Safari → Share ⬆︎ → **Add to Home Screen**.

To change the code later, run this in the SQL Editor:
```sql
update public.club_secret set code = 'new-code';
```

## Project layout

```
index.html              the single page; screens are drawn by JS
css/style.css           all the cute 🎀
js/config.js            your Supabase URL + key (the only file you edit)
js/app.js               screens, navigation (hash routing), events
js/api.js               all backend calls (Supabase) + photo compression
js/demo.js              fake localStorage backend with the same functions
js/stats.js             streak / weekly / monthly math (pure functions)
sw.js                   service worker: offline app shell
manifest.webmanifest    makes it installable
supabase/schema.sql     tables + Row Level Security policies
tests/stats.test.mjs    node tests/stats.test.mjs
```

See [LEARNING.md](LEARNING.md) for how it all fits together.

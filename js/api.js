// ============================================================
//  api.js — every conversation with the backend lives here.
//
//  The UI (app.js) only calls these functions, never Supabase
//  directly. That separation means we could swap Supabase for
//  something else, and it's why DEMO MODE can exist: it's the
//  same functions, backed by localStorage instead.
// ============================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY, LOGIN_EMAIL_DOMAIN, DEMO_MODE } from './config.js';
import { createDemoApi } from './demo.js';

// ---------- helpers shared by both backends ----------

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

// Shrink an iPhone photo (often 4000px, 3-8 MB) to ≤1280px JPEG
// (~200 KB) in the browser before uploading. Saves storage + data.
export async function compressImage(file, maxSize = 1280, quality = 0.82) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

// Turn Supabase's English error messages into friendly ones.
function friendly(error) {
  const msg = error?.message || String(error);
  if (/Invalid login credentials/i.test(msg)) return '아이디 또는 비밀번호가 틀렸어요 (wrong ID or password)';
  if (/already registered|already exists|duplicate key.*username/i.test(msg)) return '이미 있는 아이디예요 (that ID is taken)';
  if (/wrong server code/i.test(msg)) return '서버 코드가 틀렸어요 (wrong server code)';
  if (/Password should be/i.test(msg)) return '비밀번호는 6자 이상 (password needs 6+ characters)';
  if (/Email not confirmed/i.test(msg)) return 'Turn off "Confirm email" in Supabase → Authentication → Sign In / Providers → Email';
  if (/Failed to fetch|NetworkError/i.test(msg)) return '인터넷 연결을 확인해 주세요 (no connection)';
  return msg;
}

// Wrap every API call so errors always come out friendly.
function wrapAll(api) {
  const out = {};
  for (const [name, fn] of Object.entries(api)) {
    out[name] = typeof fn !== 'function' ? fn : async (...args) => {
      try { return await fn(...args); }
      catch (e) { throw new Error(friendly(e)); }
    };
  }
  return out;
}

// ---------- the real backend ----------

async function createSupabaseApi() {
  // Loaded from a CDN as an ES module: no npm, no build step.
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }, // stay logged in
  });
  const emailFor = (username) => `${username.toLowerCase()}@${LOGIN_EMAIL_DOMAIN}`;

  // Supabase returns { data, error }; turn that into "return or throw".
  const unwrap = ({ data, error }) => { if (error) throw error; return data; };

  async function myId() {
    const { data } = await sb.auth.getSession();
    return data.session?.user?.id ?? null;
  }

  // Signed URLs for private photos, cached so scrolling doesn't re-ask.
  const urlCache = new Map();

  return {
    demo: false,

    async getSessionUserId() { return myId(); },

    async signUp({ username, password, code, displayName, avatar }) {
      // 1) check the code first so we don't create orphan accounts
      const ok = unwrap(await sb.rpc('check_code', { p_code: code }));
      if (!ok) throw new Error('wrong server code');
      // 2) create the login
      const { data, error } = await sb.auth.signUp({ email: emailFor(username), password });
      if (error) throw error;
      if (!data.session) throw new Error('Email not confirmed');
      // 3) become a member (the server re-checks the code)
      return unwrap(await sb.rpc('join_club', {
        p_code: code, p_username: username, p_display_name: displayName, p_avatar: avatar,
      }));
    },

    async signIn({ username, password }) {
      unwrap(await sb.auth.signInWithPassword({ email: emailFor(username), password }));
    },

    async signOut() { await sb.auth.signOut(); urlCache.clear(); },

    // For someone whose account exists but who never finished joining.
    async joinClub({ code, displayName, avatar }) {
      const { data } = await sb.auth.getSession();
      const username = data.session.user.email.split('@')[0]; // the ID they logged in with
      return unwrap(await sb.rpc('join_club', {
        p_code: code, p_username: username, p_display_name: displayName, p_avatar: avatar,
      }));
    },

    async getMe() {
      const id = await myId();
      if (!id) return null;
      return unwrap(await sb.from('members').select('*').eq('id', id).maybeSingle());
    },

    async updateMe(fields) {
      const id = await myId();
      return unwrap(await sb.from('members').update(fields).eq('id', id).select().single());
    },

    async listMembers() {
      return unwrap(await sb.from('members').select('*').order('joined_at'));
    },

    // Newest first, 20 at a time. `comments(count)` asks Postgres to
    // count each entry's comments in the same query (a join!).
    async listEntries({ before, author } = {}) {
      let q = sb.from('entries')
        .select('*, author:members(*), comments(count)')
        .order('created_at', { ascending: false })
        .limit(20);
      if (before) q = q.lt('created_at', before);
      if (author) q = q.eq('author_id', author);
      const rows = unwrap(await q);
      return rows.map((r) => ({ ...r, comment_count: r.comments?.[0]?.count ?? 0 }));
    },

    async getEntry(id) {
      const entry = unwrap(await sb.from('entries').select('*, author:members(*)').eq('id', id).single());
      const comments = unwrap(await sb.from('comments')
        .select('*, author:members(*)').eq('entry_id', id).order('created_at'));
      return { ...entry, comments };
    },

    async createEntry({ title, body, mood, entry_date, files = [] }) {
      const uid = await myId();
      const photos = [];
      for (const file of files) {
        const blob = await compressImage(file);
        const path = `${uid}/${crypto.randomUUID()}.jpg`;
        unwrap(await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' }));
        photos.push(path);
      }
      return unwrap(await sb.from('entries')
        .insert({ author_id: uid, title, body, mood, entry_date, photos })
        .select().single());
    },

    async deleteEntry(entry) {
      if (entry.photos?.length) await sb.storage.from('photos').remove(entry.photos);
      unwrap(await sb.from('entries').delete().eq('id', entry.id));
    },

    async addComment(entryId, body) {
      const uid = await myId();
      return unwrap(await sb.from('comments')
        .insert({ entry_id: entryId, author_id: uid, body })
        .select('*, author:members(*)').single());
    },

    async deleteComment(id) {
      unwrap(await sb.from('comments').delete().eq('id', id));
    },

    // { path: url } for a list of storage paths.
    async photoUrls(paths) {
      const missing = paths.filter((p) => !urlCache.has(p));
      if (missing.length) {
        const signed = unwrap(await sb.storage.from('photos').createSignedUrls(missing, 60 * 60));
        for (const s of signed) if (s.signedUrl) urlCache.set(s.path, s.signedUrl);
      }
      return Object.fromEntries(paths.map((p) => [p, urlCache.get(p)]));
    },

    // Just the dates, for the stats screen: tiny and fast.
    async listEntryDates() {
      return unwrap(await sb.from('entries').select('author_id, entry_date'));
    },
  };
}

// ---------- pick one ----------

export const api = wrapAll(DEMO_MODE ? createDemoApi({ compressImage }) : await createSupabaseApi());

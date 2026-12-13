// ============================================================
//  demo.js — a pretend backend that lives in localStorage.
//  Same function names as the Supabase one in api.js, so the
//  UI can't tell the difference. Great for designing screens
//  without touching real data.
//  Demo server code: "demo"
// ============================================================

import { todayISO, dayNum, isoFromDayNum } from './stats.js';

const KEY = 'exchange-diary-demo-v1';
const DEMO_CODE = 'demo';

function seed() {
  const today = dayNum(todayISO());
  const day = (ago) => isoFromDayNum(today - ago);
  const ts = (ago, h = 21) => new Date(Date.now() - ago * 864e5 - (21 - h) * 36e5).toISOString();
  const members = [
    { id: 'u-mina', username: 'mina', display_name: '미나', avatar: '🐱', color: '#ffd6e0', password: 'demo123', joined_at: ts(60) },
    { id: 'u-jun', username: 'jun', display_name: '준', avatar: '🐻', color: '#cdeaff', password: 'demo123', joined_at: ts(59) },
  ];
  const entries = [];
  const lines = [
    ['카페에서 ☕', '오늘은 새로 생긴 카페에 갔어! 딸기라떼가 진짜 맛있었다. 다음에 같이 가자 🍓'],
    ['비 오는 날', 'Rainy day, stayed in and watched movies all afternoon. Perfect.'],
    ['시험 끝!!', '드디어 시험 끝났다 🎉 오늘은 아무것도 안 하고 잘 거야'],
    ['산책', '노을이 너무 예뻐서 한참 걸었어. 사진 못 찍은 게 아쉽다'],
    ['', '오늘 하루 요약: 늦잠, 떡볶이, 행복'],
  ];
  const moods = ['😊', '🥰', '🥱', '😎', '🤔', '😭'];
  let n = 0;
  for (let ago = 40; ago >= 0; ago--) {
    for (const m of members) {
      const writes = m.id === 'u-mina' ? (ago < 9 || ago % 3 === 0) : (ago % 2 === 0 && ago > 1);
      if (!writes) continue;
      const [title, body] = lines[n % lines.length];
      entries.push({
        id: `e-${n}`, author_id: m.id, entry_date: day(ago), title, body,
        mood: moods[n % moods.length], photos: [], created_at: ts(ago, 20 + (n % 3)),
      });
      n++;
    }
  }
  const last = entries.at(-1);
  const comments = [
    { id: 'c-1', entry_id: last.id, author_id: 'u-jun', body: '나도 가고 싶다 ㅠㅠ', created_at: new Date().toISOString() },
  ];
  return { members, entries, comments, photos: {}, session: null };
}

export function createDemoApi({ compressImage }) {
  let db = JSON.parse(localStorage.getItem(KEY) || 'null') || seed();
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch { throw new Error('Demo storage is full: try fewer/smaller photos'); }
  };
  const wait = () => new Promise((r) => setTimeout(r, 120)); // feel like a network
  const pub = ({ password, ...m }) => m;                       // never leak "passwords"
  const member = (id) => pub(db.members.find((m) => m.id === id));
  const me = () => db.session && db.members.find((m) => m.id === db.session);
  const need = () => { if (!me()) throw new Error('not logged in'); return me(); };

  const toBlobUrl = (blob) => new Promise((res) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob);
  });

  return {
    demo: true,

    async getSessionUserId() { return db.session; },

    async signUp({ username, password, code, displayName, avatar }) {
      await wait();
      if (code !== DEMO_CODE) throw new Error('wrong server code');
      if (db.members.some((m) => m.username === username)) throw new Error('already registered');
      if (password.length < 6) throw new Error('Password should be at least 6 characters');
      const m = { id: `u-${crypto.randomUUID()}`, username, display_name: displayName, avatar,
        color: '#fff1b8', password, joined_at: new Date().toISOString() };
      db.members.push(m); db.session = m.id; save();
      return pub(m);
    },

    async signIn({ username, password }) {
      await wait();
      const m = db.members.find((x) => x.username === username && x.password === password);
      if (!m) throw new Error('Invalid login credentials');
      db.session = m.id; save();
    },

    async signOut() { db.session = null; save(); },
    async joinClub() { return pub(need()); },
    async getMe() { return me() ? pub(me()) : null; },

    async updateMe(fields) {
      Object.assign(need(), fields); save();
      return pub(me());
    },

    async listMembers() { need(); return db.members.map(pub); },

    async listEntries({ before, author } = {}) {
      need(); await wait();
      return db.entries
        .filter((e) => !before || e.created_at < before)
        .filter((e) => !author || e.author_id === author)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 20)
        .map((e) => ({ ...e, author: member(e.author_id),
          comment_count: db.comments.filter((c) => c.entry_id === e.id).length }));
    },

    async getEntry(id) {
      need(); await wait();
      const e = db.entries.find((x) => x.id === id);
      if (!e) throw new Error('entry not found');
      const comments = db.comments.filter((c) => c.entry_id === id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((c) => ({ ...c, author: member(c.author_id) }));
      return { ...e, author: member(e.author_id), comments };
    },

    async createEntry({ title, body, mood, entry_date, files = [] }) {
      const m = need(); await wait();
      const photos = [];
      for (const f of files) {
        const path = `${m.id}/${crypto.randomUUID()}.jpg`;
        db.photos[path] = await toBlobUrl(await compressImage(f, 640, 0.7)); // smaller in demo
        photos.push(path);
      }
      const e = { id: `e-${crypto.randomUUID()}`, author_id: m.id, entry_date, title, body, mood,
        photos, created_at: new Date().toISOString() };
      db.entries.push(e); save();
      return e;
    },

    async deleteEntry(entry) {
      const m = need();
      if (entry.author_id !== m.id) throw new Error('not yours');
      for (const p of entry.photos || []) delete db.photos[p];
      db.entries = db.entries.filter((e) => e.id !== entry.id);
      db.comments = db.comments.filter((c) => c.entry_id !== entry.id);
      save();
    },

    async addComment(entryId, body) {
      const m = need();
      const c = { id: `c-${crypto.randomUUID()}`, entry_id: entryId, author_id: m.id, body,
        created_at: new Date().toISOString() };
      db.comments.push(c); save();
      return { ...c, author: member(m.id) };
    },

    async deleteComment(id) {
      const m = need();
      db.comments = db.comments.filter((c) => !(c.id === id && c.author_id === m.id)); save();
    },

    async photoUrls(paths) { return Object.fromEntries(paths.map((p) => [p, db.photos[p]])); },

    async listEntryDates() {
      need();
      return db.entries.map(({ author_id, entry_date }) => ({ author_id, entry_date }));
    },

    resetDemo() { localStorage.removeItem(KEY); db = seed(); },
  };
}

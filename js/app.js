// ============================================================
//  app.js — screens, navigation, and user interaction.
//
//  How navigation works ("hash routing"):
//  The part of the URL after # (like #/entry/42) never goes to
//  the server, so GitHub Pages can serve one index.html and we
//  pick the screen in JavaScript. Every time the hash changes,
//  router() runs and draws the right screen into <main id="app">.
// ============================================================

import { api, USERNAME_RE } from './api.js';
import { summarize, todayISO, weekStart, currentStreak } from './stats.js';

const $app = document.getElementById('app');
const $tabbar = document.getElementById('tabbar');

// Things we remember while the app is open.
const state = { me: null, members: [], dates: null };

const AVATARS = ['🐰', '🐱', '🐻', '🐶', '🐼', '🦊', '🐸', '🐥', '🐹', '🐨', '🦄', '🐧', '🐯', '🐷', '🐳', '🦔'];
const MOODS = ['😊', '🥰', '🥳', '😎', '🥱', '😴', '🤔', '😭', '😡', '🤒'];
const COLORS = ['#ffd6e0', '#ffe9a8', '#c9f2e0', '#cdeaff', '#e6dcff', '#ffdcc2', '#f0f0f0'];
const TAPES = ['#ffe9a8', '#c9f2e0', '#cdeaff', '#e6dcff', '#ffd6e0', '#ffdcc2'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// ---------- tiny helpers ----------

// ESCAPE everything a user typed before putting it into HTML.
// Otherwise a friend could write <img src=x onerror=...> in a diary
// and run code on your phone (that attack is called "XSS").
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const $ = (sel, root = $app) => root.querySelector(sel);
const $$ = (sel, root = $app) => [...root.querySelectorAll(sel)];

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg });
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}

function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const thisYear = new Date().getFullYear() === y;
  return `${thisYear ? '' : y + '년 '}${m}월 ${d}일 (${wd})`;
}

function timeAgo(ts) {
  const s = (Date.now() - new Date(ts)) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`;
  return new Date(ts).toLocaleDateString('ko-KR');
}

const avatar = (m, size = '') =>
  `<div class="avatar ${size}" style="--c:${esc(m?.color)}">${esc(m?.avatar || '🙂')}</div>`;

const memberById = (id) => state.members.find((m) => m.id === id);

// Each screen render gets a number. If the user taps somewhere else
// while we're still loading, the old render sees it's stale and stops,
// so a slow response can't paint over the new screen.
let renderId = 0;

function show(html, { tabs = true } = {}) {
  $app.innerHTML = html;
  $app.onclick = null; // forget the previous screen's tap handler
  $app.classList.toggle('no-tabs', !tabs);
  $tabbar.classList.toggle('hidden', !tabs);
  window.scrollTo(0, 0);
}

function setTab(name) {
  for (const a of $$('a[data-tab]', $tabbar)) a.classList.toggle('on', a.dataset.tab === name);
  const meIco = $('a[data-tab="me"] .ico', $tabbar);
  if (state.me) meIco.textContent = state.me.avatar;
}

const loading = '<div class="spinner">🌸</div>';

// The dates of every entry, used by streaks & stats. Cached until
// something changes (new entry / delete).
async function getDates(force = false) {
  if (!state.dates || force) state.dates = await api.listEntryDates();
  return state.dates;
}
const myDates = (dates) => dates.filter((d) => d.author_id === state.me.id).map((d) => d.entry_date);

// Photos are private, so we first ask for temporary links, then fill
// in every <img data-path="..."> on the screen.
async function hydratePhotos(root = $app) {
  const imgs = $$('img[data-path]', root);
  if (!imgs.length) return;
  const urls = await api.photoUrls([...new Set(imgs.map((i) => i.dataset.path))]);
  for (const img of imgs) if (urls[img.dataset.path]) img.src = urls[img.dataset.path];
}

function photoGrid(paths, zoomable = false) {
  if (!paths?.length) return '';
  const cls = paths.length === 1 ? 'one' : '';
  const n = paths.length === 1 ? 1 : paths.length === 3 ? 3 : 2;
  return `<div class="photos ${cls}" style="--n:${n}">${paths.map((p) =>
    `<img data-path="${esc(p)}" alt="" loading="lazy" ${zoomable ? 'data-zoom' : ''}>`).join('')}</div>`;
}

function openLightbox(src) {
  const box = Object.assign(document.createElement('div'), { className: 'lightbox' });
  box.innerHTML = `<img src="${esc(src)}" alt="">`;
  box.onclick = () => box.remove();
  document.body.append(box);
}

// ============================================================
//  SCREENS
// ============================================================

// ---------- login / sign up ----------
function renderAuth(mode = 'login') {
  show(`
    <div class="hero">
      <div class="book">📔</div>
      <h1>교환일기</h1>
      <p class="muted">우리끼리 쓰는 비밀 일기장 🤫</p>
      ${api.demo ? '<span class="demo-badge">DEMO · server code: demo · try mina / demo123</span>' : ''}
    </div>
    <div class="card stack">
      <div class="segmented">
        <button type="button" data-mode="login" class="${mode === 'login' ? 'on' : ''}">로그인</button>
        <button type="button" data-mode="signup" class="${mode === 'signup' ? 'on' : ''}">처음이에요</button>
      </div>
      <form id="auth" class="stack" autocomplete="on">
        ${mode === 'signup' ? `
          <label class="field"><span>서버 코드 (friend group code)</span>
            <input class="input" name="code" required autocomplete="off" autocapitalize="off"></label>` : ''}
        <label class="field"><span>아이디 (ID: 3–20 letters, numbers, _)</span>
          <input class="input" name="username" required autocapitalize="off" autocorrect="off"
            autocomplete="username" pattern="[A-Za-z0-9_]{3,20}"></label>
        <label class="field"><span>비밀번호 (6+ characters)</span>
          <input class="input" name="password" type="password" required minlength="6"
            autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}"></label>
        ${mode === 'signup' ? `
          <label class="field"><span>닉네임 (what friends see)</span>
            <input class="input" name="displayName" required maxlength="20"></label>
          <div><span class="small muted">내 캐릭터</span>
            <div class="chips" id="avatars">${AVATARS.map((a, i) =>
              `<button type="button" class="chip ${i ? '' : 'on'}" data-v="${a}">${a}</button>`).join('')}</div></div>` : ''}
        <div class="error hidden" id="err"></div>
        <button class="btn block">${mode === 'signup' ? '가입하기 🎀' : '들어가기 🔑'}</button>
      </form>
    </div>`, { tabs: false });

  for (const b of $$('[data-mode]')) b.onclick = () => renderAuth(b.dataset.mode);
  pickOne($('#avatars'));

  $('#auth').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    f.username = f.username.trim().toLowerCase();
    const btn = $('button.btn', e.target);
    const err = $('#err');
    if (!USERNAME_RE.test(f.username)) return showErr(err, '아이디는 영어/숫자/_ 3–20자');
    btn.disabled = true;
    try {
      if (mode === 'signup') {
        await api.signUp({ ...f, code: f.code.trim(), displayName: f.displayName.trim(),
          avatar: $('#avatars .on').dataset.v });
        toast('환영해요! 🎉');
      } else {
        await api.signIn(f);
      }
      history.replaceState(null, '', '#/feed'); // always land on the feed
      await boot();
    } catch (ex) {
      showErr(err, ex.message);
      btn.disabled = false;
    }
  };
}

function showErr(el, msg) { el.textContent = msg; el.classList.remove('hidden'); }

// Make a row of .chip / .swatch buttons act like radio buttons.
function pickOne(container, onPick) {
  if (!container) return;
  container.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of container.children) x.classList.toggle('on', x === b);
    onPick?.(b.dataset.v);
  });
}

// ---------- logged in but never joined (e.g. wrong code last time) ----------
function renderJoin() {
  show(`
    <div class="hero"><div class="book">🔐</div><h1>거의 다 왔어요!</h1>
      <p class="muted">친구에게 받은 서버 코드를 입력해 주세요</p></div>
    <form id="join" class="card stack">
      <label class="field"><span>서버 코드</span><input class="input" name="code" required autocapitalize="off"></label>
      <label class="field"><span>닉네임</span><input class="input" name="displayName" required maxlength="20"></label>
      <div class="chips" id="avatars">${AVATARS.map((a, i) =>
        `<button type="button" class="chip ${i ? '' : 'on'}" data-v="${a}">${a}</button>`).join('')}</div>
      <div class="error hidden" id="err"></div>
      <button class="btn block">입장하기</button>
      <button type="button" class="btn ghost block" id="out">로그아웃</button>
    </form>`, { tabs: false });
  pickOne($('#avatars'));
  $('#out').onclick = async () => { await api.signOut(); boot(); };
  $('#join').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      await api.joinClub({ code: f.code.trim(), displayName: f.displayName.trim(), avatar: $('#avatars .on').dataset.v });
      await boot();
    } catch (ex) { showErr($('#err'), ex.message); }
  };
}

// ---------- entry card (used in feed + friend pages) ----------
function entryCard(e, i) {
  const a = e.author || memberById(e.author_id);
  return `
    <article class="card entry-card" data-id="${esc(e.id)}" style="--tape:${TAPES[i % TAPES.length]}">
      <div class="tape"></div>
      <div class="entry-head">
        ${avatar(a)}
        <div class="who"><div class="name">${esc(a?.display_name)}</div>
          <div class="date">${fmtDate(e.entry_date)}</div></div>
        <div class="mood">${esc(e.mood)}</div>
      </div>
      ${e.title ? `<div class="entry-title">${esc(e.title)}</div>` : ''}
      <div class="entry-body">${esc(e.body)}</div>
      ${photoGrid(e.photos?.slice(0, 4))}
      <div class="entry-foot">💬 ${e.comment_count || 0} · ${timeAgo(e.created_at)}</div>
    </article>`;
}

// A list of entries with a "더 보기" (load more) button.
async function entryList(container, { author } = {}, id) {
  let oldest = null, count = 0;
  async function more() {
    const rows = await api.listEntries({ before: oldest, author });
    if (id !== renderId) return;
    if (!rows.length && !count) {
      container.innerHTML = `<div class="empty"><div class="big">🍃</div>아직 일기가 없어요</div>`;
      return;
    }
    $('.more', container)?.remove();
    container.insertAdjacentHTML('beforeend', rows.map((e) => entryCard(e, count++)).join(''));
    if (rows.length === 20) {
      oldest = rows.at(-1).created_at;
      container.insertAdjacentHTML('beforeend', '<div class="center" style="margin-top:16px"><button class="btn ghost more">더 보기</button></div>');
      $('.more', container).onclick = more;
    }
    hydratePhotos(container);
  }
  container.onclick = (ev) => {
    const card = ev.target.closest('.entry-card');
    if (card) location.hash = `#/entry/${card.dataset.id}`;
  };
  await more();
}

// ---------- feed ----------
async function renderFeed(id) {
  setTab('feed');
  const hour = new Date().getHours();
  const hello = hour < 12 ? '좋은 아침' : hour < 18 ? '좋은 오후' : '좋은 밤';
  show(`
    <div class="topbar">
      <div><h1>교환일기 📔</h1><div class="sub">${hello}, ${esc(state.me.display_name)}! ${api.demo ? '<span class="demo-badge">DEMO</span>' : ''}</div></div>
      <button class="icon-btn" id="refresh" aria-label="새로고침">🔄</button>
    </div>
    <div id="today"></div>
    <div id="list" style="margin-top:18px">${loading}</div>`);
  $('#refresh').onclick = () => { state.dates = null; router(); };

  const dates = await getDates();
  if (id !== renderId) return;
  const mine = myDates(dates);
  const streak = currentStreak(mine);
  const wroteToday = mine.includes(todayISO());
  $('#today').innerHTML = wroteToday
    ? `<div class="card tinted row"><div style="font-size:34px">🔥</div>
        <div><b>오늘도 썼다!</b><div class="small muted">${streak}일 연속 기록 중</div></div></div>`
    : `<a href="#/write" style="text-decoration:none;color:inherit"><div class="card tinted row">
        <div style="font-size:34px">✏️</div><div style="flex:1"><b>오늘의 일기를 써 볼까요?</b>
        <div class="small muted">${streak ? `${streak}일 연속! 오늘 쓰면 ${streak + 1}일 🔥` : '오늘부터 연속 기록 시작!'}</div></div>
        <div style="font-size:22px">›</div></div></a>`;

  const list = $('#list');
  list.innerHTML = '';
  await entryList(list, {}, id);
}

// ---------- one entry + comments ----------
async function renderEntry(id, entryId) {
  setTab('feed');
  show(`<div class="topbar"><button class="icon-btn" id="back" aria-label="뒤로">←</button><div></div></div>${loading}`);
  $('#back').onclick = () => history.length > 1 ? history.back() : (location.hash = '#/feed');

  const e = await api.getEntry(entryId);
  if (id !== renderId) return;
  const a = e.author;
  const mine = e.author_id === state.me.id;

  $app.innerHTML = `
    <div class="topbar">
      <button class="icon-btn" id="back" aria-label="뒤로">←</button>
      ${mine ? '<button class="btn danger small" id="del">삭제</button>' : '<div></div>'}
    </div>
    <article class="card">
      <div class="entry-head">
        ${avatar(a)}
        <div class="who"><div class="name">${esc(a.display_name)}</div><div class="date">${fmtDate(e.entry_date)}</div></div>
        <div class="mood">${esc(e.mood)}</div>
      </div>
      ${e.title ? `<h2 style="margin:4px 0 8px">${esc(e.title)}</h2>` : ''}
      <div class="entry-body">${esc(e.body)}</div>
      ${photoGrid(e.photos, true)}
    </article>
    <section class="card">
      <h3>💬 댓글 <span class="muted" id="ccount">${e.comments.length}</span></h3>
      <div id="comments" style="margin-top:12px">${e.comments.map(commentHtml).join('') || '<p class="muted small" id="nocomments">첫 댓글을 남겨 주세요 💌</p>'}</div>
      <form class="comment-box" id="cform">
        <input class="input" name="body" placeholder="따뜻한 한마디…" maxlength="2000" required autocomplete="off">
        <button class="btn">보내기</button>
      </form>
    </section>`;

  $('#back').onclick = () => history.length > 1 ? history.back() : (location.hash = '#/feed');
  hydratePhotos();
  $app.onclick = (ev) => {
    if (ev.target.matches('img[data-zoom]') && ev.target.src) openLightbox(ev.target.src);
  };

  if (mine) $('#del').onclick = async () => {
    if (!confirm('이 일기를 지울까요? (This can’t be undone)')) return;
    await api.deleteEntry(e);
    state.dates = null;
    toast('삭제했어요');
    location.hash = '#/feed';
  };

  $('#comments').onclick = async (ev) => {
    const btn = ev.target.closest('[data-delc]');
    if (!btn || !confirm('댓글을 지울까요?')) return;
    await api.deleteComment(btn.dataset.delc);
    btn.closest('.comment').remove();
    $('#ccount').textContent = $$('.comment').length;
  };

  $('#cform').onsubmit = async (ev) => {
    ev.preventDefault();
    const input = ev.target.body;
    const body = input.value.trim();
    if (!body) return;
    input.disabled = true;
    try {
      const c = await api.addComment(e.id, body);
      $('#nocomments')?.remove();
      $('#comments').insertAdjacentHTML('beforeend', commentHtml(c));
      $('#ccount').textContent = $$('.comment').length;
      input.value = '';
    } catch (ex) { toast(ex.message); }
    input.disabled = false;
  };
}

function commentHtml(c) {
  const mine = c.author_id === state.me.id;
  return `<div class="comment">${avatar(c.author, 'sm')}
    <div class="bubble"><div class="row spread"><span class="name">${esc(c.author?.display_name)}</span>
      <span class="small muted">${timeAgo(c.created_at)} ${mine ? `<button data-delc="${esc(c.id)}" style="border:none;background:none;color:var(--muted);cursor:pointer">✕</button>` : ''}</span></div>
      <div class="text">${esc(c.body)}</div></div></div>`;
}

// ---------- write ----------
const DRAFT_KEY = 'exchange-diary-draft';

function renderWrite() {
  setTab('write');
  // A draft is saved as you type, so closing the app doesn't lose your diary.
  const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');
  const today = todayISO();
  let mood = draft.mood || MOODS[0];
  let files = []; // File objects chosen from the photo library

  show(`
    <div class="topbar"><h1>오늘의 일기 ✏️</h1></div>
    <form id="write" class="card stack">
      <label class="field"><span>날짜</span>
        <input class="input" type="date" name="entry_date" value="${esc(draft.entry_date || today)}" max="${today}" required></label>
      <div><span class="small muted">오늘 기분</span>
        <div class="chips" id="moods">${MOODS.map((m) =>
          `<button type="button" class="chip ${m === mood ? 'on' : ''}" data-v="${m}">${m}</button>`).join('')}</div></div>
      <input class="input" name="title" placeholder="제목 (선택)" maxlength="80" value="${esc(draft.title)}">
      <textarea class="input" name="body" placeholder="오늘은 어떤 하루였어?" maxlength="10000" required>${esc(draft.body)}</textarea>
      <div>
        <span class="small muted">사진 (최대 4장)</span>
        <div class="thumbs" id="thumbs"></div>
        <input type="file" id="file" accept="image/*" multiple hidden>
      </div>
      <div class="error hidden" id="err"></div>
      <button class="btn block" id="submit">일기장에 붙이기 📌</button>
    </form>`);

  const form = $('#write');
  const saveDraft = () => {
    const f = Object.fromEntries(new FormData(form));
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...f, mood }));
  };
  form.oninput = saveDraft;
  pickOne($('#moods'), (v) => { mood = v; saveDraft(); });

  function drawThumbs() {
    $('#thumbs').innerHTML = files.map((f, i) =>
      `<div class="thumb"><img src="${URL.createObjectURL(f)}" alt=""><button type="button" data-rm="${i}">✕</button></div>`).join('')
      + (files.length < 4 ? '<button type="button" class="add-photo" id="add">＋</button>' : '');
    $('#add')?.addEventListener('click', () => $('#file').click());
  }
  $('#thumbs').onclick = (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { files.splice(Number(rm.dataset.rm), 1); drawThumbs(); }
  };
  $('#file').onchange = (e) => {
    files = [...files, ...e.target.files].slice(0, 4);
    e.target.value = '';
    drawThumbs();
  };
  drawThumbs();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    if (!f.body.trim()) return;
    const btn = $('#submit');
    btn.disabled = true;
    btn.textContent = files.length ? '사진 올리는 중… 📷' : '저장 중…';
    try {
      const entry = await api.createEntry({
        title: f.title.trim(), body: f.body.trim(), mood, entry_date: f.entry_date, files,
      });
      localStorage.removeItem(DRAFT_KEY);
      state.dates = null;
      toast('일기를 붙였어요! 📌');
      location.hash = `#/entry/${entry.id}`;
    } catch (ex) {
      showErr($('#err'), ex.message);
      btn.disabled = false;
      btn.textContent = '다시 시도';
    }
  };
}

// ---------- stats ----------
function bars(buckets, cls = '') {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return `<div class="bars ${cls}">${buckets.map((b) => `
    <div class="bar"><span class="val">${b.count || ''}</span>
      <div class="fill ${b.count ? '' : 'zero'}" style="height:${(b.count / max) * 100}%"></div>
      <span class="lbl">${b.label}</span></div>`).join('')}</div>`;
}

function calendar(weeks, today) {
  const head = ['월', '화', '수', '목', '금', '토', '일'].map((d) => `<th>${d}</th>`).join('');
  const rows = weeks.map((w) => `<tr>${w.map((c) => !c ? '<td class="pad"></td>' :
    `<td class="${c.count >= 2 ? 'l2' : c.count ? 'l1' : ''} ${c.iso === today ? 'today' : ''}">${c.count ? '🌸' : c.day}</td>`).join('')}</tr>`).join('');
  return `<table class="cal"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

function personalStats(dates, who = '나') {
  const today = todayISO();
  const s = summarize(dates, today);
  const [, m] = today.split('-').map(Number);
  return `
    <div class="stat-tiles">
      <div class="tile fire"><div class="emoji">🔥</div><div class="num">${s.current}</div><div class="lbl">연속 일수</div></div>
      <div class="tile"><div class="emoji">🏆</div><div class="num">${s.longest}</div><div class="lbl">최고 기록</div></div>
      <div class="tile"><div class="emoji">📝</div><div class="num">${s.total}</div><div class="lbl">전체 일기</div></div>
    </div>
    <div class="card" style="margin-top:14px"><h3>${m}월의 ${who} 🗓️</h3>${calendar(s.calendar, today)}</div>
    <div class="card"><h3>주별 일기 수</h3><p class="small muted" style="margin:0">최근 8주 (월요일 시작)</p>${bars(s.weeks)}</div>
    <div class="card"><h3>월별 일기 수</h3><p class="small muted" style="margin:0">최근 6개월</p>${bars(s.months, 'months')}</div>`;
}

async function renderStats(id, mode = 'me') {
  setTab('stats');
  show(`
    <div class="topbar"><h1>기록 📊</h1></div>
    <div class="segmented" style="margin-bottom:16px">
      <button data-m="me" class="${mode === 'me' ? 'on' : ''}">나</button>
      <button data-m="us" class="${mode === 'us' ? 'on' : ''}">우리 모두</button>
    </div>
    <div id="body">${loading}</div>`);
  for (const b of $$('[data-m]')) b.onclick = () => renderStats(++renderId, b.dataset.m);

  const dates = await getDates(true);
  if (id !== renderId) return;

  if (mode === 'me') {
    $('#body').innerHTML = personalStats(myDates(dates));
    return;
  }

  // "Us": everyone's entries together + a friendly leaderboard.
  const all = dates.map((d) => d.entry_date);
  const s = summarize(all);
  const thisWeek = weekStart(todayISO());
  const board = state.members.map((m) => {
    const ds = dates.filter((d) => d.author_id === m.id).map((d) => d.entry_date);
    return { m, streak: currentStreak(ds), week: ds.filter((d) => weekStart(d) === thisWeek).length, total: ds.length };
  }).sort((a, b) => b.streak - a.streak || b.week - a.week);
  const maxWeek = Math.max(1, ...board.map((b) => b.week));
  const medals = ['🥇', '🥈', '🥉'];

  $('#body').innerHTML = `
    <div class="card"><h3>🔥 연속 기록 랭킹</h3><div style="margin-top:12px">
      ${board.map((b, i) => `
        <div class="leader"><div class="rank">${medals[i] || i + 1}</div>${avatar(b.m, 'sm')}
          <div class="info"><div class="row spread"><b>${esc(b.m.display_name)}</b>
            <span class="small">🔥 ${b.streak}일 · 이번 주 ${b.week}개</span></div>
            <div class="meter"><i style="width:${(b.week / maxWeek) * 100}%"></i></div></div></div>`).join('')}
    </div></div>
    <div class="card"><h3>우리의 주별 일기</h3><p class="small muted" style="margin:0">모두 합쳐서 · 전체 ${s.total}개</p>${bars(s.weeks)}</div>
    <div class="card"><h3>우리의 월별 일기</h3>${bars(s.months, 'months')}</div>`;
}

// ---------- friends ----------
async function renderFriends(id) {
  setTab('friends');
  show(`<div class="topbar"><h1>친구들 👯</h1></div><div id="body">${loading}</div>`);
  state.members = await api.listMembers();
  const dates = await getDates();
  if (id !== renderId) return;
  $('#body').innerHTML = state.members.map((m) => {
    const ds = dates.filter((d) => d.author_id === m.id).map((d) => d.entry_date).sort();
    const last = ds.at(-1);
    return `<a href="#/person/${esc(m.id)}" style="text-decoration:none;color:inherit"><div class="card row">
      ${avatar(m)}<div style="flex:1;min-width:0"><b>${esc(m.display_name)}</b>
      ${m.id === state.me.id ? '<span class="small muted">(나)</span>' : ''}
      <div class="small muted">@${esc(m.username)} · ${last ? `마지막 일기 ${fmtDate(last)}` : '아직 일기 없음'}</div></div>
      <div class="center"><div class="hand" style="font-size:22px">🔥${currentStreak(ds)}</div></div></div></a>`;
  }).join('');
}

async function renderPerson(id, memberId) {
  setTab('friends');
  const m = memberById(memberId);
  if (!m) { location.hash = '#/friends'; return; }
  show(`
    <div class="topbar"><button class="icon-btn" id="back">←</button><div></div></div>
    <div class="center" style="margin-bottom:16px"><div style="display:flex;justify-content:center">${avatar(m, 'lg')}</div>
      <h2 style="margin-top:8px">${esc(m.display_name)}</h2><div class="muted small">@${esc(m.username)}</div></div>
    <div id="stats">${loading}</div>
    <h3 style="margin:22px 4px 12px">${esc(m.display_name)}의 일기</h3>
    <div id="list"></div>`);
  $('#back').onclick = () => (location.hash = '#/friends');
  const dates = await getDates();
  if (id !== renderId) return;
  $('#stats').innerHTML = personalStats(dates.filter((d) => d.author_id === m.id).map((d) => d.entry_date), m.display_name);
  await entryList($('#list'), { author: m.id }, id);
}

// ---------- me / settings ----------
function renderMe() {
  setTab('me');
  const me = state.me;
  let pick = { avatar: me.avatar, color: me.color };
  show(`
    <div class="topbar"><h1>나 ${esc(me.avatar)}</h1></div>
    <form class="card stack" id="profile">
      <div class="center" id="preview">${avatar(me, 'lg')}</div>
      <label class="field"><span>닉네임</span><input class="input" name="display_name" value="${esc(me.display_name)}" maxlength="20" required></label>
      <div><span class="small muted">캐릭터</span><div class="chips" id="avatars">${AVATARS.map((a) =>
        `<button type="button" class="chip ${a === me.avatar ? 'on' : ''}" data-v="${a}">${a}</button>`).join('')}</div></div>
      <div><span class="small muted">카드 색</span><div class="chips" id="colors">${COLORS.map((c) =>
        `<button type="button" class="swatch ${c === me.color ? 'on' : ''}" data-v="${c}" style="background:${c}"></button>`).join('')}</div></div>
      <button class="btn block">저장하기</button>
    </form>
    <div class="card stack">
      <h3>📱 아이폰에 앱으로 설치하기</h3>
      <p class="small" style="margin:0">Safari에서 열고 → 공유 버튼 <b>⬆︎</b> → <b>홈 화면에 추가</b>. Then it opens full-screen like a real app!</p>
    </div>
    <div class="card stack">
      <div class="small muted">아이디 @${esc(me.username)} ${api.demo ? '· <span class="demo-badge">DEMO MODE</span>' : ''}</div>
      <button class="btn ghost block" id="logout">로그아웃</button>
      ${api.demo ? '<button class="btn danger block" id="reset">데모 데이터 초기화</button>' : ''}
    </div>`);

  const preview = () => { $('#preview').innerHTML = avatar({ ...me, ...pick }, 'lg'); };
  pickOne($('#avatars'), (v) => { pick.avatar = v; preview(); });
  pickOne($('#colors'), (v) => { pick.color = v; preview(); });

  $('#profile').onsubmit = async (e) => {
    e.preventDefault();
    const display_name = e.target.display_name.value.trim();
    state.me = await api.updateMe({ display_name, ...pick });
    state.members = await api.listMembers();
    toast('저장했어요 ✨');
    renderMe();
  };
  $('#logout').onclick = async () => { await api.signOut(); state.me = null; boot(); };
  $('#reset')?.addEventListener('click', async () => {
    if (!confirm('데모 데이터를 처음 상태로 되돌릴까요?')) return;
    await api.resetDemo(); state.me = null; boot();
  });
}

// ============================================================
//  ROUTER + STARTUP
// ============================================================

const routes = {
  feed: (id) => renderFeed(id),
  entry: (id, p) => renderEntry(id, p),
  write: () => renderWrite(),
  stats: (id) => renderStats(id),
  friends: (id) => renderFriends(id),
  person: (id, p) => renderPerson(id, p),
  me: () => renderMe(),
};

async function router() {
  if (!state.me) return;
  const [, name = 'feed', param] = location.hash.split('/'); // '#/entry/abc' → ['#','entry','abc']
  const screen = routes[name] || routes.feed;
  const id = ++renderId;
  try {
    await screen(id, param && decodeURIComponent(param));
  } catch (ex) {
    console.error(ex);
    if (id === renderId) show(`<div class="empty"><div class="big">🥲</div>${esc(ex.message)}
      <p><button class="btn ghost" onclick="location.reload()">다시 시도</button></p></div>`);
  }
}

async function boot() {
  try {
    const uid = await api.getSessionUserId();
    if (!uid) { state.me = null; return renderAuth(); }
    state.me = await api.getMe();
    if (!state.me) return renderJoin();
    state.members = await api.listMembers();
    state.dates = null;
    if (!location.hash || location.hash === '#') location.hash = '#/feed';
    else router();
  } catch (ex) {
    console.error(ex);
    show(`<div class="empty"><div class="big">🥲</div>${esc(ex.message)}
      <p><button class="btn ghost" onclick="location.reload()">다시 시도</button></p></div>`, { tabs: false });
  }
}

window.addEventListener('hashchange', router);
boot();

// Service worker = a small script the browser keeps around so the app
// shell loads instantly (even offline) after the first visit. See sw.js.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js');
}

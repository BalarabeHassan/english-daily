/* English Daily — app shell, router, day view, shadowing, assessment, certificate, PDF export */
'use strict';

/* ------------------------------------------------------------------ utils */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Arabic sentence with a short quoted English fragment: keep the fragment unbroken and LTR */
function mixText(s) {
  return String(s || '').split(/("[^"]{1,48}")/g).map((p) =>
    p.length > 1 && p.startsWith('"') && p.endsWith('"') ? '<span class="ltr" dir="ltr">' + esc(p) + '</span>' : esc(p)
  ).join('');
}
/* How to say it: IPA, Egyptian respelling, syllable split with the stressed one marked, optional tip */
function pronBlock(p) {
  if (!p || (!p.ipa && !p.syl)) return '';
  const parts = String(p.syl || '').split('\u00b7');
  const st = parseInt(p.stress, 10) || 0;
  const syl = parts.map((x, i) => (i + 1 === st ? '<b>' + esc(x) + '</b>' : esc(x))).join('<span class="psep">\u00b7</span>');
  return `<div class="pron">
      <div class="pron-lbl">How to say it</div>
      <div class="pron-line"><span class="pron-ipa" dir="ltr">${esc(p.ipa || '')}</span>${p.ar ? `<span class="pron-ar">${esc(p.ar)}</span>` : ''}</div>
      ${p.syl ? `<div class="pron-syl" dir="ltr">${syl}</div>` : ''}
      ${p.tip ? `<div class="pron-tip">${mixText(p.tip)}</div>` : ''}
    </div>`;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function shuffled(arr, rnd) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ------------------------------------------------------------------ store */
const SKEY = 'ed.state.v1';
const DEFAULT_STATE = { name: 'Hassan Abdelghany', days: {}, weeks: {}, shadow: {}, opened: {}, lastOpened: null, lastRoute: null };
let state = loadState();

function loadState() {
  try { return Object.assign({}, DEFAULT_STATE, JSON.parse(localStorage.getItem(SKEY) || '{}')); }
  catch (e) { return { ...DEFAULT_STATE }; }
}
function saveState() { try { localStorage.setItem(SKEY, JSON.stringify(state)); } catch (e) { /* quota */ } }

/* ------------------------------------------------------------------ data */
let INDEX = null;
const dayCache = new Map();

async function getIndex() {
  if (INDEX) return INDEX;
  const res = await fetch('./data/index.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('index ' + res.status);
  INDEX = await res.json();
  return INDEX;
}
async function getDay(file) {
  if (dayCache.has(file)) return dayCache.get(file);
  const res = await fetch('./' + file, { cache: 'no-cache' });
  if (!res.ok) throw new Error('day ' + res.status);
  const d = await res.json();
  dayCache.set(file, d);
  return d;
}
async function getWeek(year, month, wid) {
  const idx = await getIndex();
  const y = idx.years.find((v) => String(v.year) === String(year));
  const m = y && y.months.find((v) => String(v.month) === String(month));
  const w = m && m.weeks.find((v) => v.id === wid || 'w' + v.number === wid);
  if (!w) return null;
  const days = await Promise.all(w.days.map((d) => getDay(d.file)));
  return { year: y, month: m, week: w, days };
}
function allWeeks() {
  const out = [];
  (INDEX?.years || []).forEach((y) => y.months.forEach((m) => m.weeks.forEach((w) => out.push({ y, m, w }))));
  return out;
}
function monthOf(year, month) {
  const y = INDEX.years.find((v) => String(v.year) === String(year));
  return y && y.months.find((v) => String(v.month) === String(month));
}

/* item registry helpers */
function flattenItems(days) {
  const items = [];
  days.forEach((d) => {
    d.expressions.forEach((x) => items.push({ kind: 'expr', id: x.id, en: x.en, ar: x.ar, example: x.example, note: x.note, audio: x.audio, day: d }));
    d.vocab.forEach((v) => items.push({ kind: 'vocab', id: v.id, en: v.word, ar: v.ar, example: v.example, pos: v.pos, day: d }));
  });
  return items;
}
function findItem(days, id) {
  const it = flattenItems(days).find((i) => i.id === id) || null;
  if (it && !it.audio && it.kind === 'vocab' && it.day) {
    it.audio = { normal: './audio/' + it.day.id + '/' + it.day.id + '-vocab.mp3' };
  }
  return it;
}

/* ------------------------------------------------------------------ audio */
const player = new Audio();
player.preload = 'none';
let currentBtn = null;

function stopAudio() {
  try { player.pause(); } catch (e) {}
  if (currentBtn) currentBtn.classList.remove('playing');
  currentBtn = null;
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function speakFallback(text, rate) {
  if (!window.speechSynthesis) { toast('Audio not ready yet'); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate || 0.95;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

function playSrc(src, btn, fallbackText, rate) {
  if (currentBtn === btn) { stopAudio(); return; }
  stopAudio();
  if (!src) { speakFallback(fallbackText, rate); return; }
  player.src = src;
  player.playbackRate = 1;
  const p = player.play();
  if (p && p.catch) {
    p.catch(() => {
      player.onerror = null;
      speakFallback(fallbackText, rate);
    });
  }
  currentBtn = btn;
  btn.classList.add('playing');
  player.onended = () => { btn.classList.remove('playing'); if (currentBtn === btn) currentBtn = null; };
  player.onerror = () => { btn.classList.remove('playing'); if (currentBtn === btn) currentBtn = null; speakFallback(fallbackText, rate); };
}

/* ------------------------------------------------------------------ speech recognition + recording */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
let rec = null, chunks = [], recStream = null, recUrl = null;

function diffWords(target, heard) {
  const tw = norm(target).split(' ').filter(Boolean);
  const hw = norm(heard).split(' ').filter(Boolean);
  const m = tw.length, n = hw.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    dp[i][j] = tw[i - 1] === hw[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  }
  // backtrack
  const marks = new Array(m).fill('miss');
  const usedH = new Array(n).fill(false);
  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (tw[i - 1] === hw[j - 1]) { marks[i - 1] = 'ok'; usedH[j - 1] = true; i--; j--; }
    else if (dp[i - 1][j] >= dp[i][j - 1]) i--; else j--;
  }
  const extra = hw.filter((_, k) => !usedH[k]);
  const matched = marks.filter((x) => x === 'ok').length;
  return { tw, marks, extra, score: m ? Math.round((matched / m) * 100) : 0, matched };
}

/* ------------------------------------------------------------------ views: shell */
function setNav(activeYear, activeMonth) {
  const ySel = $('#nav-year'), mSel = $('#nav-month');
  if (!INDEX) return;
  ySel.innerHTML = INDEX.years.map((y) => `<option value="${y.year}"${String(y.year) === String(activeYear) ? ' selected' : ''}>${esc(y.label)}</option>`).join('');
  const y = INDEX.years.find((v) => String(v.year) === String(activeYear)) || INDEX.years[0];
  mSel.innerHTML = y.months.map((m) => `<option value="${m.month}"${String(m.month) === String(activeMonth) ? ' selected' : ''}>${esc(m.label)}</option>`).join('');
  ySel.onchange = () => { const yy = INDEX.years.find((v) => String(v.year) === ySel.value); location.hash = `#/${ySel.value}/${yy.months[0].month}`; };
  mSel.onchange = () => { location.hash = `#/${ySel.value}/${mSel.value}`; };
}

function dayStatus(dayId) { return state.days[dayId] ? 'done' : ''; }

function nextDayTarget() {
  const weeks = allWeeks();
  for (const { y, m, w } of weeks) {
    for (const d of w.days) if (!state.days[d.id]) return { y, m, w, d };
  }
  const first = weeks[0];
  return first ? { y: first.y, m: first.m, w: first.w, d: first.w.days[0] } : null;
}

function weekScore(w) { return state.weeks[w.id] || null; }

/* ------------------------------------------------------------------ dates + today */
function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
function allDayRefs() {
  const out = [];
  allWeeks().forEach(({ y, m, w }) => w.days.forEach((d) => out.push({ y, m, w, d })));
  return out;
}
function pickTodayDay() {
  const iso = todayISO();
  const all = allDayRefs();
  if (!all.length) return null;
  const exact = all.find((x) => x.d.date === iso);
  if (exact) return { ...exact, isToday: true };
  const past = all.filter((x) => x.d.date && x.d.date < iso).sort((a, b) => (a.d.date < b.d.date ? 1 : -1));
  if (past.length) return { ...past[0], isToday: false };
  return { ...all[0], isToday: false };
}
function unopenedAvailable() {
  const iso = todayISO();
  return allDayRefs().filter((x) => x.d.date && x.d.date <= iso && !state.opened[x.d.id]);
}
/* home-screen badge: a day he has not opened yet is waiting */
function updateBadge() {
  try {
    const n = unopenedAvailable().length;
    if (n > 0) {
      if (navigator.setAppBadge) Promise.resolve(navigator.setAppBadge(n)).catch(() => {});
    } else if (navigator.clearAppBadge) {
      Promise.resolve(navigator.clearAppBadge()).catch(() => {});
    }
  } catch (e) { /* badge unsupported: stay quiet */ }
}

/* ------------------------------------------------------------------ home */
async function viewHome() {
  const idx = await getIndex();
  const y = idx.years[0];
  const m = y.months[0];
  setNav(y.year, m.month);
  const weeks = allWeeks();
  const totalDays = weeks.reduce((n, x) => n + x.w.days.length, 0);
  const doneDays = weeks.reduce((n, x) => n + x.w.days.filter((d) => state.days[d.id]).length, 0);
  const learned = doneDays * 6;
  const scores = Object.values(state.weeks).map((s) => s.best || 0);
  const best = scores.length ? Math.max(...scores) : null;
  const next = nextDayTarget();
  const today = pickTodayDay();

  const weekCards = weeks.map(({ y: yy, m: mm, w }) => {
    const done = w.days.filter((d) => state.days[d.id]).length;
    const sc = weekScore(w);
    const pct = Math.round((done / w.days.length) * 100);
    return `<a class="day-card ${done === w.days.length ? 'done' : ''}" href="#/${yy.year}/${mm.month}/${w.id}">
      <span class="dnum">Week ${w.number}</span>
      <span class="dtitle">${esc(w.title)}</span>
      <span class="dmeta"><i class="dot ${done === w.days.length ? 'ok' : done ? 'now' : ''}"></i>${done}/${w.days.length} days${sc ? ' · ' + sc.best + '%' : ''}</span>
    </a>`;
  }).join('');

  const view = $('#view');
  view.innerHTML = `
    <section class="hero">
      <div class="eyebrow">${today ? (today.isToday ? 'Today · ' + esc(today.d.dateLabel) : 'Most recent day · ' + esc(today.d.dateLabel)) : 'No days yet'}</div>
      <h1>${today ? esc(today.d.title) : 'Nothing here yet'}</h1>
      <p class="lead">${today ? esc(today.w.theme) : ''}</p>
      ${today && !today.isToday ? `<div class="note-bar">مفيش يوم لتاريخ النهارده (${esc(fmtDate(todayISO()))}) — ده أقرب يوم متاح.</div>` : ''}
      <div class="hero-row">
        ${today ? `<a class="btn primary" href="#/${today.y.year}/${today.m.month}/${today.w.id}/${today.d.id}">Open ${esc(today.d.label)} · ${esc(today.d.dateLabel)} →</a>` : ''}
        <a class="btn" href="#/${y.year}/${m.month}">Month view</a>
        <a class="btn ghost" href="#/vocab">Export vocabulary</a>
      </div>
      <div class="progress"><i style="width:${totalDays ? Math.round((doneDays / totalDays) * 100) : 0}%"></i></div>
      <div class="stats">
        <div class="stat"><b>${doneDays}/${totalDays}</b><span>Days done</span></div>
        <div class="stat"><b>${learned}</b><span>Items learned</span></div>
        <div class="stat"><b>${best != null ? best + '%' : '—'}</b><span>Best assessment</span></div>
      </div>
    </section>
    <div class="sec-head"><h2>This month</h2><span class="sub">${esc(m.label)} ${esc(String(y.year))}</span></div>
    <div class="days">${weekCards}</div>
  `;
}

/* ------------------------------------------------------------------ month */
async function viewMonth(year, month) {
  await getIndex();
  setNav(year, month);
  const m = monthOf(year, month);
  if (!m) { $('#view').innerHTML = `<div class="card">Month not found.</div>`; return; }
  const y = INDEX.years.find((v) => String(v.year) === String(year));

  const sections = m.weeks.map((w) => {
    const done = w.days.filter((d) => state.days[d.id]).length;
    const sc = weekScore(w);
    const cards = w.days.map((d) => {
      const isDone = !!state.days[d.id];
      const dToday = !!d.date && d.date === todayISO();
      return `<a class="day-card ${isDone ? 'done' : ''} ${dToday ? 'today' : ''}" href="#/${year}/${month}/${w.id}/${d.id}">
        <span class="dnum">${esc(d.dateLabel || d.label)}</span>
        <span class="dtitle">${esc(d.title)}</span>
        <span class="dmeta"><i class="dot ${isDone ? 'ok' : dToday ? 'now' : ''}"></i>${dToday ? 'Today' : isDone ? 'Done' : '6 items'}</span>
      </a>`;
    }).join('');
    return `<section class="week" id="${esc(w.id)}">
      <div class="week-head">
        <span class="week-badge">Week ${w.number}</span>
        <div>
          <h3>${esc(w.title)}</h3>
          <div class="theme">${esc(w.theme)}</div>
          ${w.rangeLabel ? `<div class="wrange">${esc(w.rangeLabel)}</div>` : ''}
        </div>
        <div class="week-tools">
          <a class="btn sm ${done === w.days.length ? 'primary' : ''}" href="#/${year}/${month}/${w.id}/assessment">Assessment${sc ? ' · ' + sc.best + '%' : ''}</a>
          ${sc && sc.best >= (w.assessment?.passMark ?? 70) ? `<a class="btn sm ghost" href="#/${year}/${month}/${w.id}/certificate">Certificate</a>` : ''}
        </div>
      </div>
      <div class="days">${cards}</div>
      <div class="hint">${done}/${w.days.length} days complete${done === w.days.length ? ' · Week done ✓' : ''}</div>
    </section>`;
  }).join('');

  $('#view').innerHTML = `
    <div class="crumbs"><a href="#/">Home</a><span class="sep">/</span><span>${esc(y.label)}</span><span class="sep">/</span><span>${esc(m.label)}</span></div>
    <div class="sec-head"><h2>${esc(m.label)} ${esc(String(year))}</h2><span class="sub">${m.weeks.length} week${m.weeks.length > 1 ? 's' : ''}</span></div>
    ${sections}
  `;
}

/* ------------------------------------------------------------------ day */
async function viewDay(year, month, wid, did, opts = {}) {
  await getIndex();
  setNav(year, month);
  const W = await getWeek(year, month, wid);
  if (!W) { $('#view').innerHTML = `<div class="card">Week not found.</div>`; return; }
  const day = W.days.find((d) => d.id === did || 'd' + d.day === did) || W.days[0];
  const idx = W.days.findIndex((d) => d.id === day.id);
  const prev = W.days[idx - 1], nextD = W.days[idx + 1];
  const reviewItems = (day.review || []).map((id) => findItem(W.days, id)).filter(Boolean);

  const exprCards = day.expressions.map((x, i) => `
    <article class="card expr" data-id="${esc(x.id)}">
      <div class="expr-top">
        <div style="flex:1;min-width:220px">
          <div class="expr-en">${esc(x.en)}</div>
          <div class="expr-ar">${esc(x.ar)}</div>
        </div>
      </div>
      <div class="expr-ex">${esc(x.example)}</div>
      <div class="expr-note">${mixText(x.note)}</div>
      ${pronBlock(x.pron)}
      <div class="expr-actions">
        <button class="btn sm play" data-src="${esc(x.audio?.normal || '')}" data-text="${esc(x.en + '. ' + x.example)}" data-rate="0.95">▶ Normal</button>
        <button class="btn sm play" data-src="${esc(x.audio?.slow || '')}" data-text="${esc(x.en)}" data-rate="0.62">▶ Slow</button>
        <button class="btn sm ghost shadow-toggle" data-target="${esc(x.id)}">🎙 Shadow</button>
      </div>
      <div class="shadow" id="sh-${esc(x.id)}" hidden></div>
    </article>`).join('');

  const vocabAudio = './audio/' + day.id + '/' + day.id + '-vocab.mp3';
  const vocabCards = day.vocab.map((v) => `
    <div class="vocab">
      <div class="w"><span>${esc(v.word)}</span>
        <button class="btn sm play" data-src="${esc(vocabAudio)}" data-text="${esc(v.word + '. ' + v.example)}" data-rate="0.95" title="Play the day's word list">▶</button>
      </div>
      <div class="pos">${esc(v.pos || '')}</div>
      <div class="ar">${esc(v.ar)}</div>
      <div class="ex">${esc(v.example)}</div>
      ${pronBlock(v.pron)}
    </div>`).join('');

  const reviewHtml = reviewItems.map((it) => `
    <div class="review-item">
      <div>
        <div class="rv-en">${esc(it.en)}</div>
        <div class="rv-ar" data-hidden="1" style="filter:blur(5px)">${esc(it.ar)}</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button class="btn sm ghost reveal-btn">Show meaning</button>
        <button class="btn sm play" data-src="${esc(it.audio?.normal || '')}" data-text="${esc(it.en)}" data-rate="0.95">▶</button>
      </div>
    </div>`).join('');

  const isToday = !!day.date && day.date === todayISO();
  if (!state.opened[day.id]) {
    /* counts as opened once he has actually spent a moment on it */
    setTimeout(() => {
      state.opened[day.id] = new Date().toISOString();
      state.lastOpened = day.id;
      saveState();
      updateBadge();
    }, 4000);
  }
  const isDone = !!state.days[day.id];
  $('#view').innerHTML = `
    <div class="crumbs">
      <a href="#/">Home</a><span class="sep">/</span>
      <a href="#/${year}/${month}">${esc(W.month.label)}</a><span class="sep">/</span>
      <a href="#/${year}/${month}/${W.week.id}">Week ${W.week.number}</a><span class="sep">/</span>
      <span>${esc(day.label || 'Day ' + day.day)}</span>
    </div>
    <header class="day-head">
      <div class="eyebrow" style="color:var(--accent-2);font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:700">Week ${W.week.number} · ${esc(day.label || 'Day ' + day.day)}${isToday ? ' <span class="today-chip">Today</span>' : ''}</div>
      <h1>${esc(day.title)}</h1>
      <div class="focus">${esc(day.focus)}</div>
      <div class="day-date">${esc(day.dateLabel || '')}${day.date && day.dateLabel ? '' : ''}</div>
    </header>
    ${opts.note ? `<div class="note-bar">${esc(opts.note)}</div>` : ''}
    ${day.lineOfTheDay ? `<div class="line-day">${esc(day.lineOfTheDay)}</div>` : ''}

    <div class="sec-head"><h2>Today's expressions</h2><span class="sub">3 new · play, then shadow</span></div>
    ${exprCards}

    <div class="sec-head"><h2>New words</h2><span class="sub">${day.vocab.length} words</span></div>
    <div class="vocab-grid">${vocabCards}</div>

    ${reviewHtml ? `<div class="sec-head"><h2>Review</h2><span class="sub">from earlier this week</span></div>${reviewHtml}` : ''}

    <div class="sec-head"><h2>Finish</h2></div>
    <div class="card" style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between">
      <div>
        <strong>${isDone ? 'Day complete ✓' : 'Mark this day as done'}</strong>
        <div class="hint">${isDone ? 'You can revisit it any time.' : 'It counts toward your week and unlocks the assessment.'}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${prev ? `<a class="btn sm" href="#/${year}/${month}/${W.week.id}/${prev.id}">← ${esc(prev.label)}</a>` : ''}
        ${isDone ? '' : `<button class="btn primary" id="mark-done">Mark day done</button>`}
        ${nextD ? `<a class="btn sm ${isDone ? 'primary' : ''}" href="#/${year}/${month}/${W.week.id}/${nextD.id}">${esc(nextD.label)} →</a>`
                : `<a class="btn sm primary" href="#/${year}/${month}/${W.week.id}/assessment">Weekly assessment →</a>`}
      </div>
    </div>
  `;

  // wire audio
  $$('.play', $('#view')).forEach((btn) => {
    btn.addEventListener('click', () => playSrc(btn.dataset.src, btn, btn.dataset.text, parseFloat(btn.dataset.rate || '0.95')));
  });
  // reveal review meanings
  $$('.reveal-btn', $('#view')).forEach((b) => {
    b.addEventListener('click', () => {
      const ar = b.closest('.review-item').querySelector('.rv-ar');
      const hidden = ar.dataset.hidden === '1';
      ar.dataset.hidden = hidden ? '0' : '1';
      ar.style.filter = hidden ? 'none' : 'blur(5px)';
      b.textContent = hidden ? 'Hide meaning' : 'Show meaning';
    });
  });
  // shadow panels
  $$('.shadow-toggle', $('#view')).forEach((b) => {
    b.addEventListener('click', () => openShadow(b, day, W));
  });
  const md = $('#mark-done');
  if (md) md.addEventListener('click', () => {
    state.days[day.id] = { at: new Date().toISOString() };
    state.lastRoute = location.hash;
    saveState();
    toast('Day saved. ' + (nextD ? 'Next: ' + nextD.label : 'Week complete — try the assessment.'));
    render();
  });
}

/* ------------------------------------------------------------------ shadowing */
function isStandalone() {
  try {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  } catch (e) { return false; }
}
const SITE_URL = 'https://balarabehassan.github.io/english-daily/';

let audioCtx = null;
function actx() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  if (!audioCtx) audioCtx = new C();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function peaksFromBuffer(buffer, buckets) {
  const ch = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(ch.length / buckets));
  const out = [];
  for (let i = 0; i < buckets; i++) {
    let max = 0;
    for (let j = 0; j < step; j += 3) {
      const v = Math.abs(ch[i * step + j] || 0);
      if (v > max) max = v;
    }
    out.push(max);
  }
  const top = Math.max.apply(null, out.concat([0.0001]));
  return out.map((v) => v / top);
}

function bucketLevels(arr, n) {
  if (!arr || !arr.length) return null;
  const step = Math.max(1, arr.length / n);
  const out = [];
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = 0; j < step; j++) {
      const v = arr[Math.floor(i * step) + j] || 0;
      if (v > m) m = v;
    }
    out.push(m);
  }
  const top = Math.max.apply(null, out.concat([0.0001]));
  return out.map((v) => v / top);
}

const waveCache = new Map();
async function peaksFor(src, buckets) {
  if (!src) return null;
  const key = src + '|' + buckets;
  if (waveCache.has(key)) return waveCache.get(key);
  try {
    const ctx = actx();
    if (!ctx) return null;
    const buf = await (await fetch(src)).arrayBuffer();
    const audio = await ctx.decodeAudioData(buf.slice(0));
    const peaks = peaksFromBuffer(audio, buckets);
    waveCache.set(key, peaks);
    return peaks;
  } catch (e) { return null; }
}

function drawWave(canvas, peaks, color) {
  if (!canvas) return;
  const w = canvas.clientWidth || 150;
  const h = canvas.clientHeight || 46;
  if (!w) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const n = peaks ? peaks.length : 48;
  const bw = w / n;
  if (!peaks) {
    /* nothing recorded yet: a quiet dotted baseline, not a fake flat waveform */
    g.fillStyle = 'rgba(143,162,189,.28)';
    for (let i = 0; i < n; i += 2) g.fillRect(i * bw + bw * 0.3, h / 2 - 1, Math.max(1.5, bw * 0.4), 2);
    return;
  }
  for (let i = 0; i < n; i++) {
    const v = peaks[i];
    const bh = Math.max(2, v * (h - 8));
    g.fillStyle = color;
    g.fillRect(i * bw + bw * 0.22, (h - bh) / 2, Math.max(1.5, bw * 0.56), bh);
  }
}

function slugName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 44) || 'sentence';
}

function openShadow(btn, day, W) {
  const id = btn.dataset.target;
  const x = day.expressions.find((e) => e.id === id);
  const panel = document.getElementById('sh-' + id);
  if (!panel) return;
  if (!panel.hidden) { panel.hidden = true; stopShadow(panel); return; }
  $$('.shadow').forEach((p) => { if (p !== panel && !p.hidden) { p.hidden = true; stopShadow(p); } });
  panel.hidden = false;

  const standalone = isStandalone();
  const canRecognise = !!SR && !standalone;
  panel.innerHTML = `
    <h4>Shadow it</h4>
    <div class="shadow-target">${esc(x.en)}</div>
    <div class="shadow-cols">
      <div class="wave-box" data-role="orig"><div class="wave-label">Original</div><canvas class="wave"></canvas></div>
      <div class="wave-box" data-role="mine"><div class="wave-label">Your take</div><canvas class="wave"></canvas></div>
    </div>
    <div class="rec-row">
      <button class="btn sm" data-act="record"><span class="rec-dot"></span> Record</button>
      <button class="btn sm ghost" data-act="mine" disabled>▶ My take</button>
      <button class="btn sm ghost" data-act="compare" disabled>▶ Compare</button>
      <button class="btn sm ghost" data-act="orig">▶ Original</button>
      <button class="btn sm ghost" data-act="slow">▶ Slow</button>
    </div>
    <div class="heard" data-role="heard">${canRecognise
      ? 'Press record and say it — I will write down what I hear.'
      : (standalone
        ? 'The installed app cannot listen to speech here. Record yourself and use the buttons below.'
        : 'Recording works; reading your words back needs Chrome with a connection.')}</div>
    ${standalone ? `<div class="notice">التطبيق المثبّت مش بيسمع الكلام عشان يكتبه. سجّل صوتك وابعتلي الملف، أو <a href="${SITE_URL}" target="_blank" rel="noopener">افتح الموقع في كروم</a> لو عايز التعرّف على الكلام يشتغل.</div>` : ''}
    <div class="shadow-actions">
      <button class="btn sm" data-act="save" disabled>⤓ Save my recording</button>
      <button class="btn sm ghost" data-act="copy">⧉ Copy the sentence</button>
    </div>
    <div class="shadow-hint">ابعتلي التسجيل على تيليجرام وأنا أصححه كلمة بكلمة.</div>
  `;

  const q = (sel) => panel.querySelector(sel);
  const heardEl = q('[data-role="heard"]');
  const origCanvas = q('[data-role="orig"] canvas');
  const mineCanvas = q('[data-role="mine"] canvas');
  const origBox = q('[data-role="orig"]');
  const mineBox = q('[data-role="mine"]');
  const recBtn = q('[data-act="record"]');
  const mineBtn = q('[data-act="mine"]');
  const compareBtn = q('[data-act="compare"]');
  const saveBtn = q('[data-act="save"]');

  const S = { blob: null, url: null, peaks: null, recogActive: false, recogFatal: false, recogError: null, finalText: '', interim: '', analyser: null, raf: 0, hist: [], env: [], level: 0 };

  const setHeard = (html) => { heardEl.innerHTML = html; };
  const markActive = (which) => {
    origBox.classList.toggle('active', which === 'orig');
    mineBox.classList.toggle('active', which === 'mine');
  };

  /* original waveform */
  peaksFor(x.audio && x.audio.normal, 56).then((p) => drawWave(origCanvas, p, 'rgba(0,229,255,.75)'));
  drawWave(mineCanvas, null, '#4da3ff');

  function playOriginal() {
    stopAudio();
    markActive('orig');
    if (!x.audio || !x.audio.normal) {
      speakFallback(x.en + '. ' + x.example, 0.95);
      return Promise.resolve();
    }
    player.src = x.audio.normal;
    return player.play().catch(() => { speakFallback(x.en + '. ' + x.example, 0.95); });
  }

  q('[data-act="orig"]').onclick = () => { playOriginal(); setTimeout(() => markActive(null), 6000); };
  q('[data-act="slow"]').onclick = () => {
    stopAudio();
    markActive('orig');
    if (x.audio && x.audio.slow) { player.src = x.audio.slow; player.play().catch(() => speakFallback(x.en, 0.62)); }
    else speakFallback(x.en, 0.62);
  };

  function startRecognition() {
    if (!SR) return;
    let r;
    try {
      r = new SR();
      window.__sr = r;
      r.lang = 'en-US';
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 1;
      r.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          if (res.isFinal) S.finalText += res[0].transcript + ' ';
          else interim += res[0].transcript;
        }
        S.interim = interim.trim();
        renderHeardLive();
      };
      r.onerror = (e) => {
        S.recogError = e.error;
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') S.recogFatal = true;
      };
      r.onend = () => {
        if (S.recogActive && !S.recogFatal) { try { r.start(); } catch (e) { S.recogFatal = true; } }
      };
      S.recogActive = true;
      r.start();
    } catch (e) { S.recogFatal = true; S.recogError = 'start-failed'; }
  }

  function renderHeardLive() {
    const said = (S.finalText + ' ' + S.interim).trim();
    setHeard(said ? '… ' + esc(said) : '<span class="muted">Listening…</span>');
  }

  function renderDiff(said) {
    const d = diffWords(x.en, said);
    const cls = d.score >= 85 ? 'good' : d.score >= 60 ? 'mid' : 'bad';
    const marked = d.tw.map((w, i) => `<span class="${d.marks[i] === 'ok' ? 'ok' : 'miss'}">${esc(w)}</span>`).join(' ');
    const extra = d.extra.length ? `<div class="extra" style="margin-top:6px">+ ${esc(d.extra.join(' '))}</div>` : '';
    setHeard(`<div style="margin-bottom:8px">${marked}</div>${extra}
      <div class="score-chip ${cls}">${d.score}% match · ${d.matched}/${d.tw.length} words</div>
      <div class="hint" style="direction:ltr;text-align:left">I heard: “${esc(said || '—')}”</div>`);
    state.shadow[x.id] = Math.max(state.shadow[x.id] || 0, d.score);
    saveState();
  }

  function explainNoWords() {
    const err = S.recogError;
    if (err === 'not-allowed' || err === 'service-not-allowed') {
      setHeard('The browser will not run speech recognition here — this is common in the installed app. Your recording is below; listen to it against the original, then send it to me.');
    } else if (err === 'audio-capture') {
      setHeard('The microphone could not be read. Check the mic permission and try again.');
    } else if (err === 'network') {
      setHeard('Speech recognition needs a connection and it is not there right now. Your recording still works.');
    } else if (err) {
      setHeard('Speech recognition stopped (' + esc(err) + '). Your recording is below.');
    } else {
      setHeard('I did not catch any words. Try again closer to the mic, or just keep the recording and send it to me.');
    }
  }

  function finishRecording() {
    S.recogActive = false;
    try { if (window.__sr) window.__sr.stop(); } catch (e) {}
    try { if (rec && rec.state === 'recording') rec.stop(); } catch (e) {}
  }

  recBtn.onclick = async () => {
    if (rec && rec.state === 'recording') { finishRecording(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      setHeard('This browser cannot record audio. Use “Copy the sentence” and send me a voice note on Telegram.');
      return;
    }
    setHeard('<span class="muted">Waiting for the microphone…</span>');
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      const name = (err && err.name) || 'unknown';
      setHeard(name === 'NotAllowedError'
        ? 'The microphone is blocked. Allow it for this site (browser menu → Site settings → Microphone), then press record again.'
        : name === 'NotFoundError'
          ? 'No microphone was found on this device.'
          : 'The microphone could not be opened (' + esc(name) + ').');
      return;
    }

    S.finalText = '';
    S.interim = '';
    S.recogError = null;
    S.recogFatal = false;
    S.hist = [];
    S.env = [];
    chunks = [];
    try {
      rec = new MediaRecorder(recStream);
    } catch (e) {
      setHeard('This browser cannot start a recording (' + esc(e.message) + ').');
      return;
    }
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.onstop = async () => {
      /* stop the live meter first, otherwise it keeps painting over the take */
      S.analyser = null;
      if (S.raf) cancelAnimationFrame(S.raf);
      S.raf = 0;
      const blob = new Blob(chunks, { type: (chunks[0] && chunks[0].type) || 'audio/webm' });
      S.blob = blob;
      if (S.url) URL.revokeObjectURL(S.url);
      S.url = URL.createObjectURL(blob);
      mineBtn.disabled = false;
      compareBtn.disabled = false;
      saveBtn.disabled = false;
      if (recStream) recStream.getTracks().forEach((t) => t.stop());
      recStream = null;
      recBtn.innerHTML = '<span class="rec-dot"></span> Record again';
      markActive(null);
      let drawn = false;
      try {
        const ctx = actx();
        const buf = await blob.arrayBuffer();
        const audio = await ctx.decodeAudioData(buf.slice(0));
        S.peaks = peaksFromBuffer(audio, 56);
        drawn = S.peaks.some((v) => v > 0.02);
        if (drawn) drawWave(mineCanvas, S.peaks, '#4da3ff');
      } catch (e) { /* some builds cannot decode their own recording */ }
      if (!drawn) {
        /* fall back to the level envelope captured while he was speaking */
        const fromEnv = bucketLevels(S.env, 56);
        if (fromEnv) drawWave(mineCanvas, fromEnv, '#4da3ff');
      }
      const said = S.finalText.trim();
      if (said) renderDiff(said);
      else if (SR && !standalone) explainNoWords();
      else if (standalone) setHeard('Saved in this panel. Listen to it next to the original, then send it to me on Telegram and I will correct it word by word.');
      else setHeard('Recording ready. Listen to it next to the original, or send it to me on Telegram.');
    };

    rec.start();
    recBtn.innerHTML = '<span class="rec-dot live"></span> Stop';
    setHeard('<span class="muted">Recording…</span>');

    /* live level meter */
    try {
      const ctx = actx();
      const srcNode = ctx.createMediaStreamSource(recStream);
      S.analyser = ctx.createAnalyser();
      S.analyser.fftSize = 1024;
      srcNode.connect(S.analyser);
      const data = new Uint8Array(S.analyser.fftSize);
      const tick = () => {
        if (!S.analyser) return;
        S.analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
        S.level = Math.min(1, Math.sqrt(sum / data.length) * 4.5);
        S.hist = S.hist.concat([S.level]).slice(-48);
        if (S.env.length < 900) S.env.push(S.level);
        drawWave(mineCanvas, S.hist, '#4da3ff');
        S.raf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) { /* meter is a nicety */ }

    if (canRecognise) startRecognition();
  };

  mineBtn.onclick = () => {
    if (!S.url) return;
    stopAudio();
    markActive('mine');
    const a = new Audio(S.url);
    a.onended = () => markActive(null);
    a.play().catch(() => markActive(null));
  };

  compareBtn.onclick = async () => {
    if (!S.url) return;
    await playOriginal();
    await new Promise((res) => {
      const done = () => { player.removeEventListener('ended', done); player.removeEventListener('error', done); res(); };
      player.addEventListener('ended', done);
      player.addEventListener('error', done);
      setTimeout(res, 16000);
    });
    markActive('mine');
    const a = new Audio(S.url);
    a.onended = () => markActive(null);
    a.play().catch(() => markActive(null));
  };

  saveBtn.onclick = () => {
    if (!S.blob) return;
    const ext = (S.blob.type || '').indexOf('mp4') >= 0 ? 'm4a' : 'webm';
    const name = 'english-daily-day' + day.day + '-' + slugName(x.en) + '.' + ext;
    const a = document.createElement('a');
    a.href = S.url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1500);
    toast('Saved ' + name + ' — send it to me on Telegram.');
  };

  q('[data-act="copy"]').onclick = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(x.en);
      else {
        const ta = document.createElement('textarea');
        ta.value = x.en;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast('Copied: ' + x.en);
    } catch (e) {
      toast('Could not copy. The sentence is: ' + x.en);
    }
  };

  panel._shadow = S;
}

function stopShadow(panel) {
  const S = panel && panel._shadow;
  if (S) {
    S.recogActive = false;
    S.analyser = null;
    if (S.raf) cancelAnimationFrame(S.raf);
  }
  try { if (window.__sr) window.__sr.abort(); } catch (e) {}
  try { if (rec && rec.state === 'recording') rec.stop(); } catch (e) {}
}

/* ------------------------------------------------------------------ assessment */
function buildQuestions(days, seedStr) {
  const rnd = mulberry32(hashStr(seedStr));
  const items = flattenItems(days);
  const exprs = items.filter((i) => i.kind === 'expr');
  const vocab = items.filter((i) => i.kind === 'vocab');
  const arPool = items.map((i) => i.ar);
  const enPool = items.map((i) => i.en);
  const qs = [];
  const pick = (arr, n) => shuffled(arr, rnd).slice(0, n);

  const mkOptions = (correct, pool, lang) => {
    const opts = [correct];
    const cand = shuffled(pool.filter((p) => p && p !== correct), rnd);
    for (const c of cand) { if (opts.length >= 4) break; if (!opts.includes(c)) opts.push(c); }
    return shuffled(opts, rnd).map((t) => ({ text: t, correct: t === correct, lang }));
  };

  // 3 × meaning (English → Arabic)
  pick(exprs, 3).forEach((x) => qs.push({
    type: 'meaning', prompt: `What does “${x.en}” mean?`, audio: null,
    options: mkOptions(x.ar, arPool, 'ar'), answer: x.ar, ref: x.en,
  }));
  // 3 × reverse (Arabic → English)
  pick(items, 3).forEach((x) => qs.push({
    type: 'reverse', prompt: `Which one means «${x.ar}»?`, audio: null,
    options: mkOptions(x.en, enPool, 'en'), answer: x.en, ref: x.en,
  }));
  // 2 × gap fill from examples
  pick(exprs, 2).forEach((x) => {
    const blank = x.example.replace(new RegExp(x.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '_____');
    const text = blank !== x.example ? blank : `${x.en} → _____`;
    qs.push({
      type: 'gap', prompt: text, audio: null,
      options: mkOptions(x.en, enPool, 'en'), answer: x.en, ref: x.en,
    });
  });
  // 2 × listening
  pick(exprs, 2).forEach((x) => qs.push({
    type: 'listen', prompt: 'Listen and choose what you hear.', audio: x.audio?.normal || null,
    audioSlow: x.audio?.slow || null, audioText: x.en + '. ' + x.example,
    options: mkOptions(x.en, enPool, 'en'), answer: x.en, ref: x.en,
  }));

  return shuffled(qs, rnd).slice(0, 10);
}

async function viewAssessment(year, month, wid) {
  await getIndex();
  setNav(year, month);
  const W = await getWeek(year, month, wid);
  if (!W) { $('#view').innerHTML = `<div class="card">Week not found.</div>`; return; }
  const w = W.week;
  const questions = buildQuestions(W.days, w.id + '|v1');
  let i = 0;
  const answers = [];

  function shell(inner) {
    $('#view').innerHTML = `<div class="q-wrap">
      <div class="crumbs"><a href="#/${year}/${month}">${esc(W.month.label)}</a><span class="sep">/</span><a href="#/${year}/${month}/${w.id}">Week ${w.number}</a><span class="sep">/</span><span>Assessment</span></div>
      ${inner}</div>`;
  }

  function intro() {
    const sc = weekScore(w);
    shell(`<div class="q-card" style="text-align:center">
      <div class="eyebrow" style="color:var(--accent-2);letter-spacing:.14em;text-transform:uppercase;font-size:11.5px;font-weight:700">Week ${w.number} assessment</div>
      <h2 style="margin:10px 0 8px;font-size:26px">${esc(w.title)}</h2>
      <p style="color:var(--muted);max-width:52ch;margin:0 auto">10 questions, only from this week's 21 expressions and 21 words. Listening, meaning and gap fill. ${w.assessment?.passMark || 70}% or more and you get the certificate.</p>
      ${sc ? `<div class="score-chip ${sc.best >= (w.assessment?.passMark || 70) ? 'good' : 'mid'}" style="margin-top:16px">Best so far: ${sc.best}%</div>` : ''}
      <div style="margin-top:20px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button class="btn primary" id="start-q">Start</button>
        ${sc && sc.best >= (w.assessment?.passMark || 70) ? `<a class="btn" href="#/${year}/${month}/${w.id}/certificate">View certificate</a>` : ''}
      </div>
    </div>`);
    $('#start-q').onclick = () => { i = 0; answers.length = 0; renderQ(); };
  }

  function renderQ() {
    const q = questions[i];
    const pct = Math.round((i / questions.length) * 100);
    shell(`<div class="q-top"><span>Question ${i + 1} of ${questions.length}</span><span>${pct}%</span></div>
      <div class="progress" style="margin-bottom:16px"><i style="width:${pct}%"></i></div>
      <div class="q-card">
        <div class="q-text">${esc(q.prompt)}</div>
        ${q.type === 'listen' ? `<div class="q-audio"><button class="btn" id="q-play">▶ Play</button> <button class="btn ghost sm" id="q-play-slow">Slow</button></div>` : ''}
        <div class="opts" id="opts">
          ${q.options.map((o, k) => `<button class="opt ${o.lang === 'ar' ? 'ar' : ''}" data-k="${k}">
            <span class="k">${'ABCD'[k]}</span><span>${esc(o.text)}</span></button>`).join('')}
        </div>
        <div class="q-nav">
          <span class="hint">${i === questions.length - 1 ? 'Last one.' : ''}</span>
          <button class="btn primary" id="q-next" disabled>${i === questions.length - 1 ? 'See result' : 'Next →'}</button>
        </div>
      </div>`);
    if (q.type === 'listen') {
      const playBtn = $('#q-play');
      playBtn.onclick = () => playSrc(q.audio, playBtn, q.audioText, 0.95);
      $('#q-play-slow').onclick = () => playSrc(q.audioSlow, $('#q-play-slow'), q.audioText, 0.6);
    }
    let picked = null;
    $$('#opts .opt').forEach((b) => b.addEventListener('click', () => {
      if (picked != null) return;
      picked = +b.dataset.k;
      $$('#opts .opt').forEach((x, k) => {
        x.disabled = true;
        if (q.options[k].correct) x.classList.add('right');
        else if (k === picked) x.classList.add('wrong');
      });
      answers.push({ q, picked, ok: q.options[picked].correct });
      $('#q-next').disabled = false;
    }));
    $('#q-next').onclick = () => {
      if (i < questions.length - 1) { i++; renderQ(); } else finish();
    };
  }

  function finish() {
    stopAudio();
    const correct = answers.filter((a) => a.ok).length;
    const score = Math.round((correct / questions.length) * 100);
    const pass = w.assessment?.passMark || 70;
    const prev = state.weeks[w.id] || { best: 0, attempts: 0 };
    state.weeks[w.id] = {
      best: Math.max(prev.best || 0, score), last: score, attempts: (prev.attempts || 0) + 1,
      at: new Date().toISOString(), correct, total: questions.length,
    };
    saveState();
    const R = 66, C = 2 * Math.PI * R;
    const good = score >= pass;
    shell(`<div class="q-card result">
      <div class="ring">
        <svg width="150" height="150" viewBox="0 0 150 150">
          <circle cx="75" cy="75" r="${R}" fill="none" stroke="#1d2a40" stroke-width="12"/>
          <circle cx="75" cy="75" r="${R}" fill="none" stroke="${good ? '#10b981' : '#f59e0b'}" stroke-width="12"
            stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C - (C * score) / 100}"/>
        </svg>
        <b>${score}%</b>
      </div>
      <h2>${good ? 'Week ' + w.number + ' done ✓' : 'Close — try again'}</h2>
      <p>${correct} of ${questions.length} correct${good ? ' · certificate unlocked' : ' · ' + pass + '% needed for the certificate'}</p>
      <div style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        ${good ? `<a class="btn primary" href="#/${year}/${month}/${w.id}/certificate">Get the certificate</a>` : ''}
        <button class="btn" id="again">Try again</button>
        <a class="btn ghost" href="#/${year}/${month}">Back to ${esc(W.month.label)}</a>
      </div>
      <div class="review-list">
        ${answers.map((a) => `<div class="rv-row">
          <strong>${esc(a.q.ref)}</strong><span class="tag ${a.ok ? 'ok' : 'no'}">${a.ok ? 'correct' : 'review'}</span>
          ${a.ok ? '' : `<div class="hint" style="margin-top:6px">Answer: ${esc(a.q.answer)}</div>`}
        </div>`).join('')}
      </div>
    </div>`);
    $('#again').onclick = () => { i = 0; answers.length = 0; renderQ(); };
  }

  intro();
}

/* ------------------------------------------------------------------ certificate */
async function viewCertificate(year, month, wid) {
  await getIndex();
  setNav(year, month);
  const W = await getWeek(year, month, wid);
  if (!W) return;
  const w = W.week;
  const sc = weekScore(w);
  const pass = w.assessment?.passMark || 70;
  if (!sc || sc.best < pass) {
    $('#view').innerHTML = `<div class="card">Take the Week ${w.number} assessment first — the certificate unlocks at ${pass}%.</div>`;
    return;
  }
  const date = new Date(sc.at || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  $('#view').innerHTML = `
    <div class="crumbs"><a href="#/${year}/${month}">${esc(W.month.label)}</a><span class="sep">/</span><a href="#/${year}/${month}/${w.id}">Week ${w.number}</a><span class="sep">/</span><span>Certificate</span></div>
    <div class="cert-wrap">
      <div class="cert" id="cert">
        <div class="c-top">
          <div class="c-brand"><span class="mono">${monoSvg(40)}</span><b>English Daily</b></div>
          <div class="c-week">Week ${w.number}${w.rangeLabel ? ' · ' + esc(w.rangeLabel) : ' · ' + esc(W.month.label) + ' ' + esc(String(year))}</div>
        </div>
        <div class="c-mid">
          <div class="c-kicker">Certificate of completion</div>
          <h2>Weekly English Assessment</h2>
          <div class="c-name">${esc(state.name || 'Hassan Abdelghany')}</div>
          <p class="c-body">completed Week ${w.number}, “${esc(w.title)}”, covering ${W.days.reduce((n, d) => n + d.expressions.length, 0)} expressions and ${W.days.reduce((n, d) => n + d.vocab.length, 0)} new words, and passed the weekly assessment.</p>
        </div>
        <div class="c-score">
          <div><b>${sc.best}%</b><span>Score</span></div>
          <div><b>${sc.correct || '—'}/${sc.total || 10}</b><span>Correct</span></div>
          <div><b>Week ${w.number}</b><span>Done</span></div>
        </div>
        <div class="c-foot">
          <div>
            <div>${esc(date)}</div>
            <div style="margin-top:2px">English Daily · balarabehassan.github.io/english-daily</div>
          </div>
          <div class="seal">WEEK<br>${w.number}<br>DONE</div>
        </div>
      </div>
      <div class="cert-actions" style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
        <button class="btn primary" id="print-cert">Print / save as PDF</button>
        <a class="btn ghost" href="#/${year}/${month}/${w.id}">Back to week</a>
      </div>
      <div class="hint" style="text-align:center;max-width:56ch">Print it and stick it on the wall — the layout is set for A4 landscape with no browser headers.</div>
    </div>`;
  $('#print-cert').onclick = () => window.print();
}

function monoSvg(size) {
  return `<svg viewBox="0 0 512 512" width="${size}" height="${size}" aria-hidden="true">
    <rect width="512" height="512" rx="112" fill="#0f1726" stroke="#2a3a56"/>
    <path d="M150 150 h150 v44 h-102 v52 h92 v44 h-92 v52 h102 v44 H150 Z" fill="#eaf2ff"/>
    <path d="M330 150 h34 a86 86 0 0 1 0 172 h-34 Z" fill="none" stroke="#4da3ff" stroke-width="44"/>
  </svg>`;
}

/* ------------------------------------------------------------------ vocabulary / PDF export */
function periodItems(weeksSel) {
  // weeksSel: array of {y,m,w}
  const out = [];
  weeksSel.forEach(({ w }) => w.days.forEach((d) => out.push({ week: w, dayRef: d })));
  return out;
}

async function collectForWeeks(weeksSel) {
  const blocks = [];
  for (const { y, m, w } of weeksSel) {
    for (const dref of w.days) {
      const d = await getDay(dref.file);
      blocks.push({ week: w, month: m, year: y, day: d });
    }
  }
  return blocks;
}

async function viewVocab() {
  await getIndex();
  const weeks = allWeeks();
  const months = [];
  INDEX.years.forEach((y) => y.months.forEach((m) => months.push({ y, m })));
  const wOpts = weeks.map(({ w }) => `<option value="${esc(w.id)}">Week ${w.number} — ${esc(w.title)}</option>`).join('');
  const mOpts = months.map(({ y, m }) => `<option value="${y.year}-${m.month}">${esc(m.label)} ${esc(String(y.year))}</option>`).join('');

  $('#view').innerHTML = `
    <div class="crumbs"><a href="#/">Home</a><span class="sep">/</span><span>Vocabulary PDF</span></div>
    <div class="sec-head"><h2>Export your vocabulary</h2><span class="sub">pick a week, a month, or a range of months</span></div>
    <div class="card">
      <div class="builder">
        <div class="field"><label>Range type</label>
          <select id="mode"><option value="week">One week</option><option value="month">One month</option><option value="range">Range of months</option></select>
        </div>
        <div class="field" id="f-week"><label>Week</label><select id="sel-week">${wOpts}</select></div>
        <div class="field" id="f-month" hidden><label>Month</label><select id="sel-month">${mOpts}</select></div>
        <div class="field" id="f-from" hidden><label>From month</label><select id="sel-from">${mOpts}</select></div>
        <div class="field" id="f-to" hidden><label>To month</label><select id="sel-to">${mOpts}</select></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">
        <button class="btn primary" id="build-pdf">Download PDF</button>
        <span class="hint" id="pdf-status"></span>
      </div>
    </div>
    <div class="preview" id="preview"><h4>Preview</h4><div class="plist">…</div></div>
  `;

  const mode = $('#mode');
  const sync = () => {
    const v = mode.value;
    $('#f-week').hidden = v !== 'week';
    $('#f-month').hidden = v !== 'month';
    $('#f-from').hidden = v !== 'range';
    $('#f-to').hidden = v !== 'range';
    preview();
  };
  async function selectedWeeks() {
    const v = mode.value;
    if (v === 'week') {
      const w = weeks.find((x) => x.w.id === $('#sel-week').value) || weeks[0];
      return [w];
    }
    if (v === 'month') {
      const [yy, mm] = $('#sel-month').value.split('-');
      const mo = monthOf(yy, mm);
      return mo ? mo.weeks.map((w) => ({ y: INDEX.years.find((v2) => String(v2.year) === yy), m: mo, w })) : [];
    }
    const [fy, fm] = $('#sel-from').value.split('-');
    const [ty, tm] = $('#sel-to').value.split('-');
    const fromKey = +fy * 100 + +fm, toKey = +ty * 100 + +tm;
    const out = [];
    weeks.forEach(({ y, m, w }) => {
      const k = +y.year * 100 + +m.month;
      if (k >= Math.min(fromKey, toKey) && k <= Math.max(fromKey, toKey)) out.push({ y, m, w });
    });
    return out;
  }
  async function preview() {
    const sel = await selectedWeeks();
    const blocks = await collectForWeeks(sel);
    const items = [];
    blocks.forEach((b) => {
      b.day.expressions.forEach((x) => items.push({ en: x.en, ar: x.ar, ex: x.example }));
      b.day.vocab.forEach((v) => items.push({ en: v.word, ar: v.ar, ex: v.example }));
    });
    $('#preview').innerHTML = `<h4>Preview · ${items.length} items · ${blocks.length} days</h4>
      <div class="plist">${items.slice(0, 200).map((i) => `<div class="pitem"><span class="en">${esc(i.en)}</span><span class="ar">${esc(i.ar)}</span></div>`).join('') || '<div class="hint">Nothing in this period yet.</div>'}</div>`;
    return { blocks, items, sel };
  }
  mode.onchange = sync;
  ['#sel-week', '#sel-month', '#sel-from', '#sel-to'].forEach((s) => { $(s).onchange = preview; });
  sync();

  $('#build-pdf').onclick = async () => {
    const btn = $('#build-pdf');
    btn.disabled = true;
    $('#pdf-status').textContent = 'Building…';
    try {
      const { blocks, items, sel } = await preview();
      if (!items.length) { toast('Nothing to export in this period.'); return; }
      const label = mode.value === 'week'
        ? `Week ${sel[0].w.number} · ${sel[0].m.label} ${sel[0].y.year}`
        : mode.value === 'month'
          ? `${monthOf(...$('#sel-month').value.split('-')).label} ${$('#sel-month').value.split('-')[0]}`
          : 'Range';
      const out = await buildPdf(blocks, items, label);
      $('#pdf-status').textContent = 'Saved · ' + out.pages + ' pages.';
      toast('PDF ready: ' + out.filename);
    } catch (e) {
      console.error(e);
      $('#pdf-status').textContent = '';
      toast('PDF build failed: ' + e.message);
    } finally { btn.disabled = false; }
  };
}

/* ------------------------------------------------------------------ PDF builder */
async function buildPdf(blocks, items, label) {
  if (!window.html2canvas || !window.jspdf) throw new Error('PDF libraries not loaded');
  let stage = document.getElementById('pdf-stage');
  if (!stage) { stage = document.createElement('div'); stage.id = 'pdf-stage'; document.body.appendChild(stage); }
  stage.innerHTML = '';

  const totalExpr = blocks.reduce((n, b) => n + b.day.expressions.length, 0);
  const totalVocab = blocks.reduce((n, b) => n + b.day.vocab.length, 0);
  const dateStr = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  const cover = document.createElement('div');
  cover.className = 'pdf-page pdf-cover';
  cover.innerHTML = `
    <div class="pc-top">
      <div style="display:flex;align-items:center;gap:10px">${monoSvg(38)}<b style="letter-spacing:.2em;font-size:12px;text-transform:uppercase;color:#c7d4e8">English Daily</b></div>
      <div class="pc-kicker">Vocabulary &amp; expressions</div>
    </div>
    <div>
      <h1>Everything I learned<br>so far.</h1>
      <div class="pc-sub">A printable record of the expressions and words from the days I finished, with the Arabic meaning and one example each.</div>
      <div class="pc-period">${esc(label)}</div>
      <div class="pc-stats">
        <div><span>Expressions</span><b>${totalExpr}</b></div>
        <div><span>Words</span><b>${totalVocab}</b></div>
        <div><span>Days</span><b>${blocks.length}</b></div>
      </div>
    </div>
    <div class="pc-foot"><span>${esc(state.name || 'Hassan Abdelghany')}</span><span>${esc(dateStr)}</span></div>`;
  stage.appendChild(cover);

  // content pages
  let page = null, body = null;
  const newPage = (title) => {
    page = document.createElement('div');
    page.className = 'pdf-page';
    page.innerHTML = `<div class="pdf-h"><b>${esc(title)}</b><span>English Daily</span></div><div class="pdf-body"></div>
      <div class="pdf-foot"><span>${esc(label)}</span><span>${esc(state.name || 'Hassan')} · ${esc(dateStr)}</span></div>`;
    body = page.querySelector('.pdf-body');
    stage.appendChild(page);
    return body;
  };
  newPage(label);

  const rowsHtml = (day) => {
    const rows = [];
    day.expressions.forEach((x) => rows.push({ en: x.en, ar: x.ar, ex: x.example, tag: 'Expression' }));
    day.vocab.forEach((v) => rows.push({ en: v.word, ar: v.ar, ex: v.example, tag: 'Word' }));
    return `<div class="pdf-day"><h3>Day ${day.day} · ${esc(day.dateLabel || day.title)}${day.dateLabel ? ' · ' + esc(day.title) : ''}</h3>
      ${rows.map((r) => `<div class="pdf-row"><div class="l"><div class="en">${esc(r.en)}</div><div class="ex">${esc(r.ex)}</div></div><div class="ar">${esc(r.ar)}</div></div>`).join('')}
    </div>`;
  };

  for (const b of blocks) {
    const html = rowsHtml(b.day);
    body.insertAdjacentHTML('beforeend', html);
    // overflow check (A4 at 96dpi, page content box ~ 1123 - 64 - 54)
    if (page.scrollHeight > 1123) {
      const last = body.lastElementChild;
      last.remove();
      newPage(label);
      body.insertAdjacentHTML('beforeend', html);
    }
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const pages = Array.from(stage.querySelectorAll('.pdf-page'));
  for (let i = 0; i < pages.length; i++) {
    const canvas = await window.html2canvas(pages[i], { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, windowWidth: 794 });
    const img = canvas.toDataURL('image/jpeg', 0.92);
    if (i > 0) doc.addPage();
    doc.addImage(img, 'JPEG', 0, 0, 595.28, 841.89);
  }
  const safe = label.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  const filename = `english-daily-vocab-${safe || 'export'}.pdf`;
  doc.save(filename);
  stage.innerHTML = '';
  return { filename, pages: pages.length };
}

/* ------------------------------------------------------------------ router */
async function render() {
  try { await getIndex(); } catch (e) { /* handled below */ }
  const hash = location.hash.replace(/^#\/?/, '');
  const parts = hash.split('/').filter(Boolean);
  stopAudio();
  try {
    if (!parts.length) {
      const pick = pickTodayDay();
      if (pick) {
        const note = pick.isToday ? null : `مفيش محتوى لتاريخ النهارده (${fmtDate(todayISO())}) — ده أقرب يوم متاح: ${pick.d.dateLabel || ''}.`;
        await viewDay(pick.y.year, pick.m.month, pick.w.id, pick.d.id, { note });
        return;
      }
      await viewHome();
      return;
    }
    if (parts[0] === 'home') { await viewHome(); return; }
    if (parts[0] === 'vocab') { await viewVocab(); return; }
    const [year, month, rest, rest2] = parts;
    if (!rest) { await viewMonth(year, month); return; }
    const wid = rest.replace(/\/$/, '');
    if (!rest2) {
      // week → month view anchored at the week
      await viewMonth(year, month);
      const el = document.getElementById(wid);
      if (el) el.scrollIntoView({ block: 'start' });
      return;
    }
    if (rest2 === 'assessment') { await viewAssessment(year, month, wid); return; }
    if (rest2 === 'certificate') { await viewCertificate(year, month, wid); return; }
    await viewDay(year, month, wid, rest2);
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<div class="card">Something went wrong loading this page.<div class="hint">${esc(e.message)}</div></div>`;
  }
}

window.addEventListener('hashchange', render);

function netState() {
  const el = $('#net-state');
  if (!el) return;
  const on = navigator.onLine;
  el.textContent = on ? 'online' : 'offline · pages still work';
  el.classList.toggle('off', !on);
}
window.addEventListener('online', netState);
window.addEventListener('offline', netState);

/* boot */
(async function boot() {
  try { await getIndex(); } catch (e) { console.error(e); }
  updateBadge();
  await render();
  updateBadge();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateBadge(); });
  netState();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();

/* English Daily — Listening: short clips, comprehension questions, expressions, transcript.
   Data lives in data/clips/ (one file per clip) and data/library.json. Nothing here needs a key. */
(function () {
  'use strict';

  var SKEY = 'ed.listen.v1';
  var MANIFEST = 'data/clips/index.json';
  var cache = {};

  function ed() { return window.__ED || null; }
  function view() { return document.getElementById('view'); }
  function toast(msg) { try { if (ed()) ed().toast(msg); } catch (e) {} }

  function esc(s) {
    if (ed() && ed().esc) return ed().esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function getJson(url) {
    if (cache[url]) return Promise.resolve(cache[url]);
    return fetch('./' + url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    }).then(function (d) { cache[url] = d; return d; });
  }

  function progress() {
    try { return JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function markDone(id, score, total) {
    var m = progress();
    var prev = m[id] || {};
    m[id] = { at: new Date().toISOString(), score: score, total: total,
              best: Math.max(prev.best || 0, score) };
    try { localStorage.setItem(SKEY, JSON.stringify(m)); } catch (e) {}
  }

  /* "Line 7" / "Lines 8 to 12" -> 7 / 8 */
  function firstLine(where) {
    var m = /(\d+)/.exec(String(where || ''));
    return m ? parseInt(m[1], 10) : 0;
  }

  function arabic(s) { return /[\u0600-\u06FF]/.test(String(s || '')); }

  /* ------------------------------------------------------------------ menu */

  function clipCard(c, done) {
    var offline = c.delivery === 'bundle';
    return '<a class="card ls-clip" href="#/listening/' + esc(c.id) + '">' +
      '<div class="ls-clip-top">' +
        '<span class="ls-num">' + esc(c.order) + '</span>' +
        '<span class="ls-clip-id">' +
          '<span class="ls-title">' + esc(c.title) + '</span>' +
          '<span class="ls-sub">' + esc(c.source) + ' · ' + esc(c.level) + ' · ' + esc(c.duration) + '</span>' +
        '</span>' +
      '</div>' +
      '<div class="ls-chips">' +
        '<span class="ls-chip">' + esc(c.expressions) + ' expressions</span>' +
        '<span class="ls-chip">' + esc(c.questions) + ' questions</span>' +
        '<span class="ls-chip ' + (offline ? 'ok' : 'warn') + '">' +
          (offline ? 'plays offline' : 'needs a connection') + '</span>' +
        (done ? '<span class="ls-chip done">listened' + (done.best ? ' · ' + done.best + '/' + done.total : '') + '</span>' : '') +
      '</div>' +
    '</a>';
  }

  function libCard(p) {
    return '<a class="card ls-lib-item" href="' + esc(p.where) + '" target="_blank" rel="noopener">' +
      '<div class="ls-lib-top">' +
        '<span class="ls-title">' + esc(p.name) + '</span>' +
        '<span class="ls-lib-lvl">' + esc(p.level) + '</span>' +
      '</div>' +
      '<div class="ls-sub">' + esc(p.maker) + ' · ' + esc(p.type) + ' · ' + esc(p.length) + ' · ' + esc(p.accentDifficulty) + '</div>' +
      '<div class="ls-lib-why">' + esc(p.why) + '</div>' +
      (p.whyAr ? '<div class="ls-ar" dir="rtl">' + esc(p.whyAr) + '</div>' : '') +
      '<div class="ls-lib-foot"><span class="ls-chip">' + (p.free ? 'free' : 'paid') + '</span>' +
        '<span class="ls-lib-open">' + esc(p.whereLabel || 'open') + ' ↗</span></div>' +
    '</a>';
  }

  async function viewMenu() {
    var idx = await getJson(MANIFEST);
    var lib = null;
    try { lib = await getJson('data/library.json'); } catch (e) { lib = null; }
    var prog = progress();
    var clips = (idx.clips || []).slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    var doneN = clips.filter(function (c) { return prog[c.id]; }).length;

    view().innerHTML =
      '<section class="hero">' +
        '<div class="eyebrow">Listening</div>' +
        '<h1>Six short clips</h1>' +
        '<p class="lead">Listen once without the text. Answer a few questions. Then take the expressions — ' +
          'that is where the whole sentences live, and that is the part you came for.</p>' +
        '<div class="stats ls-stats">' +
          '<div class="stat"><b>' + doneN + '/' + clips.length + '</b><span>Clips listened</span></div>' +
          '<div class="stat"><b>' + clips.reduce(function (n, c) { return n + (c.expressions || 0); }, 0) + '</b><span>Expressions</span></div>' +
          '<div class="stat"><b>3–4</b><span>Minutes each</span></div>' +
        '</div>' +
      '</section>' +
      '<div class="sec-head"><h2>Clips</h2><span class="sub">five play offline</span></div>' +
      '<div class="ls-list">' + clips.map(function (c) { return clipCard(c, prog[c.id]); }).join('') + '</div>' +
      (lib && lib.picks && lib.picks.length
        ? '<div class="sec-head"><h2>Worth your time</h2><span class="sub">podcasts and series, easiest first</span></div>' +
          '<div class="ls-lib">' + lib.picks.map(libCard).join('') + '</div>'
        : '');
  }

  /* ------------------------------------------------------------------ clip */

  function playerHtml(c) {
    if (c.delivery === 'bundle') {
      return '<audio id="ls-audio" class="ls-audio" controls preload="metadata" src="./' + esc(c.audioLocal) + '"></audio>' +
        '<div id="ls-audio-note" class="ls-note" hidden></div>';
    }
    return '<div id="ls-embed-wrap" class="ls-embed">' +
        '<iframe id="ls-embed" title="' + esc(c.title) + '" src="' + esc(c.embedUrl) + '" ' +
          'allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen loading="lazy" ' +
          'referrerpolicy="strict-origin-when-cross-origin"></iframe>' +
      '</div>' +
      '<div id="ls-offline" class="ls-offline" hidden>' +
        'This one plays in TED\'s own player, so the audio needs a connection. The transcript and the ' +
        'expressions below work offline — read them now and play the talk when you have signal.' +
      '</div>' +
      '<div class="ls-embed-link"><a class="btn sm ghost" href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener">Open on TED ↗</a></div>';
  }

  function questionHtml(q, n, total) {
    return '<article class="card ls-q" data-qid="' + esc(q.id) + '">' +
      '<div class="ls-q-n">Question ' + n + ' of ' + total + '</div>' +
      '<div class="ls-q-text">' + esc(q.q) + '</div>' +
      '<div class="ls-opts">' + (q.options || []).map(function (o, i) {
        return '<button type="button" class="ls-opt" data-i="' + i + '">' + esc(o) + '</button>';
      }).join('') + '</div>' +
      '<div class="ls-q-why" hidden>' +
        '<div class="ls-why-ar" dir="rtl">' + esc(q.why || '') + '</div>' +
        '<div class="ls-why-where">' + esc(q.where || '') + '</div>' +
      '</div>' +
      '<div class="ls-q-foot"><button type="button" class="btn sm ghost" data-reveal>Show the answer</button></div>' +
    '</article>';
  }

  function exprHtml(x) {
    var line = firstLine(x.where);
    return '<article class="card ls-x" id="x-' + esc(x.id) + '">' +
      '<div class="ls-x-phrase">' + esc(x.phrase) + '</div>' +
      (x.asSpoken ? '<div class="ls-x-spoken">“' + esc(x.asSpoken) + '”</div>' : '') +
      '<div class="ls-x-ar" dir="rtl">' + esc(x.ar) + '</div>' +
      (x.meaningEn ? '<div class="ls-x-mean">' + esc(x.meaningEn) + '</div>' : '') +
      (x.example ? '<div class="ls-x-ex"><span class="ls-x-k">In your world</span>' + esc(x.example) + '</div>' : '') +
      (x.when ? '<div class="ls-x-when" dir="rtl">' + esc(x.when) + '</div>' : '') +
      '<div class="ls-x-foot">' +
        (line ? '<button type="button" class="btn sm" data-line="' + line + '">Show ' +
          esc(String(x.where || 'line ' + line).replace(/^Lines?/, function (m) { return m.toLowerCase(); })) + '</button>' : '') +
        (x.timecode ? '<span class="ls-tc">at ' + esc(x.timecode) + '</span>' : '') +
      '</div>' +
    '</article>';
  }

  function transcriptHtml(c) {
    var lines = (c.transcript || []).map(function (l) {
      return '<div class="ls-line" data-line="' + esc(l.i) + '"' + (l.tc ? ' data-tc="' + esc(l.tc) + '"' : '') + '>' +
        '<span class="ls-ln">' + esc(l.i) + '</span>' +
        '<span class="ls-tx">' +
          (l.spk ? '<span class="ls-spk">' + esc(l.spk) + '</span>' : '') + esc(l.text) +
        '</span>' +
      '</div>';
    }).join('');
    return '<div id="ls-tr" class="ls-tr" hidden>' + lines + '</div>';
  }

  function openTranscript(why) {
    var tr = document.getElementById('ls-tr');
    var btn = document.getElementById('ls-tr-toggle');
    if (!tr) return;
    if (tr.hasAttribute('hidden')) {
      tr.removeAttribute('hidden');
      if (btn) btn.textContent = 'Hide transcript';
      var note = document.getElementById('ls-tr-note');
      if (note && why) { note.textContent = why; note.hidden = false; }
    }
  }

  function closeTranscript() {
    var tr = document.getElementById('ls-tr');
    var btn = document.getElementById('ls-tr-toggle');
    if (!tr) return;
    tr.setAttribute('hidden', '');
    if (btn) btn.textContent = 'Show transcript';
  }

  function hitLine(n) {
    openTranscript();
    var el = document.querySelector('.ls-line[data-line="' + n + '"]');
    if (!el) return;
    var prev = document.querySelector('.ls-line.is-hit');
    if (prev) prev.classList.remove('is-hit');
    el.classList.add('is-hit');
    try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); }
  }

  function wireQuestions(c) {
    var qs = c.questions || [];
    var state = { answered: 0, right: 0, done: false };

    function finish() {
      if (state.done || state.answered < qs.length) return;
      state.done = true;
      markDone(c.id, state.right, qs.length);
      openTranscript('You finished the questions — here is the text. Read it once against what you heard.');
      var el = document.getElementById('ls-score');
      if (el) {
        el.hidden = false;
        el.innerHTML = '<b>' + state.right + ' of ' + qs.length + '</b> right on the first try.' +
          (state.right === qs.length ? ' Good ear.' : ' Read the lines you missed, then play it again.');
      }
    }

    Array.prototype.forEach.call(document.querySelectorAll('.ls-q'), function (card) {
      var q = qs.filter(function (x) { return x.id === card.getAttribute('data-qid'); })[0];
      if (!q) return;
      var opts = card.querySelectorAll('.ls-opt');
      var why = card.querySelector('.ls-q-why');
      var foot = card.querySelector('.ls-q-foot');
      var settled = false;

      function settle(chosen) {
        if (settled) return;
        settled = true;
        state.answered++;
        var correctIdx = q.options.indexOf(q.answer);
        Array.prototype.forEach.call(opts, function (b, i) {
          b.disabled = true;
          if (i === correctIdx) b.classList.add('is-right');
          if (chosen != null && i === chosen && i !== correctIdx) b.classList.add('is-wrong');
        });
        if (chosen != null && chosen === correctIdx) state.right++;
        if (why) why.hidden = false;
        if (foot) foot.hidden = true;
        finish();
      }

      Array.prototype.forEach.call(opts, function (b, i) {
        b.addEventListener('click', function () { settle(i); });
      });
      var reveal = card.querySelector('[data-reveal]');
      if (reveal) reveal.addEventListener('click', function () { settle(null); });
    });
  }

  function wireExpressions() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-line]'), function (b) {
      b.addEventListener('click', function () {
        var n = parseInt(b.getAttribute('data-line'), 10);
        if (n) hitLine(n);
      });
    });
  }

  function wireTranscript() {
    var btn = document.getElementById('ls-tr-toggle');
    var tr = document.getElementById('ls-tr');
    if (!btn || !tr) return;
    btn.addEventListener('click', function () {
      if (tr.hasAttribute('hidden')) openTranscript(); else closeTranscript();
    });
  }

  function wireEmbed() {
    var wrap = document.getElementById('ls-embed-wrap');
    var note = document.getElementById('ls-offline');
    if (!wrap || !note) return;
    function sync() {
      var offline = (navigator.onLine === false);
      note.hidden = !offline;
      wrap.hidden = offline;
    }
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
  }

  function wireAudio(c) {
    var a = document.getElementById('ls-audio');
    var note = document.getElementById('ls-audio-note');
    if (!a || !note) return;
    a.addEventListener('error', function () {
      note.hidden = false;
      note.textContent = 'The audio file did not load. It should be inside the app at ' + c.audioLocal +
        ' — if this keeps happening, the build is missing the clip.';
    });
  }

  async function viewClip(id) {
    var idx = await getJson(MANIFEST);
    var entry = (idx.clips || []).filter(function (c) { return c.id === id; })[0];
    if (!entry) {
      view().innerHTML = '<div class="card"><div class="ls-title">No such clip</div>' +
        '<p class="ls-sub">That clip is not in the listening list. <a href="#/listening">Back to Listening</a>.</p></div>';
      return;
    }
    var c = await getJson(entry.file);
    var qs = c.questions || [];
    var xs = c.expressions || [];
    var order = (idx.clips || []).slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    var pos = order.map(function (x) { return x.id; }).indexOf(c.id);
    var next = order[pos + 1];

    view().innerHTML =
      '<div class="ls-crumb"><a href="#/listening">← Listening</a>' +
        '<span class="ls-crumb-sub">Clip ' + esc(c.order) + ' of ' + order.length + '</span></div>' +
      '<section class="ls-head">' +
        '<h1>' + esc(c.title) + '</h1>' +
        '<div class="ls-meta">' + esc(c.series) + ' · ' + esc(c.level) + ' · ' + esc(c.duration) + '</div>' +
        (c.accent ? '<div class="ls-accent">' + esc(c.accent) + '</div>' : '') +
      '</section>' +
      '<div class="card ls-player">' +
        playerHtml(c) +
        '<div class="ls-credit">' + esc(c.credit || '') +
          (c.sourceUrl ? ' · <a href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener">' + esc(c.source) + ' ↗</a>' : '') +
        '</div>' +
        '<div class="ls-licence"><span class="ls-chip">' + esc(c.licence) + '</span></div>' +
        (c.licenceNote ? '<details class="ls-licence-note"><summary>Licence and what it allows</summary>' +
          '<p>' + esc(c.licenceNote) + '</p></details>' : '') +
      '</div>' +
      (c.whyWorthIt ? '<div class="card ls-why"><div class="ls-why-k">Why this one</div>' +
        '<div class="ls-ar" dir="rtl">' + esc(c.whyWorthIt) + '</div></div>' : '') +
      '<div class="ls-cols"><div class="ls-col-a">' +
      '<div class="sec-head"><h2>Questions</h2><span class="sub">answer first, then look</span></div>' +
      (c.hasTimecodes === false && c.timecodeNote ? '<div class="ls-note">' + esc(c.timecodeNote) + '</div>' : '') +
      '<div class="ls-qs">' + qs.map(function (q, i) { return questionHtml(q, i + 1, qs.length); }).join('') + '</div>' +
      '<div class="card ls-score" id="ls-score" hidden></div>' +
      '</div><div class="ls-col-b">' +
      '<div class="sec-head"><h2>Expressions</h2><span class="sub">' + xs.length + ' of them, English then Arabic</span></div>' +
      '<div class="ls-xs">' + xs.map(exprHtml).join('') + '</div>' +
      '</div></div>' +
      '<div class="sec-head"><h2>Transcript</h2>' +
        '<button type="button" class="btn sm ghost" id="ls-tr-toggle">Show transcript</button></div>' +
      '<div class="ls-note" id="ls-tr-note" hidden></div>' +
      '<div class="card ls-tr-card">' + transcriptHtml(c) + '</div>' +
      (next ? '<div class="ls-next"><a class="btn primary" href="#/listening/' + esc(next.id) + '">Next: ' +
        esc(next.title) + ' →</a></div>' : '');

    wireQuestions(c);
    wireExpressions();
    wireTranscript();
    wireEmbed();
    wireAudio(c);
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  window.__EDListen = { viewMenu: viewMenu, viewClip: viewClip };
})();

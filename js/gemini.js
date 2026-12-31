/* English Daily — translator (Gemini), sentence store, and the Gemini shadowing fallback.
   The network call itself is native (Bridge.translate / Bridge.transcribe); nothing here holds a key. */
(function () {
  'use strict';

  var SKEY = 'ed.sentences.v1';
  var DIRKEY = 'ed.translate.dir';
  var DRAFTKEY = 'ed.translate.draft';
  var MAX_ENTRIES = 400;
  var MAX_CHARS = 500;
  var TIMEOUT_MS = 60000;

  function ed() { return window.__ED || null; }
  function view() { return document.getElementById('view'); }
  function native() { return window.EnglishDailyNative || null; }
  function toast(msg) { try { if (ed()) ed().toast(msg); } catch (e) {} }

  function esc(s) {
    if (ed() && ed().esc) return ed().esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isArabic(s) { return /[\u0600-\u06FF]/.test(String(s || '')); }

  function fmtWhen(iso) {
    try {
      var d = new Date(iso);
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' +
             d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function localDay(iso) {
    try {
      var d = new Date(iso);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    } catch (e) { return String(iso || '').slice(0, 10); }
  }

  /* ------------------------------------------------------------------ sentence store */

  function load() {
    try {
      var a = JSON.parse(localStorage.getItem(SKEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }

  function saveAll(a) {
    try { localStorage.setItem(SKEY, JSON.stringify(a.slice(0, MAX_ENTRIES))); } catch (e) {}
  }

  function addEntry(e) {
    var a = load();
    a.unshift(e);
    saveAll(a);
    try { if (window.__edBackup) window.__edBackup(true); } catch (err) {}
  }

  function removeEntry(id) {
    var a = load().filter(function (x) { return x.id !== id; });
    saveAll(a);
    try { if (window.__edBackup) window.__edBackup(true); } catch (err) {}
  }

  function searchEntries(q) {
    var s = String(q || '').trim().toLowerCase();
    var a = load();
    if (!s) return a;
    return a.filter(function (e) {
      var hay = [e.input, e.output, e.alt, e.note, e.correction && e.correction.corrected, e.correction && e.correction.problem]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.indexOf(s) >= 0;
    });
  }

  /** Entries whose local day falls inside the weeks selected in the PDF builder. */
  function sentencesIn(sel) {
    var dates = {};
    var n = 0;
    (sel || []).forEach(function (ref) {
      var days = (ref && ref.w && ref.w.days) || [];
      days.forEach(function (d) { if (d && d.date) { dates[d.date] = 1; n++; } });
    });
    if (!n) return [];
    return load().filter(function (e) {
      var day = e.day || localDay(e.ts);
      return !!dates[day];
    }).sort(function (a, b) { return String(a.ts) < String(b.ts) ? -1 : 1; });
  }

  /* ------------------------------------------------------------------ native calls */

  var seq = 0;
  var pending = {};

  window.__edTranslate = {
    done: function (id, json) {
      var p = pending[id];
      if (!p) return;
      delete pending[id];
      clearTimeout(p.timer);
      var out;
      try { out = JSON.parse(json); } catch (e) { out = null; }
      if (!out || typeof out.translation === 'undefined') {
        p.reject({ code: 'parse', message: 'The answer came back unreadable. Try again.' });
        return;
      }
      p.resolve(out);
    },
    progress: function (id, note) {
      if (!pending[id]) return;
      var el = document.getElementById('tr-load-note');
      if (el) el.textContent = note || 'Translating…';
    },
    error: function (id, code, message, details) {
      var p = pending[id];
      if (!p) return;
      delete pending[id];
      clearTimeout(p.timer);
      var det = null;
      try { det = details ? JSON.parse(details) : null; } catch (e) { det = null; }
      p.reject({ code: code || 'error', message: message || 'The request failed.', details: det });
    }
  };

  function ask(dir, text) {
    return new Promise(function (resolve, reject) {
      var n = native();
      if (!n || typeof n.translate !== 'function') {
        reject({ code: 'shell', message: 'This screen needs the app. Open English Daily on the phone to translate.' });
        return;
      }
      var id = 'tr' + (++seq);
      pending[id] = {
        resolve: resolve,
        reject: reject,
        timer: setTimeout(function () {
          delete pending[id];
          reject({ code: 'timeout', message: 'That took too long, so I stopped waiting. Check the connection and try again.' });
        }, TIMEOUT_MS)
      };
      try { n.translate(id, dir, text); }
      catch (e) {
        clearTimeout(pending[id] && pending[id].timer);
        delete pending[id];
        reject({ code: 'client', message: 'The app could not start the request (' + (e && e.message ? e.message : 'unknown') + ').' });
      }
    });
  }

  function status() {
    var n = native();
    var out = { hasKey: false, model: '', masked: '', native: !!n };
    try { if (n && n.geminiStatus) out = JSON.parse(n.geminiStatus() || '{}'); } catch (e) {}
    out.native = !!(n && typeof n.translate === 'function');
    return out;
  }

  function openSettings() {
    try { if (native() && native().openSettings) native().openSettings(); } catch (e) {}
  }

  /* ------------------------------------------------------------------ translator page */

  var DIRS = {
    'ar-en': {
      label: 'عربي → English',
      short: 'AR → EN',
      ph: 'اكتب الجملة بالعربي…',
      go: 'Translate to English',
      hint: 'Natural, spoken English — the way a person would actually say it.'
    },
    'en-ar': {
      label: 'English → عربي',
      short: 'EN → AR',
      ph: 'Type your English sentence…',
      go: 'Translate to Egyptian Arabic',
      hint: 'Your English is checked first, then translated into Egyptian Arabic.'
    }
  };

  function getDir() {
    var d = 'ar-en';
    try { d = localStorage.getItem(DIRKEY) || 'ar-en'; } catch (e) {}
    return DIRS[d] ? d : 'ar-en';
  }
  function setDir(d) { try { localStorage.setItem(DIRKEY, d); } catch (e) {} }

  function recentHtml(limit) {
    var a = load().slice(0, limit || 4);
    if (!a.length) return '<div class="card"><span class="muted">Nothing translated yet. Your first sentence will land here and in the sentence store.</span></div>';
    return a.map(function (e) {
      var d = DIRS[e.dir] || DIRS['ar-en'];
      return '<button class="tr-recent" data-open="' + esc(e.id) + '">' +
        '<span class="tr-recent-k">' + esc(d.short) + ' · ' + esc(fmtWhen(e.ts)) + '</span>' +
        '<span class="tr-recent-in"' + (isArabic(e.input) ? ' dir="rtl"' : '') + '>' + esc(e.input) + '</span>' +
        '<span class="tr-recent-out"' + (isArabic(e.output) ? ' dir="rtl"' : '') + '>' + esc(e.output) + '</span>' +
        '</button>';
    }).join('');
  }

  function pronHtml(p) {
    if (!p || !p.ipa) return '';
    return '<div class="tr-pron">' +
      '<div class="pron-k">How to say it</div>' +
      '<div class="pron-ipa" dir="ltr">' + esc(p.ipa) + '</div>' +
      (p.ar ? '<div class="pron-ar" dir="rtl">\u00ab' + esc(p.ar) + '\u00bb</div>' : '') +
      '</div>';
  }

  function resultHtml(r, dir) {
    var t = r.translation || '';
    var alt = r.alternative;
    var note = r.note;
    var corr = r.correction;
    var rtlOut = isArabic(t);
    var parts = [];
    parts.push('<div class="card tr-result">');
    parts.push('<div class="tr-res-head"><span class="tr-chip">' + esc(DIRS[dir].short) + '</span>' +
      (r.model ? '<span class="tr-model">' + esc(r.model) + '</span>' : '') + '</div>');
    if (r.fellBack && r.model) {
      parts.push('<div class="tr-answered">answered with ' + esc(r.model) + '</div>');
    }

    if (dir === 'en-ar') {
      if (corr && corr.corrected) {
        parts.push('<div class="tr-corr">' +
          '<div class="tr-corr-k">Your English</div>' +
          '<div class="tr-corr-p">' + esc(corr.problem || 'Something in the sentence is off.') + '</div>' +
          '<div class="tr-corr-c"><span class="tr-corr-arrow">→</span> ' + esc(corr.corrected) + '</div>' +
          (r.pron ? pronHtml(r.pron) : '') +
          '</div>');
      } else {
        parts.push('<div class="tr-ok">✓ Your English is fine — nothing to fix.</div>');
      }
    }

    if (t) {
      parts.push('<div class="tr-primary"' + (rtlOut ? ' dir="rtl"' : '') + '>' + esc(t) + '</div>');
    } else {
      parts.push('<div class="tr-primary muted">No translation came back.</div>');
    }

    if (dir === 'ar-en' && r.pron) parts.push(pronHtml(r.pron));

    if (alt) {
      parts.push('<div class="tr-alt"><span class="tr-alt-k">Also say</span>' +
        '<span class="tr-alt-v"' + (isArabic(alt) ? ' dir="rtl"' : '') + '>' + esc(alt) + '</span></div>');
    }
    if (note) {
      parts.push('<div class="tr-note"' + (isArabic(note) ? ' dir="rtl"' : '') + '>' + esc(note) + '</div>');
    }
    if (r.fallback) {
      parts.push('<div class="hint">The model answered in plain text instead of the expected shape; showing it as it came.</div>');
    }
    parts.push('<div class="tr-res-actions">' +
      '<button class="btn sm ghost" data-copy="' + esc(t) + '">⧉ Copy</button>' +
      '<a class="btn sm ghost" href="#/phrases">Sentence store</a>' +
      '<span class="tr-saved">Saved ✓</span>' +
      '</div>');
    parts.push('</div>');
    return parts.join('');
  }

  function errorHtml(err) {
    var code = err && err.code ? err.code : 'error';
    var msg = err && err.message ? err.message : 'The request failed.';
    var head = code === 'no-key' ? 'Add your Gemini key first' :
               code === 'rate-limit' ? 'The free limit is used up' :
               code === 'timeout' ? 'Google took too long' :
               code === 'network' ? 'No connection to Google' :
               code === 'model' ? 'That model name does not work' :
               code === 'blocked' ? 'The answer was filtered' : 'Translation failed';
    var actions = '<button class="btn sm ghost" data-retry="1">Try again</button>';
    if (code === 'no-key' || code === 'model' || code === 'provider') {
      actions = '<button class="btn sm" data-settings="1">Open Settings</button>' + actions;
    }
    var det = err && err.details;
    var detHtml = '';
    if (det && (det.status || det.url || det.body)) {
      var body = String(det.body || '');
      if (body.length > 1400) body = body.slice(0, 1400) + '…';
      detHtml = '<details class="tr-det"><summary>Details</summary>' +
        '<div class="tr-det-row"><span>HTTP</span><b>' + esc(det.status || '—') + '</b></div>' +
        '<div class="tr-det-row"><span>URL</span><b class="tr-det-url">' + esc(det.url || '—') + '</b></div>' +
        (body ? '<pre class="tr-det-body">' + esc(body) + '</pre>' : '') +
        '<button class="btn sm ghost" data-copy-details="1">⧉ Copy details</button>' +
        '</details>';
    }
    return '<div class="card tr-err"><div class="tr-err-k">⚠ ' + esc(head) + '</div>' +
      '<div class="tr-err-m">' + esc(msg) + '</div>' +
      '<div class="tr-err-a">' + actions + '</div>' + detHtml + '</div>';
  }

  function loadingHtml() {
    return '<div class="card tr-load"><span class="tr-spin" aria-hidden="true"></span>' +
      '<span id="tr-load-note">Translating…</span></div>';
  }

  var lastError = null;

  async function viewTranslate() {
    var dir = getDir();
    var st = status();
    var draft = '';
    try { draft = localStorage.getItem(DRAFTKEY) || ''; } catch (e) {}

    view().innerHTML =
      '<div class="crumbs"><a href="#/">Home</a><span class="sep">/</span><span>Translator</span></div>' +
      '<header class="day-head">' +
      '  <div class="eyebrow">Translator</div>' +
      '  <h1>Say it the way it is actually said.</h1>' +
      '  <div class="focus">Arabic in → natural spoken English. English in → Egyptian Arabic, with your English checked first.</div>' +
      '</header>' +
      '<div class="tr-cols">' +
      '<div class="tr-col-a">' +
      '<div class="card tr-card">' +
      '  <div class="tr-dirs" role="group" aria-label="Direction">' +
      '    <button class="tr-dir' + (dir === 'ar-en' ? ' is-on' : '') + '" data-dir="ar-en">' + esc(DIRS['ar-en'].label) + '</button>' +
      '    <button class="tr-dir' + (dir === 'en-ar' ? ' is-on' : '') + '" data-dir="en-ar">' + esc(DIRS['en-ar'].label) + '</button>' +
      '  </div>' +
      '  <textarea id="tr-in" class="tr-in" rows="4" maxlength="' + MAX_CHARS + '" dir="' + (dir === 'ar-en' ? 'rtl' : 'ltr') + '" ' +
      '    placeholder="' + esc(DIRS[dir].ph) + '">' + esc(draft) + '</textarea>' +
      '  <div class="tr-meta"><span id="tr-count">0/' + MAX_CHARS + '</span><span id="tr-hint">' + esc(DIRS[dir].hint) + '</span></div>' +
      '  <div class="tr-actions">' +
      '    <button class="btn primary" id="tr-go">' + esc(DIRS[dir].go) + '</button>' +
      '    <button class="btn ghost sm" id="tr-clear">Clear</button>' +
      '    <a class="btn ghost sm" href="#/phrases">Sentence store</a>' +
      '  </div>' +
      (st.hasKey ? '' : '<div class="tr-nokey">No Gemini key yet. <button class="linkish" data-settings="1">Open Settings</button> to paste one — the app works without it, translation does not.</div>') +
      '</div>' +
      '</div>' +
      '<div class="tr-col-b"><div id="tr-out"></div></div>' +
      '</div>' +
      '<div class="sec-head"><h2>Recent</h2><span class="sub">tap one to see it again</span></div>' +
      '<div id="tr-recent" class="tr-recent-wrap">' + recentHtml(4) + '</div>';

    var input = document.getElementById('tr-in');
    var count = document.getElementById('tr-count');
    var out = document.getElementById('tr-out');
    var go = document.getElementById('tr-go');
    var busy = false;

    function paintCount() {
      count.textContent = input.value.length + '/' + MAX_CHARS;
    }
    paintCount();

    input.addEventListener('input', function () {
      paintCount();
      try { localStorage.setItem(DRAFTKEY, input.value); } catch (e) {}
    });

    document.querySelectorAll('.tr-dir').forEach(function (b) {
      b.addEventListener('click', function () {
        dir = b.dataset.dir;
        setDir(dir);
        document.querySelectorAll('.tr-dir').forEach(function (x) { x.classList.toggle('is-on', x === b); });
        input.setAttribute('dir', dir === 'ar-en' ? 'rtl' : 'ltr');
        input.setAttribute('placeholder', DIRS[dir].ph);
        document.getElementById('tr-hint').textContent = DIRS[dir].hint;
        go.textContent = DIRS[dir].go;
      });
    });

    document.getElementById('tr-clear').addEventListener('click', function () {
      input.value = '';
      paintCount();
      out.innerHTML = '';
      try { localStorage.removeItem(DRAFTKEY); } catch (e) {}
      input.focus();
    });

    function wireResult() {
      out.querySelectorAll('[data-copy]').forEach(function (b) {
        b.addEventListener('click', function () {
          var text = b.getAttribute('data-copy') || '';
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
            else if (native() && native().copyText) native().copyText(text);
            toast('Copied');
          } catch (e) { toast('Could not copy'); }
        });
      });
      out.querySelectorAll('[data-settings]').forEach(function (b) {
        b.addEventListener('click', openSettings);
      });
      out.querySelectorAll('[data-retry]').forEach(function (b) {
        b.addEventListener('click', function () { run(); });
      });
      out.querySelectorAll('[data-copy-details]').forEach(function (b) {
        b.addEventListener('click', function () {
          var d = lastError && lastError.details;
          if (!d) return;
          var text = 'English Daily translation failure\n' +
            'HTTP: ' + (d.status || '—') + '\n' +
            'URL: ' + (d.url || '—') + '\n' +
            'Message: ' + ((lastError && lastError.message) || '') + '\n\n' +
            (d.body || '');
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
            else if (native() && native().copyText) native().copyText(text);
            toast('Details copied');
          } catch (e) { toast('Could not copy'); }
        });
      });
    }

    async function run() {
      var text = (input.value || '').trim();
      if (!text) { toast('Type a sentence first.'); input.focus(); return; }
      if (busy) return;
      if (!status().hasKey) { out.innerHTML = errorHtml({ code: 'no-key', message: 'Paste your Gemini API key in Settings, then come back — the sentence stays in the box.' }); wireResult(); return; }
      busy = true;
      go.disabled = true;
      go.innerHTML = '<span class="tr-spin sm" aria-hidden="true"></span> Translating…';
      out.innerHTML = loadingHtml();
      var startedAt = Date.now();
      try {
        var r = await ask(dir, text);
        out.innerHTML = resultHtml(r, dir);
        wireResult();
        addEntry({
          id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          ts: new Date().toISOString(),
          day: localDay(new Date().toISOString()),
          dir: dir,
          input: text,
          output: r.translation || '',
          alt: r.alternative || null,
          correction: r.correction || null,
          note: r.note || null,
          model: r.model || ''
        });
        var recent = document.getElementById('tr-recent');
        if (recent) recent.innerHTML = recentHtml(4);
      } catch (err) {
        lastError = err;
        out.innerHTML = errorHtml(err);
        wireResult();
      } finally {
        var waited = Date.now() - startedAt;
        if (waited < 350) await new Promise(function (r2) { setTimeout(r2, 350 - waited); });
        busy = false;
        go.disabled = false;
        go.textContent = DIRS[dir].go;
      }
    }

    go.addEventListener('click', run);
    input.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); }
    });

    document.getElementById('tr-recent').addEventListener('click', function (e) {
      var b = e.target.closest('[data-open]');
      if (!b) return;
      var entry = load().filter(function (x) { return x.id === b.dataset.open; })[0];
      if (!entry) return;
      dir = entry.dir || 'ar-en';
      setDir(dir);
      document.querySelectorAll('.tr-dir').forEach(function (x) { x.classList.toggle('is-on', x.dataset.dir === dir); });
      input.setAttribute('dir', dir === 'ar-en' ? 'rtl' : 'ltr');
      input.setAttribute('placeholder', DIRS[dir].ph);
      document.getElementById('tr-hint').textContent = DIRS[dir].hint;
      go.textContent = DIRS[dir].go;
      input.value = entry.input;
      paintCount();
      out.innerHTML = resultHtml({
        translation: entry.output,
        alternative: entry.alt,
        correction: entry.correction,
        note: entry.note,
        model: entry.model
      }, dir);
      wireResult();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    if (!st.native) {
      out.innerHTML = errorHtml({ code: 'shell', message: 'This page needs the app on the phone. The browser copy of the site cannot reach the translator.' });
      wireResult();
    }
  }

  /* ------------------------------------------------------------------ sentence store page */

  async function viewPhrases() {
    var all = load();
    view().innerHTML =
      '<div class="crumbs"><a href="#/">Home</a><span class="sep">/</span><span>Sentence store</span></div>' +
      '<header class="day-head">' +
      '  <div class="eyebrow">Sentence store</div>' +
      '  <h1>' + (all.length ? all.length + ' sentence' + (all.length === 1 ? '' : 's') + ' kept.' : 'Nothing kept yet.') + '</h1>' +
      '  <div class="focus">Every translation you make lands here, with the direction and any correction. They also print in your vocabulary PDF.</div>' +
      '</header>' +
      '<div class="card">' +
      '  <div class="ph-search"><input id="ph-q" type="search" placeholder="Search your sentences…" autocomplete="off" /></div>' +
      '  <div class="tr-meta"><span id="ph-count">' + all.length + ' saved</span><a href="#/translate" class="tr-meta-link">Translate something →</a></div>' +
      '</div>' +
      '<div id="ph-list"></div>';

    var q = document.getElementById('ph-q');
    var list = document.getElementById('ph-list');
    var count = document.getElementById('ph-count');

    function paint() {
      var items = searchEntries(q.value);
      count.textContent = items.length + ' shown' + (q.value ? ' · ' + all.length + ' saved' : '');
      if (!items.length) {
        list.innerHTML = '<div class="card"><span class="muted">' +
          (q.value ? 'No sentence matches “' + esc(q.value) + '”.' : 'Nothing here yet — translate a sentence and it will show up.') +
          '</span></div>';
        return;
      }
      list.innerHTML = items.map(function (e) {
        var d = DIRS[e.dir] || DIRS['ar-en'];
        var corr = e.correction && e.correction.corrected
          ? '<div class="ph-corr"><span class="ph-corr-k">fixed</span> ' + esc(e.correction.corrected) + '</div>' : '';
        return '<div class="card ph-item">' +
          '<div class="ph-head"><span class="tr-chip">' + esc(d.short) + '</span>' +
          '<span class="ph-when">' + esc(fmtWhen(e.ts)) + '</span>' +
          '<button class="ph-del" data-del="' + esc(e.id) + '" aria-label="Delete">✕</button></div>' +
          '<div class="ph-in"' + (isArabic(e.input) ? ' dir="rtl"' : '') + '>' + esc(e.input) + '</div>' +
          corr +
          '<div class="ph-out"' + (isArabic(e.output) ? ' dir="rtl"' : '') + '>' + esc(e.output) + '</div>' +
          (e.alt ? '<div class="ph-alt"><span class="ph-alt-k">also</span><span class="ph-alt-v"' + (isArabic(e.alt) ? ' dir="rtl"' : '') + '>' + esc(e.alt) + '</span></div>' : '') +
          (e.note ? '<div class="ph-note"' + (isArabic(e.note) ? ' dir="rtl"' : '') + '>' + esc(e.note) + '</div>' : '') +
          '</div>';
      }).join('');
    }

    q.addEventListener('input', paint);
    list.addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]');
      if (!b) return;
      removeEntry(b.dataset.del);
      var entry = b.closest('.ph-item');
      if (entry) entry.remove();
      all = load();
      paint();
      toast('Deleted from the store');
    });
    paint();
  }

  /* ------------------------------------------------------------------ shadowing */

  /* The app records with its own AudioRecord and has Gemini read the clip back, so the system
     speech engine is never started on this route. Typing always works, with no key and no mic. */

  var take = { id: null, active: false, timer: 0, ctx: null, box: null, paint: null };
  var sgSeq = 0;

  function shadowApi() { return window.EnglishDailyNative || null; }

  function hasNativeRecorder() {
    var n = shadowApi();
    return !!(n && typeof n.startShadowRecording === 'function');
  }

  function routeLine(box, label) {
    try {
      var heard = box && box.parentNode && box.parentNode.querySelector('[data-role="heard"]');
      if (heard) heard.insertAdjacentHTML('beforeend', '<div class="sg-route">' + esc(label) + '</div>');
    } catch (e) {}
  }

  window.__edRec = {
    started: function (id) {
      if (!take.active || take.id !== id) return;
      take.paint('recording', 'Listening… tap stop when you finish (it stops itself at 10 s)');
      take.timer = setTimeout(function () {
        try { shadowApi().stopShadowRecording(); } catch (e) {}
        if (take.paint) take.paint('checking', 'Checking with Gemini…');
      }, 10500);
    },
    result: function (id, text, ms) {
      if (!take.active || take.id !== id) return;
      if (take.timer) { clearTimeout(take.timer); take.timer = 0; }
      take.active = false;
      var said = String(text || '').trim();
      if (!said) {
        take.paint('error', 'Gemini heard nothing in that clip. Try again, or type what you said.');
        return;
      }
      take.paint('idle', '');
      try { take.ctx.renderDiff(said); } catch (e) {}
      var secs = ms ? (ms / 1000).toFixed(1) + ' s' : '';
      routeLine(take.box, 'Gemini heard' + (secs ? ' · ' + secs : ''));
    },
    error: function (id, code, message) {
      if (!take.active || take.id !== id) return;
      if (take.timer) { clearTimeout(take.timer); take.timer = 0; }
      take.active = false;
      var msg = message || ('Recording failed (' + code + ').');
      if (code === 'no-key') msg += ' You can still type what you said below.';
      take.paint('error', msg);
    }
  };

  function attachShadow(ctx) {
    if (!ctx || !ctx.panel) return;
    var panel = ctx.panel;
    var box = panel.querySelector('[data-role="gemini"]');
    var canRecord = hasNativeRecorder();

    if (!box) {
      var uid = 'sgi' + (++sgSeq);
      box = document.createElement('div');
      box.className = 'shadow-gem';
      box.setAttribute('data-role', 'gemini');
      box.innerHTML =
        '<div class="sg-rec"></div>' +
        '<div class="sg-type">' +
        '  <label class="sg-type-k" for="' + uid + '">Or type what you said</label>' +
        '  <div class="sg-type-row">' +
        '    <input id="' + uid + '" class="sg-in" type="text" autocomplete="off" autocapitalize="sentences" placeholder="Type the sentence you said…" />' +
        '    <button class="btn sm" data-sg="type">Check</button>' +
        '  </div>' +
        '</div>';
      panel.appendChild(box);

      var input = box.querySelector('.sg-in');
      var submit = function () {
        var v = (input.value || '').trim();
        if (!v) { input.focus(); return; }
        try { ctx.renderDiff(v); } catch (e) {}
        routeLine(box, 'Typed');
        input.blur();
      };
      box.querySelector('[data-sg="type"]').addEventListener('click', submit);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });
    }

    var recArea = box.querySelector('.sg-rec');
    /* the phone engine is the primary route only when the Settings option installed the shim */
    var engine = !!window.__edNativeSpeech;

    function paint(state, message, opts) {
      opts = opts || {};
      var st = status();
      var label, cls = 'btn sm';
      if (!canRecord) {
        label = 'Recording needs the app';
        cls = 'btn sm ghost';
      } else if (state === 'recording') {
        label = 'Stop and check';
      } else if (state === 'checking' || state === 'starting') {
        label = 'Checking with Gemini…';
        cls = 'btn sm ghost';
      } else if (state === 'error') {
        label = 'Try again';
      } else {
        label = 'Record and check';
      }
      var busy = state === 'checking' || state === 'starting';
      recArea.innerHTML =
        '<div class="sg-row">' +
        '<button class="' + cls + '" data-sg="go"' + ((busy || !canRecord) ? ' disabled' : '') + '>' + esc(label) + '</button>' +
        '<span class="sg-note">' + esc(message || '') + '</span>' +
        '</div>' +
        (canRecord && !st.hasKey
          ? '<div class="sg-hint">A Gemini key is needed to read a recording back. <button class="linkish" data-sg="settings">Open Settings</button> — typing below still works without it.</div>'
          : '') +
        (!canRecord ? '<div class="sg-hint">The app records the take; a browser copy of the site cannot. Type below instead.</div>' : '');

      var go = recArea.querySelector('[data-sg="go"]');
      if (go) {
        go.addEventListener('click', function () {
          if (!canRecord) return;
          if (take.active) {
            try { shadowApi().stopShadowRecording(); } catch (e) {}
            paint('checking', 'Checking with Gemini…');
            return;
          }
          var now = status();
          if (!now.hasKey) {
            paint('error', 'A Gemini key is needed to read a recording back. Add one in Settings, or type what you said below.');
            return;
          }
          take.active = true;
          take.ctx = ctx;
          take.box = box;
          take.paint = paint;
          take.id = 'k' + (++sgSeq);
          paint('starting', 'Opening the microphone…');
          try { shadowApi().startShadowRecording(take.id); }
          catch (e) {
            take.active = false;
            paint('error', 'The app could not start the recorder.');
          }
        });
      }
      var set = recArea.querySelector('[data-sg="settings"]');
      if (set) set.addEventListener('click', openSettings);
    }

    box._paint = paint;
    box._ctx = ctx;
    if (engine) {
      /* the phone engine is switched on: its own Record button is the first route, this one is the backup */
      paint('idle', '');
      box.style.display = 'none';
    } else {
      paint('idle', canRecord ? 'Records with the app itself — the phone speech engine is not used.' : '');
      box.style.display = '';
      var recRow = panel.querySelector('.rec-row');
      if (recRow && recRow.parentNode === panel) {
        /* under the playback buttons, above the result: target, listen, record, type, result */
        panel.insertBefore(box, recRow.nextSibling);
      }
    }
  }

  function onNativeError(code, message) {
    var boxes = document.querySelectorAll('.shadow [data-role="gemini"]');
    if (!boxes.length) return;
    boxes.forEach(function (box) {
      box.style.display = '';
      if (box._paint) box._paint('idle', 'Phone speech stopped (' + (code || 'error') + ') — record here instead.');
    });
  }

  function stopMic() {
    /* kept for the app layer: cancel any take that is in flight */
    if (take.active) {
      try { shadowApi().stopShadowRecording(); } catch (e) {}
      take.active = false;
    }
  }

  /* ------------------------------------------------------------------ first-launch restore */

  function maybeOfferRestore() {
    var n = native();
    if (!n || typeof n.hasProgressBackup !== 'function') return;
    try { if (localStorage.getItem('ed.restore.offered') === '1') return; } catch (e) {}
    var tries = 0;
    (function wait() {
      var st = window.__ED && window.__ED.state;
      if (!st && tries++ < 40) { setTimeout(wait, 250); return; }
      if (!st) return;
      var has = (st.days && Object.keys(st.days).length) || (st.opened && Object.keys(st.opened).length) ||
                (st.drill && Object.keys(st.drill).length) || (st.srs && Object.keys(st.srs).length);
      if (has) return;
      var backup = false;
      try { backup = !!n.hasProgressBackup(); } catch (e) { backup = false; }
      if (!backup) return;
      showRestoreCard();
    })();
  }

  function showRestoreCard() {
    if (document.getElementById('ed-restore')) return;
    var wrap = document.createElement('div');
    wrap.id = 'ed-restore';
    wrap.className = 'ed-modal';
    wrap.innerHTML =
      '<div class="ed-modal-card">' +
      '  <div class="ed-modal-k">Progress found</div>' +
      '  <h3>Bring your streak across?</h3>' +
      '  <p>There is a progress.json in Downloads/EnglishDaily from your earlier install. This build is signed with a new key, so it starts empty — the file can put your days, scores and review schedule back.</p>' +
      '  <div class="ed-modal-actions">' +
      '    <button class="btn primary" id="ed-restore-yes">Restore my progress</button>' +
      '    <button class="btn ghost" id="ed-restore-no">Start fresh</button>' +
      '  </div>' +
      '</div>';
    document.body.appendChild(wrap);
    document.getElementById('ed-restore-yes').addEventListener('click', function () {
      try { localStorage.setItem('ed.restore.offered', '1'); } catch (e) {}
      wrap.remove();
      try { native().restoreFromProgressBackup(); } catch (e) { toast('Could not read the backup.'); }
    });
    document.getElementById('ed-restore-no').addEventListener('click', function () {
      try { localStorage.setItem('ed.restore.offered', '1'); } catch (e) {}
      wrap.remove();
    });
  }

  /* ------------------------------------------------------------------ exports */

  window.__EDGemini = {
    viewTranslate: viewTranslate,
    viewPhrases: viewPhrases,
    attachShadow: attachShadow,
    onNativeError: onNativeError,
    stopMic: stopMic,
    nativeRecorder: hasNativeRecorder,
    sentencesIn: sentencesIn,
    search: searchEntries,
    count: function () { return load().length; },
    status: status,
    maybeOfferRestore: maybeOfferRestore
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(maybeOfferRestore, 600); });
  } else {
    setTimeout(maybeOfferRestore, 600);
  }
})();

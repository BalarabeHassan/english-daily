/* English Daily app extras: 5-of-7 streak gate, 2-minute daily drill, spaced repetition across weeks. */
(function () {
  'use strict';

  function ED() { return window.__ED || null; }
  function S() { return ED() ? ED().state : null; }
  function save() {
    if (ED()) ED().saveState();
    try { if (window.__edBackup) window.__edBackup(true); } catch (e) {}
  }
  function esc(s) { return ED().esc(s); }
  function today() { return ED().todayISO(); }
  function localISO(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(iso, n) {
    var p = iso.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    d.setDate(d.getDate() + n);
    return localISO(d);
  }
  function view() { return document.getElementById('view'); }

  /* ------------------------------------------------------------ weeks + streak */

  function currentWeek() {
    var t = today();
    var weeks = ED().allWeeks() || [];
    for (var i = 0; i < weeks.length; i++) {
      var w = weeks[i].w;
      for (var j = 0; j < w.days.length; j++) {
        if (w.days[j].date === t) return weeks[i];
      }
    }
    // not inside a week: use the most recent week that has started
    var best = null;
    weeks.forEach(function (ref) {
      var started = ref.w.days.some(function (d) { return d.date && d.date <= t; });
      if (!started) return;
      if (!best || ref.w.start > best.w.start) best = ref;
    });
    return best || weeks[0] || null;
  }

  function weekStreak(w) {
    if (!w) return 0;
    var st = S();
    return w.days.filter(function (d) { return !!(st.days && st.days[d.id]); }).length;
  }

  /* ------------------------------------------------------------ item bank */

  var bank = null, bankLoading = null;

  function loadBank() {
    if (bank) return Promise.resolve(bank);
    if (bankLoading) return bankLoading;
    var ed = ED();
    bankLoading = (function () {
      return (async function () {
        await ed.getIndex();
        var items = [];
        var refs = ed.allDayRefs();
        for (var i = 0; i < refs.length; i++) {
          var ref = refs[i];
          try {
            var day = await ed.getDay(ref.d.file);
            (day.expressions || []).forEach(function (x) {
              items.push({ id: x.id, kind: 'expr', en: x.en, ar: x.ar, ex: x.example, dayId: day.id, date: day.date, weekId: ref.w.id, audio: x.audio });
            });
            (day.vocab || []).forEach(function (v) {
              items.push({ id: v.id, kind: 'word', en: v.word, ar: v.ar, ex: v.example, dayId: day.id, date: day.date, weekId: ref.w.id });
            });
          } catch (e) { /* a day that failed to load simply stays out of the bank */ }
        }
        bank = items;
        return items;
      })();
    })();
    return bankLoading;
  }

  function srsMap() { var st = S(); st.srs = st.srs || {}; return st.srs; }

  function dueList(items) {
    var t = today(), st = S(), map = srsMap();
    return items.filter(function (it) {
      if (!it.date || it.date > t) return false;
      if (!(st.days && st.days[it.dayId])) return false;
      var r = map[it.id];
      return !r || !r.due || r.due <= t;
    }).sort(function (a, b) {
      var ra = map[a.id], rb = map[b.id];
      var da = ra && ra.due ? ra.due : a.date;
      var db = rb && rb.due ? rb.due : b.date;
      return da < db ? -1 : da > db ? 1 : 0;
    });
  }

  function updateSrs(id, grade) {
    var map = srsMap();
    var r = map[id] || { reps: 0, interval: 1, ease: 2.5, due: today() };
    if (grade === 0) {
      r.interval = 1;
      r.ease = Math.max(1.3, (r.ease || 2.5) - 0.2);
    } else {
      var factor = grade === 2 ? Math.max(1.6, (r.ease || 2.5) * 1.35) : Math.max(1.5, r.ease || 2.5);
      r.interval = Math.max(2, Math.round((r.interval || 1) * factor));
      r.ease = Math.min(3.2, (r.ease || 2.5) + (grade === 2 ? 0.08 : 0.02));
      r.reps = (r.reps || 0) + 1;
    }
    r.due = addDays(today(), r.interval);
    r.last = today();
    map[id] = r;
    save();
  }

  /* ------------------------------------------------------------ home block */

  function homeBlock() {
    var done = !!(S().drill && S().drill[today()]);
    var wk = currentWeek();
    var streak = weekStreak(wk && wk.w);
    return '' +
      '<div class="sec-head"><h2>Today\'s work</h2><span class="sub">2 minutes</span></div>' +
      '<div class="edx-grid">' +
      '  <a class="edx-tile accent" href="#/drill">' +
      '    <span class="edx-k">Daily drill</span>' +
      '    <strong>' + (done ? 'Done today \u2713' : 'Listen \u00b7 recall') + '</strong>' +
      '    <span class="edx-sub">' + (done ? 'Tap to run it again' : 'One question, one sentence, one word') + '</span>' +
      '  </a>' +
      '  <a class="edx-tile" href="#/review">' +
      '    <span class="edx-k">Review</span>' +
      '    <strong><span id="edx-due">Checking\u2026</span></strong>' +
      '    <span class="edx-sub">Spaced, from every week</span>' +
      '  </a>' +
      '  <a class="edx-tile" href="#/listening">' +
      '    <span class="edx-k">Listening</span>' +
      '    <strong>Six short clips</strong>' +
      '    <span class="edx-sub">Listen, answer, take the expressions</span>' +
      '  </a>' +
      '  <a class="edx-tile" href="#/translate">' +
      '    <span class="edx-k">Translate</span>' +
      '    <strong>عربي \u2194 English</strong>' +
      '    <span class="edx-sub">Spoken English, Egyptian Arabic, your English checked</span>' +
      '  </a>' +
      '  <div class="edx-tile flat">' +
      '    <span class="edx-k">Streak this week</span>' +
      '    <strong>' + streak + '/7 days</strong>' +
      '    <span class="edx-sub">' + (streak >= 5 ? 'Certificate unlocked \u2713' : (5 - streak) + ' more for the certificate') + '</span>' +
      '  </div>' +
      '</div>';

    loadBank().then(function (items) {
      var el = document.getElementById('edx-due');
      if (!el) return;
      var n = dueList(items).length;
      el.textContent = n === 0 ? 'Nothing due' : n + ' item' + (n === 1 ? '' : 's') + ' due';
    }).catch(function () {});
  }

  /* ------------------------------------------------------------ daily drill */

  async function navFill() {
    try {
      var ed = ED();
      var idx = await ed.getIndex();
      var y = idx.years[0], m = y.months[0];
      var ySel = document.getElementById('nav-year');
      var mSel = document.getElementById('nav-month');
      if (!ySel || !mSel) return;
      ySel.innerHTML = idx.years.map(function (v) {
        return '<option value="' + v.year + '"' + (v.year === y.year ? ' selected' : '') + '>' + ed.esc(v.label) + '</option>';
      }).join('');
      mSel.innerHTML = y.months.map(function (v) {
        return '<option value="' + v.month + '"' + (v.month === m.month ? ' selected' : '') + '>' + ed.esc(v.label) + '</option>';
      }).join('');
      ySel.onchange = function () { location.hash = '#/' + ySel.value + '/' + y.months[0].month; };
      mSel.onchange = function () { location.hash = '#/' + ySel.value + '/' + mSel.value; };
    } catch (e) {}
  }

  function crumbs(txt) {
    return '<div class="crumbs"><a href="#/">Today</a><span class="sep">/</span><span>' + esc(txt) + '</span></div>';
  }

  async function viewDrill() {
    var ed = ED();
    await ed.getIndex();
    var v = view();
    var pick = ed.pickTodayDay();
    if (!pick) { v.innerHTML = '<div class="card">No days yet.</div>'; return; }
    var day = await ed.getDay(pick.d.file);
    navFill();

    var refs = ed.allDayRefs().filter(function (r) { return r.w.id === pick.w.id; });
    var pool = [];
    for (var i = 0; i < refs.length; i++) {
      try {
        var d = await ed.getDay(refs[i].d.file);
        (d.expressions || []).forEach(function (x) { pool.push(x); });
      } catch (e) {}
    }
    var exprs = (day.expressions || []).slice();
    if (!exprs.length) { v.innerHTML = '<div class="card">Today has no expressions yet.</div>'; return; }
    var listen = exprs[0];
    var words = (day.vocab || []).slice();
    var word = words.length ? words[Math.floor(Math.random() * words.length)] : null;

    var distractors = pool.filter(function (x) { return x.en !== listen.en; });
    for (var k = distractors.length - 1; k > 0; k--) {
      var j = Math.floor(Math.random() * (k + 1));
      var tmp = distractors[k]; distractors[k] = distractors[j]; distractors[j] = tmp;
    }
    var options = [listen].concat(distractors.slice(0, 2)).map(function (x) { return x.en; });
    for (var m = options.length - 1; m > 0; m--) {
      var n = Math.floor(Math.random() * (m + 1));
      var t2 = options[m]; options[m] = options[n]; options[n] = t2;
    }

    var listenOk = null;

    v.innerHTML = crumbs('Daily drill') + '' +
      '<header class="day-head"><div class="eyebrow">Daily drill \u00b7 ' + esc(day.dateLabel || '') + '</div>' +
      '<h1>Two minutes</h1><div class="focus">Listen, then recall \u2014 and you are done for today.</div></header>' +

      '<div class="q-card edx-step"><div class="edx-step-k">1 \u00b7 Listen</div>' +
      '<div class="q-text">What did you hear?</div>' +
      '<div class="q-audio"><button class="btn" id="drill-play">\u25b6 Play</button>' +
      '<button class="btn ghost sm" id="drill-play-slow">Slow</button></div>' +
      '<div class="opts" id="drill-opts">' +
      options.map(function (o, idx) {
        return '<button class="opt" data-en="' + esc(o) + '"><span class="k">' + 'ABC'[idx] + '</span><span>' + esc(o) + '</span></button>';
      }).join('') +
      '</div></div>' +

      (word ?
        '<div class="q-card edx-step"><div class="edx-step-k">2 \u00b7 Recall</div>' +
        '<div class="q-text">What is the English for \u201c' + esc(word.ar) + '\u201d?</div>' +
        '<div class="edx-recall"><input id="drill-in" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="type the word" />' +
        '<button class="btn" id="drill-check">Check</button></div>' +
        '<div class="heard" id="drill-recall-out"></div></div>' : '') +

      '<div class="q-card edx-step edx-finish">' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between">' +
      '<div><strong>Finish</strong><div class="hint">Your score goes into today\'s record.</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="drill-done">Finish drill</button>' +
      '<a class="btn ghost" href="#/review">Review instead</a></div></div></div>';

    var playBtn = document.getElementById('drill-play');
    playBtn.onclick = function () { ed.playSrc(listen.audio && listen.audio.normal, playBtn, listen.en + '. ' + listen.example, 0.95); };
    document.getElementById('drill-play-slow').onclick = function () {
      ed.playSrc(listen.audio && listen.audio.slow, document.getElementById('drill-play-slow'), listen.en, 0.6);
    };

    Array.prototype.forEach.call(document.querySelectorAll('#drill-opts .opt'), function (b) {
      b.onclick = function () {
        if (listenOk !== null) return;
        var picked = b.dataset.en;
        listenOk = picked === listen.en;
        Array.prototype.forEach.call(document.querySelectorAll('#drill-opts .opt'), function (x) {
          x.disabled = true;
          if (x.dataset.en === listen.en) x.classList.add('right');
          else if (x === b) x.classList.add('wrong');
        });
      };
    });

    var recallOk = null;
    if (word) {
      var check = function () {
        var input = document.getElementById('drill-in');
        var out = document.getElementById('drill-recall-out');
        var got = input.value || '';
        recallOk = ed.norm(got) === ed.norm(word.word);
        out.innerHTML = recallOk
          ? '<div class="score-chip good">Correct \u00b7 ' + esc(word.word) + '</div>'
          : '<div class="score-chip bad">It is \u201c' + esc(word.word) + '\u201d \u00b7 ' + esc(word.ar) + '</div>' +
            '<div class="hint" style="margin-top:6px">' + esc(word.example) + '</div>';
      };
      document.getElementById('drill-check').onclick = check;
      document.getElementById('drill-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') check(); });
    }

    document.getElementById('drill-done').onclick = function () {
      var parts = [listenOk ? 1 : 0, recallOk ? 1 : 0];
      var score = Math.round((parts[0] + parts[1]) / parts.length * 100);
      var st = S();
      st.drill = st.drill || {};
      st.drill[today()] = { at: new Date().toISOString(), score: score, listen: !!listenOk, recall: !!recallOk, dayId: day.id };
      save();
      ed.toast('Drill saved \u00b7 ' + score + '%');
      v.innerHTML = crumbs('Daily drill') +
        '<div class="q-card result" style="text-align:center">' +
        '<div class="score-chip ' + (score >= 60 ? 'good' : 'mid') + '" style="font-size:18px">' + score + '%</div>' +
        '<h2 style="margin:14px 0 6px">Drill done</h2>' +
        '<p class="hint">Listen ' + (listenOk ? '\u2713' : '\u2014') +
        ' \u00b7 Recall ' + (recallOk ? '\u2713' : '\u2014') + '</p>' +
        '<div style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">' +
        '<a class="btn primary" href="#/review">Review due items</a>' +
        '<a class="btn" href="#/">Back to today</a></div></div>';
    };
  }

  /* ------------------------------------------------------------ spaced review */

  async function viewReview() {
    var ed = ED();
    var items = await loadBank();
    navFill();
    var v = view();
    var due = dueList(items);
    if (!due.length) {
      v.innerHTML = crumbs('Review') +
        '<div class="q-card" style="text-align:center"><h2 style="margin-bottom:8px">Nothing due right now</h2>' +
        '<p class="hint" style="max-width:44ch;margin:0 auto">Everything you have studied is scheduled for later. Finish a day and its six items land here tomorrow.</p>' +
        '<div style="margin-top:16px"><a class="btn" href="#/">Back to today</a></div></div>';
      return;
    }

    var queue = due.slice(0, 12);
    var i = 0, graded = 0;

    function step() {
      if (i >= queue.length) {
        v.innerHTML = crumbs('Review') +
          '<div class="q-card result" style="text-align:center"><h2>Review done</h2>' +
          '<p class="hint">' + graded + ' item' + (graded === 1 ? '' : 's') + ' reviewed. They come back when they are due again.</p>' +
          '<div style="margin-top:16px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">' +
          '<a class="btn primary" href="#/">Back to today</a>' +
          '<a class="btn ghost" href="#/drill">Daily drill</a></div></div>';
        return;
      }
      var it = queue[i];
      v.innerHTML = crumbs('Review') +
        '<div class="q-top"><span>Item ' + (i + 1) + ' of ' + queue.length + '</span><span>' + (it.kind === 'expr' ? 'expression' : 'word') + '</span></div>' +
        '<div class="progress" style="margin-bottom:16px"><i style="width:' + Math.round((i / queue.length) * 100) + '%"></i></div>' +
        '<div class="q-card" style="text-align:center">' +
        '<div style="font-size:26px;font-weight:700;letter-spacing:-.02em;margin:6px 0 4px">' + esc(it.en) + '</div>' +
        '<div class="hint" id="rv-answer" hidden style="margin-top:10px">' +
        '<div style="font-size:20px;color:#e8eefb">' + esc(it.ar) + '</div>' +
        '<div class="hint" style="margin-top:8px">' + esc(it.ex) + '</div></div>' +
        '<div style="margin-top:18px"><button class="btn primary" id="rv-show">Show meaning</button></div>' +
        '<div id="rv-grades" style="margin-top:18px;display:none;gap:8px;justify-content:center;flex-wrap:wrap">' +
        '<button class="btn sm" data-g="0">Again</button>' +
        '<button class="btn sm primary" data-g="1">Good</button>' +
        '<button class="btn sm" data-g="2">Easy</button></div>' +
        '</div>';

      var show = document.getElementById('rv-show');
      show.onclick = function () {
        document.getElementById('rv-answer').hidden = false;
        document.getElementById('rv-grades').style.display = 'flex';
        show.style.display = 'none';
      };
      Array.prototype.forEach.call(document.querySelectorAll('#rv-grades [data-g]'), function (b) {
        b.onclick = function () {
          updateSrs(it.id, parseInt(b.dataset.g, 10));
          graded++;
          i++;
          step();
        };
      });
    }
    step();
  }

  window.EDX = {
    homeBlock: homeBlock,
    viewDrill: viewDrill,
    viewReview: viewReview,
    weekStreak: weekStreak,
    currentWeek: currentWeek,
    loadBank: loadBank,
    dueList: dueList
  };
})();

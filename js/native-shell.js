/* Native shell chrome: settings entry, one-time hint, and file saves routed to Android Downloads. */
(function () {
  'use strict';
  if (!window.EnglishDailyNative) return;

  function addGear() {
    if (document.getElementById('ed-gear')) return;
    var b = document.createElement('button');
    b.id = 'ed-gear';
    b.type = 'button';
    b.setAttribute('aria-label', 'Settings');
    b.textContent = '\u2699';
    b.style.cssText = 'position:fixed;right:14px;bottom:16px;z-index:9998;width:44px;height:44px;border-radius:50%;' +
      'border:1px solid #2a3a56;background:rgba(15,23,38,.94);color:#c7d4e8;font-size:20px;line-height:1;' +
      'display:grid;place-items:center;box-shadow:0 10px 26px rgba(0,0,0,.5);padding:0';
    b.addEventListener('click', function () {
      try { window.EnglishDailyNative.openSettings(); } catch (e) {}
    });
    document.body.appendChild(b);
  }

  function hint() {
    try {
      if (localStorage.getItem('ed.native.hinted')) return;
      localStorage.setItem('ed.native.hinted', '1');
      var t = document.getElementById('toast');
      if (!t) return;
      var time = '11:00';
      try { time = window.EnglishDailyNative.notificationTime() || time; } catch (e) {}
      setTimeout(function () {
        t.textContent = 'Daily reminder set for ' + time + ' \u2014 tap \u2699 to change it.';
        t.classList.add('show');
        setTimeout(function () { t.classList.remove('show'); }, 4200);
      }, 1400);
    } catch (e) {}
  }

  /* A blob:/data: download becomes a real file in Downloads/EnglishDaily via the bridge. */
  var origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var a = this;
    try {
      var href = a.href || '';
      var isBlob = href.indexOf('blob:') === 0;
      var isData = href.indexOf('data:') === 0;
      if (a.download && (isBlob || isData)) {
        var name = a.download;
        var hand = function (type, dataUrl) {
          var i = String(dataUrl).indexOf(',');
          var b64 = i >= 0 ? String(dataUrl).slice(i + 1) : '';
          window.EnglishDailyNative.saveFile(name, b64, type || 'application/octet-stream');
        };
        if (isData) {
          var head = href.slice(5, href.indexOf(','));
          hand((head.split(';')[0] || '').trim(), href);
        } else {
          fetch(href).then(function (r) { return r.blob(); }).then(function (b) {
            var fr = new FileReader();
            fr.onload = function () { hand(b.type, String(fr.result || '')); };
            fr.readAsDataURL(b);
          }).catch(function () { origClick.call(a); });
        }
        return;
      }
    } catch (e) {}
    return origClick.call(this);
  };


  /* ---- progress backup and restore ---- */
  window.__edBackup = function (silent) {
    try {
      var ls = {};
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        ls[k] = localStorage.getItem(k);
      }
      var st = null;
      try { st = JSON.parse(ls['ed.state.v1'] || 'null'); } catch (e) {}
      var has = !!(st && ((st.days && Object.keys(st.days).length) ||
                          (st.opened && Object.keys(st.opened).length) ||
                          (st.drill && Object.keys(st.drill).length) ||
                          (st.srs && Object.keys(st.srs).length)));
      if (!has && silent) return;              /* never overwrite a good file with an empty state */
      var payload = {
        schema: 1,
        app: 'English Daily',
        package: 'com.hassan.englishdaily',
        exportedAt: new Date().toISOString(),
        localStorage: ls
      };
      window.EnglishDailyNative.writeProgress(JSON.stringify(payload), !!silent);
    } catch (e) {}
  };

  window.__edRestore = function (json) {
    try {
      var p = JSON.parse(json);
      if (!p || !p.localStorage) return false;
      var keys = Object.keys(p.localStorage);
      for (var i = 0; i < keys.length; i++) localStorage.setItem(keys[i], p.localStorage[keys[i]]);
      location.hash = '#/';
      location.reload();
      return true;
    } catch (e) { return false; }
  };

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) window.__edBackup(true);
  });
  window.addEventListener('pagehide', function () { window.__edBackup(true); });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { addGear(); hint(); });
  } else {
    addGear(); hint();
  }
})();

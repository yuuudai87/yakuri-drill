/* ドリル共通のコイン（育成ゲーム「まなび城バトル」で使う）
   ・同じサイト内の localStorage 'kh-coins-v1' にためる。ゲームは開いたときに bank を受け取って 0 にもどす。
   ・ずる防止：同じ教科の同じ問題でコインが出るのは1日1回まで。問題が出てから2秒未満の答えは0コイン。
   ・コイン：正解10、まぐれ正解5、まちがい2。「覚えた」になったら＋20。
   新しい教科（例：生理学）をつなぐ手順
     1) ページの <head> で sfx.js の次に <script src="../coins.js?v=1"></script> を読む
     2) freshQ() の返す物に t0: Date.now() を足し、answer() の最初で q.ta を記録する
     3) record(it, result) の commit() の前で
        window.DrillCoins.earn('教科キー', it.id, result, (s.st.ta || Date.now()) - (s.st.t0 || 0), 覚えたになったか)
        を呼ぶ（教科キーは英字で、ほかの教科と重ならないもの）。 */
(function () {
  var KEY = 'kh-coins-v1';
  var RATE = { good: 10, lucky: 5, again: 2 };
  function day() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function blank() { return { v: 1, bank: 0, total: 0, day: '', paid: {}, log: [] }; }
  function load() {
    try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.v === 1) return o; } catch (e) { /* 無視 */ }
    return blank();
  }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  var tEl = null, tTimer = 0;
  function toast(text) {
    try {
      if (!document.body) return;
      if (!tEl) {
        tEl = document.createElement('div');
        tEl.setAttribute('role', 'status');
        tEl.style.cssText = 'position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);' +
          'background:#c98a00;color:#fff;font:700 14px/1.4 system-ui,sans-serif;padding:7px 14px;border-radius:999px;' +
          'box-shadow:0 4px 14px rgba(0,0,0,.2);z-index:99999;pointer-events:none;opacity:0;transition:opacity .2s';
        document.body.appendChild(tEl);
      }
      tEl.textContent = text;
      tEl.style.opacity = '1';
      clearTimeout(tTimer);
      tTimer = setTimeout(function () { tEl.style.opacity = '0'; }, 1600);
    } catch (e) { /* 表示できなくても続ける */ }
  }
  function earn(subj, id, result, ms, mastered) {
    try {
      var o = load(), d = day(), k = subj + ':' + id;
      if (o.day !== d) { o.day = d; o.paid = {}; }
      if (!(ms >= 2000)) return 0;
      var c = 0;
      if (!o.paid[k]) { o.paid[k] = 1; c += RATE[result] || 0; }
      if (mastered) c += 20;
      if (!c) { save(o); return 0; }
      o.bank += c; o.total += c;
      o.log.push({ d: d, s: subj, c: c });
      if (o.log.length > 400) o.log = o.log.slice(-400);
      if (save(o)) toast('+' + c + 'コイン' + (mastered ? '（覚えたボーナス）' : ''));
      return c;
    } catch (e) { return 0; }
  }
  function peek() { return load(); }
  function take(n) { var o = load(); o.bank = Math.max(0, o.bank - n); save(o); }
  function todaySum() { var o = load(), d = day(), n = 0; o.log.forEach(function (x) { if (x.d === d) n += x.c; }); return n; }
  window.DrillCoins = { earn: earn, peek: peek, take: take, todaySum: todaySum, KEY: KEY };
})();

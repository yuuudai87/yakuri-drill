/* 全ドリル共通の小さな直し（LINE版と全教科まとめ版で同じファイル）。
   - 上に「‹ 教科をえらぶ」へ戻るボタン（問題を解いている間は出さない）
   - 答え合わせの色：正解＝緑、自分のまちがい＝赤
   - スマホではキーボードの説明（キー 1〜5 など）を出さない
   各ドリルの index.html の最後で読みこむ。 */
(function () {
  if (window.__drillFix) return; window.__drillFix = 1;
  var MENU_LIFF = '2013101345-3nXZlG1v';
  var inLine = /\bLine\//i.test(navigator.userAgent);
  function menuUrl() {
    if (inLine) return 'https://liff.line.me/' + MENU_LIFF;
    if (/github\.io$/.test(location.hostname)) return '/yakuri-drill/menu/';
    return '../index.html';
  }

  var css = [
    '.opt.right{border-color:var(--ok,#1d8a5a)!important;background:var(--ok-soft,#e2f4ea)!important}',
    '.opt.right .bubble{border-color:var(--ok,#1d8a5a)!important;color:var(--ok,#1d8a5a)!important}',
    '.opt.right .bubble::after{border-color:var(--ok,#1d8a5a)!important}',
    '.opt.wrong{border-color:var(--red)!important;background:var(--red-soft)!important}',
    '.opt.wrong .bubble{background:var(--red)!important;border-color:var(--red)!important;color:#fff!important}',
    '.opt-ex .sym.t{color:var(--ok,#1d8a5a)!important}',
    '.opt-ex .sym.f{color:var(--red)!important}',
    '@media (hover:none){.kbd{display:none!important}}',
    '.dfx-back{display:inline-flex;align-items:center;gap:4px;margin:0 0 6px;padding:8px 2px;min-height:40px;font-size:15px;',
    'color:var(--ink-2,#57636d);text-decoration:none;font-weight:700;-webkit-tap-highlight-color:transparent}',
    '.dfx-back[hidden]{display:none}'
  ].join('\n');
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function setup() {
    try { if (window.parent && window.parent !== window) return; } catch (e) { return; }   // 全教科まとめ版は外側に戻るボタンがある
    var a = document.createElement('a');
    a.className = 'dfx-back'; a.href = menuUrl(); a.textContent = '‹ 教科をえらぶ';
    var main = document.querySelector('main') || document.body.firstElementChild;
    if (main && main.parentNode) main.parentNode.insertBefore(a, main); else document.body.insertBefore(a, document.body.firstChild);
    function sync() {
      var quiz = document.querySelector('.qbar, .quiz-bar, [data-quiz]');
      a.hidden = !!quiz;
    }
    sync();
    try { new MutationObserver(sync).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }
  // 答え合わせのあと、解説が「次へ」ボタンの下にかくれないよう、正解・不正解の行が画面の上のほうに来るまで送る
  var lastV = null;
  function seeVerdict() {
    var v = document.querySelector('.verdict');
    if (!v || v === lastV) { if (!v) lastV = null; return; }
    lastV = v;
    try {
      var r = v.getBoundingClientRect(), vh = window.innerHeight || 600;
      if (r.top > vh * 0.35) window.scrollBy(0, r.top - 64);
    } catch (e) {}
  }
  function watch() { try { new MutationObserver(function () { setTimeout(seeVerdict, 30); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setup(); watch(); }); else { setup(); watch(); }
})();

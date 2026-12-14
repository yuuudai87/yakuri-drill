/* 勉強ドリル 共通の効果音（1回分の結果で鳴らす）
 * 正答率 80%以上 → good、50%未満 → bad、そのあいだは鳴らさない。
 * 音声ファイルを使うときは sfx/ フォルダに置いて、下の FILES にファイル名を書く
 * （例 good: ['good1.mp3']、bad: ['bad1.mp3', 'bad2.mp3']。複数あるとランダム）。
 * 空のまま（または読めないとき）は、ブラウザで作る短い音（ファンファーレ／がっかり音）を鳴らす。
 * good の7つ・bad の4つは ゆう が用意した音（2026-12-15）。
 * オン/オフは localStorage 'drill_sfx_on' に保存（4つのドリルで共通）。 */
(function () {
  var FILES = { good: ['good_seikai.mp3', 'good_resheng.mp3', 'good_haa.mp3', 'good_furuete.mp3', 'good_daijoubu.mp3', 'good_waho.mp3', 'good_usodaro.mp3'], bad: ['bad_benkyo.mp3', 'bad_furuete.mp3', 'bad_kaiji.mp3', 'bad_onara.mp3'] };
  var HIGH = 0.8, LOW = 0.5, KEY = 'drill_sfx_on';
  var base = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^\/]*$/, '') + 'sfx/' : 'sfx/';
  })();
  var ctx = null;
  function ac() {
    try {
      if (!ctx) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { return null; }
    return ctx;
  }
  // iPhone は最初のタップで音を出せる状態にしておく
  function unlock() { ac(); document.removeEventListener('pointerdown', unlock, true); document.removeEventListener('touchend', unlock, true); }
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('touchend', unlock, true);

  function isOn() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
  function setOn(v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} }

  function note(c, t, f0, f1, dur, type, vol) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.linearRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + Math.max(0.03, dur - 0.08));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function synthGood(c) { // パッパッパッ パーン
    var t = c.currentTime + 0.03, n = [523.25, 659.25, 783.99, 1046.5];
    note(c, t, n[0], n[0], 0.12, 'square', 0.12);
    note(c, t + 0.14, n[1], n[1], 0.12, 'square', 0.12);
    note(c, t + 0.28, n[2], n[2], 0.12, 'square', 0.12);
    note(c, t + 0.42, n[3], n[3], 0.55, 'square', 0.13);
    note(c, t + 0.42, n[2], n[2], 0.55, 'triangle', 0.10);
  }
  function synthBad(c) { // ぽわわ〜ん（下がっていく音）
    var t = c.currentTime + 0.03;
    note(c, t, 392, 370, 0.32, 'sawtooth', 0.08);
    note(c, t + 0.36, 370, 349, 0.32, 'sawtooth', 0.08);
    note(c, t + 0.72, 349, 330, 0.32, 'sawtooth', 0.08);
    note(c, t + 1.08, 330, 262, 0.9, 'sawtooth', 0.08);
  }
  function playFile(list, fallback) {
    if (!list.length) { fallback(); return; }
    var i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === list.last) i = (i + 1) % list.length; // 同じ音が2回続かないように
    list.last = i;
    var a = new Audio(base + list[i]);
    var p = a.play();
    if (p && p.catch) p.catch(fallback);
  }
  function result(ok, total) {
    if (!isOn() || !total) return;
    var rate = ok / total, c;
    if (rate >= HIGH) playFile(FILES.good, function () { if ((c = ac())) synthGood(c); });
    else if (rate < LOW) playFile(FILES.bad, function () { if ((c = ac())) synthBad(c); });
  }
  window.DrillSfx = { result: result, isOn: isOn, setOn: setOn, HIGH: HIGH, LOW: LOW };
})();

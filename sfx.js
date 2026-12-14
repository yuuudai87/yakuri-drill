/* 勉強ドリル 共通の効果音（1回分の結果で鳴らす）
 * 正答率 80%以上 → good、50%未満 → bad、そのあいだは鳴らさない。
 * sfx/ フォルダの mp3 を FILES に書くと、その中からランダムに1つ（同じ音が2回続かない）。
 * good の7つ・bad の4つは ゆう が用意した音（2026-12-15）。
 * スマホ（とくに iPhone の LINE 内ブラウザ）で確実に鳴らすため:
 *  - 最初のタップで AudioContext を作って解錠し、mp3 を読みこんでおく（Web Audio で再生）
 *  - iOS 17+ は navigator.audioSession を 'playback' にしてマナーモードでも鳴らす
 *  - 読みこめていない音は <audio> で、それもだめなら合成音で鳴らす
 * オン/オフは localStorage 'drill_sfx_on' に保存（4つのドリルで共通）。 */
(function () {
  var FILES = {
    good: ['good_seikai.mp3', 'good_resheng.mp3', 'good_haa.mp3', 'good_furuete.mp3', 'good_daijoubu.mp3', 'good_waho.mp3', 'good_usodaro.mp3'],
    bad: ['bad_benkyo.mp3', 'bad_furuete.mp3', 'bad_kaiji.mp3', 'bad_onara.mp3']
  };
  var HIGH = 0.8, LOW = 0.5, KEY = 'drill_sfx_on', VER = '3';
  var base = (typeof window.DRILL_SFX_BASE === 'string') ? window.DRILL_SFX_BASE : (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^\/?#]*([?#].*)?$/, '') + 'sfx/' : 'sfx/';
  })();
  var ctx = null, buffers = {}, loading = false, last = {};
  function url(name) { return base + name + '?v=' + VER; }
  function ac() {
    try {
      if (!ctx) {
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
        var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C();
      }
      if (ctx.state !== 'running' && ctx.resume) ctx.resume();
    } catch (e) { return null; }
    return ctx;
  }
  function loadAll() {
    if (loading || !ctx || !window.fetch) return; loading = true;
    FILES.good.concat(FILES.bad).forEach(function (name) {
      fetch(url(name)).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
        .then(function (ab) { return new Promise(function (ok, ng) { var p = ctx.decodeAudioData(ab, ok, ng); if (p && p.then) p.then(ok, ng); }); })
        .then(function (buf) { buffers[name] = buf; }, function () {});
    });
  }
  function unlock() {
    var c = ac(); if (!c) return;
    try { // 無音を1回鳴らして iOS の音を解錠
      var b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);
    } catch (e) {}
    loadAll();
  }
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('touchend', unlock, true);
  document.addEventListener('click', unlock, true);

  function isOn() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
  function setOn(v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} if (v) unlock(); }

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
  function synth(kind) {
    var c = ac(); if (!c) return;
    var t = c.currentTime + 0.03;
    if (kind === 'good') {
      var n = [523.25, 659.25, 783.99, 1046.5];
      note(c, t, n[0], n[0], 0.12, 'square', 0.12); note(c, t + 0.14, n[1], n[1], 0.12, 'square', 0.12);
      note(c, t + 0.28, n[2], n[2], 0.12, 'square', 0.12); note(c, t + 0.42, n[3], n[3], 0.55, 'square', 0.13);
    } else {
      note(c, t, 392, 370, 0.32, 'sawtooth', 0.08); note(c, t + 0.36, 370, 349, 0.32, 'sawtooth', 0.08);
      note(c, t + 0.72, 349, 330, 0.32, 'sawtooth', 0.08); note(c, t + 1.08, 330, 262, 0.9, 'sawtooth', 0.08);
    }
  }
  function pick(kind) {
    var list = FILES[kind]; if (!list.length) return null;
    var i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === last[kind]) i = (i + 1) % list.length; // 同じ音が2回続かないように
    last[kind] = i; return list[i];
  }
  function play(kind) {
    var name = pick(kind), c = ac();
    if (!name) { synth(kind); return; }
    if (c && buffers[name]) {
      try { var s = c.createBufferSource(); s.buffer = buffers[name]; s.connect(c.destination); s.start(0); return; } catch (e) {}
    }
    try {
      var a = new Audio(url(name)); a.setAttribute('playsinline', '');
      var p = a.play(); if (p && p.catch) p.catch(function () { synth(kind); });
    } catch (e) { synth(kind); }
  }
  function result(ok, total) {
    if (!isOn() || !total) return;
    var rate = ok / total;
    if (rate >= HIGH) play('good'); else if (rate < LOW) play('bad');
  }
  window.DrillSfx = { result: result, isOn: isOn, setOn: setOn, test: play, HIGH: HIGH, LOW: LOW };
})();

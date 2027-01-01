/* 勉強ドリル「教科をえらぶ」画面と、おすすめ勉強スケジュール。
   LINE版（GitHub Pages の menu/）と全教科まとめ版（アーティファクト）で同じものを使う。
   使う側は先に window.DRILL_HOME = { subjects, summaryUrl, href(s), root } を置く。
   - 各ドリルの記録（localStorage の各教科のキー）は読むだけで、書きかえない。
   - スケジュールの設定は、この端末の localStorage 'drill-plan-v1' にだけ保存する（外には送らない）。
   - 問題の数や形式は summary.json（build_summary.py で作る）から読む。 */
(function () {
  'use strict';
  var H = window.DRILL_HOME || {};
  var SUBJ = H.subjects || [];
  var BY = {}; SUBJ.forEach(function (s) { BY[s.id] = s; });
  var PLAN_KEY = 'drill-plan-v1';
  var DAY = 86400000;
  var WD = ['日', '月', '火', '水', '木', '金', '土'];
  var SEC = { m: 60, t: 15, c: 15, e: 120, s: 60, o: 45, r: 40, d: 30, x: 30 };
  var LV_NAME = ['得意', 'ふつう', '苦手'];
  var LV_WORK = [0.75, 1, 1.35];   // 苦手ほど、覚えるまでに多く解く前提
  var LV_PRI = [0.8, 1, 1.3];      // 苦手ほど、先に時間を回す
  var MIN_OPTS = [0, 15, 30, 45, 60, 90, 120, 150, 180, 240, 300];
  var SUM = null, sumErr = false;

  // ---------- 日付（この端末の日付で数える。?now=2027-01-14 で日付を変えて確かめられる） ----------
  var NOW = Date.now();
  var nq = location.search.match(/[?&]now=([^&]+)/);
  if (nq && !isNaN(Date.parse(decodeURIComponent(nq[1])))) NOW = Date.parse(decodeURIComponent(nq[1]));
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseKey(k) { var p = String(k).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function addDays(k, n) { var d = new Date(parseKey(k) + n * DAY); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function between(a, b) { return Math.round((parseKey(b) - parseKey(a)) / DAY); }
  function dow(k) { return new Date(parseKey(k)).getUTCDay(); }
  function md(k) { var p = k.split('-'); return (+p[1]) + '/' + (+p[2]) + '（' + WD[dow(k)] + '）'; }
  function today() { return dayKey(new Date(NOW)); }
  function startOfToday() { var d = new Date(NOW); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function r5(x) { return Math.round(x / 5) * 5; }
  function c5(x) { return Math.ceil(x / 5) * 5; }
  function hm(min) { min = Math.round(min); if (min < 60) return min + '分'; if (min >= 600) return Math.round(min / 60) + '時間'; var h = Math.floor(min / 60), m = min % 60; return h + '時間' + (m ? m + '分' : ''); }

  // ---------- 小さな道具 ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(typeof kid === 'string' || typeof kid === 'number' ? document.createTextNode(String(kid)) : kid);
  }
  function readLS(key) { try { var s = localStorage.getItem(key); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  function writeLS(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }

  // ---------- 教科ごとの記録を読む（読むだけ） ----------
  function isPast(s) {
    if (!s.past) return false;
    if (typeof s.past === 'string') return true;
    return NOW >= Date.parse(s.past.from);
  }
  function pastYear(s) { return typeof s.past === 'string' ? s.past : s.past.year; }
  var cache = {};
  function drillState(s) {
    if (!s.key) return null;
    if (cache['st:' + s.id] !== undefined) return cache['st:' + s.id];
    var st = readLS(s.key);
    st = st && typeof st === 'object' ? st : null;
    cache['st:' + s.id] = st;
    return st;
  }
  function examOf(s, plan) {
    var p = plan && plan.subj && plan.subj[s.id];
    if (p && p.date) return p.date;
    var st = drillState(s);
    if (st && st.settings && /^\d{4}-\d\d-\d\d$/.test(st.settings.testDate || '')) return st.settings.testDate;
    return s.exam || null;
  }
  function stats(s) {
    if (cache['sx:' + s.id] !== undefined) return cache['sx:' + s.id];
    var sm = SUM && SUM.subjects && SUM.subjects[s.id];
    if (!sm || !s.key) { cache['sx:' + s.id] = null; return null; }
    var st = drillState(s) || {};
    var items = st.items || {};
    var td = today(), t0 = startOfToday();
    var x = { n: sm.ids.length, nd: 0, md: 0, sd: 0, okd: 0, due: 0, weak: 0, doneToday: 0, last: 0, wSec: 0, fSec: 0, uCnt: 0, uSec: 0 };
    for (var i = 0; i < sm.ids.length; i++) {
      var rec = items[sm.ids[i]];
      var sec = SEC[sm.t.charAt(i)] || 30;
      var daiji = sm.k.charAt(i) !== 'i';
      if (rec) {
        if (rec.d && rec.d <= td) x.due++;
        if ((+rec.t || 0) >= t0) x.doneToday++;
        if ((+rec.t || 0) > x.last) x.last = +rec.t;
        if (rec.w > 0 && (+rec.s || 0) < 3) x.weak++;   // まちがえて、まだ覚えていない問題（ドリルの「苦手だけ」と同じ）
      }
      if (!daiji) continue;
      x.nd++;
      var s3 = rec ? Math.min(3, +rec.s || 0) : 0;
      if (rec) { x.sd++; if (rec.r === 1) x.okd++; }
      if (s3 >= 3) { x.md++; continue; }
      x.wSec += (3 - s3) * sec;
      x.uCnt++; x.uSec += sec;
      if (!rec || rec.r !== 1) x.fSec += sec;
    }
    x.acc = x.sd ? x.okd / x.sd : null;
    x.avgSec = x.uCnt ? x.uSec / x.uCnt : 40;
    cache['sx:' + s.id] = x;
    return x;
  }
  function autoLv(x) {
    if (!x || x.sd < 20 || x.acc === null) return 1;
    if (x.acc < 0.6) return 2;
    if (x.acc >= 0.85) return 0;
    return 1;
  }

  // ---------- スケジュール ----------
  function loadPlan() {
    var p = readLS(PLAN_KEY);
    if (!p || typeof p !== 'object' || !Array.isArray(p.mins) || p.mins.length !== 7) return null;
    p.off = p.off && typeof p.off === 'object' ? p.off : {};
    p.subj = p.subj && typeof p.subj === 'object' ? p.subj : {};
    return p;
  }
  function newPlan() { return { v: 1, mins: [120, 60, 60, 60, 60, 60, 120], off: {}, subj: {}, made: today() }; }
  function lvOf(s, plan) {
    var p = plan.subj[s.id];
    return p && (p.lv === 0 || p.lv === 1 || p.lv === 2) ? p.lv : autoLv(stats(s));
  }
  function planable(s) { return !!(s.key && !isPast(s) && !s.noPlan); }
  function inPlan(s, plan) {
    if (!planable(s)) return false;
    var p = plan.subj[s.id];
    if (p && p.on === false) return false;
    var ex = examOf(s, plan);
    return !!(ex && ex >= today() && stats(s));
  }

  // 1日ずつ、教科ごとの「残りの量 ÷ 試験までの日数」（苦手は多め）に比べて時間を分ける。
  // 残りの量は6時間で頭打ちにして、問題数がとても多い教科だけで毎日がうまらないようにする（試験の近い教科が入る）。
  // 少ない教科も、たまった分が15分になったら入るので、毎日3〜4教科を順番に回す形になる。
  function simulate(plan) {
    var td = today();
    var subs = SUBJ.filter(function (s) { return inPlan(s, plan); }).map(function (s) {
      var x = stats(s), lv = lvOf(s, plan);
      // 目安の量：まだ解いていない・まちがえた「重要」を一通り（解きなおし込みで1.4倍）＋覚えるまでの復習を少し
      var ex = examOf(s, plan);
      var need = (x.fSec * 1.4 + Math.max(0, x.wSec - x.fSec) * 0.35 + x.due * x.avgSec) / 60 * LV_WORK[lv];
      need += Math.min(30, Math.max(0, between(td, ex))) * 3;   // 毎日の復習（1日3分くらい）
      return { s: s, x: x, lv: lv, exam: ex, need: need, rem: need, first: x.fSec * 1.4 / 60 * LV_WORK[lv], got: 0, owe: 0 };
    });
    var last = subs.reduce(function (m, a) { return a.exam > m ? a.exam : m; }, td);
    var days = [];
    var span = Math.min(between(td, last), 120);
    for (var d = 0; d <= span; d++) {
      var key = addDays(td, d);
      var off = !!plan.off[key];
      var full = off ? 0 : (+plan.mins[dow(key)] || 0);
      var cap = full;
      var items = [];
      var examsToday = subs.filter(function (a) { return a.exam === key; });
      if (cap > 0) {
        // 試験の当日：朝に短く見直す
        examsToday.forEach(function (a) {
          if (cap < 10) return;
          var m = Math.min(examsToday.length > 1 ? 10 : 20, cap);
          items.push({ a: a, min: m, kind: 'last' });
          cap -= m;
        });
        var act = subs.filter(function (a) { return a.exam > key; });
        // 試験の前日：その教科を先に（残りが少なくても見直しに使う）
        var eves = act.filter(function (a) { return between(key, a.exam) === 1; });
        var eveBudget = Math.min(cap, Math.max(30 * eves.length, r5(full * 0.5)));
        eves.forEach(function (a, i) {
          if (cap < 10) return;
          var m = Math.floor(eveBudget / eves.length / 5) * 5;
          m = Math.min(Math.max(m, 10), cap);
          items.push({ a: a, min: m, kind: 'eve' });
          a.rem = Math.max(0, a.rem - m); a.got += m; a.owe = 0;
          cap -= m;
        });
        var pool = act.filter(function (a) { return between(key, a.exam) > 1 && a.rem > 2; });
        var tot = 0;
        pool.forEach(function (a) { var dl = between(key, a.exam); a.p = LV_PRI[a.lv] * Math.min(a.rem, 360) / dl * (1 + 10 / dl); tot += a.p; });
        pool.forEach(function (a) { a.owe += cap * a.p / (tot || 1); });
        pool.sort(function (p, q) { return q.owe - p.owe; });
        var slots = (full > 60 ? 4 : 3) - items.filter(function (it) { return it.kind !== 'last'; }).length;
        for (var i = 0; i < pool.length && cap >= 10 && slots > 0; i++) {
          var a = pool[i];
          var give = Math.max(15, r5(a.owe));
          give = Math.min(give, cap, c5(a.rem));
          if (give < 10) continue;
          give -= give % 5;
          items.push({ a: a, min: give, kind: 'drill' });
          a.owe -= give; a.rem = Math.max(0, a.rem - give); a.got += give;
          cap -= give; slots--;
        }
        // あまった時間は、残りの多い教科に足す
        if (cap >= 5) {
          items.filter(function (it) { return it.kind !== 'last'; }).sort(function (p, q) { return q.a.rem - p.a.rem; }).forEach(function (it) {
            var g = Math.min(cap, c5(it.a.rem)); g -= g % 5;
            if (g < 5) return;
            it.min += g; it.a.rem = Math.max(0, it.a.rem - g); it.a.got += g; it.a.owe -= g; cap -= g;
          });
        }
      }
      items.forEach(function (it) { it.q = it.kind === 'last' ? 0 : Math.max(5, r5(it.min * 60 / it.a.x.avgSec)); });
      days.push({ key: key, off: off, cap: full, items: items, exams: examsToday });
    }
    var need = 0, got = 0;
    subs.forEach(function (a) { need += a.need; got += a.got; a.cover = a.need > 0 ? Math.min(1, a.got / a.need) : 1; });
    return { subs: subs, days: days, need: need, got: got };
  }

  // ---------- 表示 ----------
  var root = null;
  function el(id) { return document.getElementById(id); }
  function hrefOf(s) { return H.href ? H.href(s) : '#'; }
  function dot(s) { return h('span', { class: 'dh-dot', style: '--c:' + s.color, 'aria-hidden': 'true' }, s.mark); }
  function chipDays(ex) {
    var dl = between(today(), ex);
    var txt = dl === 0 ? '今日が試験' : dl === 1 ? '明日が試験' : 'あと' + dl + '日';
    return h('span', { class: 'dh-chip' + (dl <= 3 ? ' hot' : dl <= 10 ? ' warm' : '') }, txt + '・' + md(ex));
  }
  function bar(p, color) {
    return h('span', { class: 'dh-bar', role: 'img', 'aria-label': '覚えた ' + Math.round(p * 100) + '%' },
      h('i', { style: 'width:' + Math.round(p * 100) + '%;background:' + (color || 'var(--dh-acc)') }));
  }
  function subjCard(s, plan) {
    var x = stats(s), ex = examOf(s, plan);
    var meta = [];
    if (ex && !isPast(s)) meta.push(chipDays(ex));
    if (x) {
      meta.push(h('span', { class: 'dh-m' }, '覚えた ' + Math.round(x.nd ? x.md / x.nd * 100 : 0) + '%'));
      if (x.due) meta.push(h('span', { class: 'dh-m' }, '復習 ' + x.due + '問'));
      if (x.doneToday) meta.push(h('span', { class: 'dh-m ok' }, '今日 ' + x.doneToday + '問'));
    }
    return h('li', null, h('a', { class: 'dh-card', href: hrefOf(s), style: '--c:' + s.color },
      dot(s),
      h('span', { class: 'dh-txt' },
        h('span', { class: 'dh-name' }, s.name),
        s.sub ? h('span', { class: 'dh-sub' }, s.sub) : null,
        meta.length ? h('span', { class: 'dh-meta' }, meta) : null,
        x ? bar(x.nd ? x.md / x.nd : 0, s.color) : null),
      h('span', { class: 'dh-arrow', 'aria-hidden': 'true' }, '›')));
  }

  // 今日の分を、各ドリルが読めるように残す（ドリルの「今日の勉強」の問題数になる）
  function saveToday(d0) {
    var q = {};
    if (d0 && !d0.off) d0.items.forEach(function (it) { if (it.kind !== 'last' && it.a.s.key) q[it.a.s.key] = it.q; });
    writeLS('drill-plan-today', { date: today(), q: q });
  }

  // 「今日の1枚」：今日やる教科と問題数、大きな開始ボタン。スケジュールを作っていなければ、ふつうの時間（平日1時間・土日2時間）で出す
  function todayBox(plan, big) {
    var auto = !plan;
    plan = plan || newPlan();
    var box = h('section', { class: 'dh-today' + (big ? ' big' : '') });
    if (!SUM) { add(box, [h('h2', null, '今日やること'), h('p', { class: 'dh-note' }, sumErr ? '問題の数を読みこめませんでした。通信のよい所で開きなおしてください。' : '読みこみ中…')]); return box; }
    var sim = simulate(plan);
    var d0 = sim.days[0];
    saveToday(d0);
    add(box, h('h2', null, '今日やること ', h('small', null, md(today()) + (d0 && d0.cap ? '・' + hm(d0.cap) : ''))));
    if (!sim.subs.length) add(box, h('p', { class: 'dh-note' }, 'これから試験がある教科がありません。設定で教科と試験の日を確かめてください。'));
    else if (!d0 || d0.off) add(box, h('p', { class: 'dh-note' }, '今日は休みの日にしています。'));
    else if (!d0.items.length) add(box, h('p', { class: 'dh-note' }, '今日の予定はありません。'));
    else {
      // 開始ボタンは、今日の分のうち試験がいちばん近い教科から
      var first = null;
      d0.items.forEach(function (it) { if (it.kind !== 'last' && it.a.x.doneToday < it.q && (!first || it.a.exam < first.a.exam)) first = it; });
      if (!first) first = d0.items.filter(function (it) { return it.kind === 'last'; })[0] || null;
      if (first) {
        var fs = first.a.s, left = first.kind === 'last' ? 0 : Math.max(0, first.q - first.a.x.doneToday);
        add(box, h('a', { class: 'dh-start', href: hrefOf(fs), style: '--c:' + fs.color },
          h('span', { class: 'dh-st1' }, 'はじめる：' + fs.name),
          h('span', { class: 'dh-st2' }, first.kind === 'last' ? '試験の日：まちがいノートと復習を' + first.min + '分' : 'のこり ' + left + '問・約' + Math.max(5, r5(first.min * left / Math.max(1, first.q))) + '分')));
      } else add(box, h('p', { class: 'dh-donebig' }, '今日の分はぜんぶできました'));
      var ul = h('ul', { class: 'dh-todo' });
      d0.items.forEach(function (it) {
        if (it === first) return;   // 開始ボタンと同じ教科は、下の一覧に重ねて出さない
        var s = it.a.s, done = it.a.x.doneToday;
        var fin = it.kind !== 'last' && done >= it.q;
        ul.appendChild(h('li', { class: fin ? 'fin' : '' },
          h('a', { href: hrefOf(s), style: '--c:' + s.color },
            dot(s),
            h('span', { class: 'dh-txt' },
              h('span', { class: 'dh-name' }, s.name, fin ? h('span', { class: 'dh-done' }, ' ✓ できた') : null),
              h('span', { class: 'dh-sub' }, it.kind === 'last'
                ? '試験の日：まちがいノートと復習を' + it.min + '分'
                : (it.kind === 'eve' ? '明日が試験：' : '') + (done ? done + ' / ' : '') + it.q + '問・約' + it.min + '分')),
            h('span', { class: 'dh-go' }, fin ? '✓' : '開く'))));
      });
      add(box, ul);
    }
    add(box, h('p', { class: 'dh-links' },
      auto ? h('a', { class: 'dh-link', href: '#plan-edit' }, '使える時間・苦手を入れる ›') : (big ? null : h('a', { class: 'dh-link', href: '#plan' }, 'スケジュール全体 ›')),
      auto ? null : h('a', { class: 'dh-link', href: '#plan-edit' }, '設定を変える ›')));
    if (auto) add(box, h('p', { class: 'dh-small' }, 'いまは平日1時間・土日2時間で計算しています。'));
    return box;
  }


  // 「今日の復習（全教科）」：まちがえた問題を、試験の近い教科から順に1教科20問まで続けて解く
  function reviewList(plan) {
    var td = today();
    var list = SUBJ.filter(function (s) { return !isPast(s) && s.key; }).map(function (s) {
      var x = stats(s); return { s: s, n: x ? Math.min(20, x.weak) : 0, ex: examOf(s, plan) || '9999' };
    }).filter(function (a) { return a.n > 0 && (a.ex === '9999' || a.ex >= td); });
    list.sort(function (a, b) { return a.ex < b.ex ? -1 : a.ex > b.ex ? 1 : SUBJ.indexOf(a.s) - SUBJ.indexOf(b.s); });
    return list;
  }
  function startReview(list) {
    var menu = hrefOf(list[0].s).charAt(0) === '#' ? '#' : location.href.split('#')[0];
    writeLS('drill-review-chain', { t: Date.now(), i: 0, menu: menu,
      list: list.map(function (a) { return { key: a.s.key, href: hrefOf(a.s), name: a.s.short || a.s.name, n: a.n }; }) });
    var href = hrefOf(list[0].s);
    if (href.charAt(0) === '#') location.hash = href.slice(1); else location.href = href;
  }
  function reviewBox(plan) {
    if (!SUM) return null;
    var list = reviewList(plan);
    var total = 0; list.forEach(function (a) { total += a.n; });
    var box = h('section', { class: 'dh-rev' });
    add(box, h('h2', null, '今日の復習（全教科）'));
    if (!list.length) { add(box, h('p', { class: 'dh-note' }, 'まちがえたままの問題はありません。')); return box; }
    add(box, h('p', { class: 'dh-note' }, list.map(function (a) { return (a.s.short || a.s.name) + ' ' + a.n; }).join('・') + '問'));
    add(box, h('button', { type: 'button', class: 'dh-btn primary', onclick: function () { startReview(list); } }, 'まちがえた ' + total + '問を解く'));
    return box;
  }

  function tile(s, plan, ex) {
    var x = stats(s);
    var meta = '';
    if (x) {
      var p = Math.round(x.nd ? x.md / x.nd * 100 : 0);
      meta = x.doneToday ? '今日 ' + x.doneToday + '問' : x.due ? '復習 ' + x.due + '問' : '覚えた ' + p + '%';
    } else if (s.sub) meta = s.sub;
    return h('li', null, h('a', { class: 'dh-tile', href: hrefOf(s), style: '--c:' + s.color },
      dot(s),
      h('span', { class: 'dh-txt' },
        ex ? dayLine(ex) : null,
        h('span', { class: 'dh-tn' }, s.short || s.name),
        meta ? h('span', { class: 'dh-tm' + (x && x.doneToday ? ' ok' : '') }, meta) : null,
        x ? bar(x.nd ? x.md / x.nd : 0, s.color) : null)));
  }
  function dayLine(ex) {
    var dl = between(today(), ex);
    var txt = dl === 0 ? '今日が試験' : dl === 1 ? '明日が試験' : 'あと' + dl + '日';
    var p = ex.split('-');
    return h('span', { class: 'dh-td' + (dl <= 3 ? ' hot' : dl <= 10 ? ' warm' : '') }, (+p[1]) + '/' + (+p[2]) + '・' + txt);
  }

  function renderHome() {
    var plan = loadPlan();
    var td = today();
    var list = SUBJ.filter(function (s) { return !isPast(s); });
    var withExam = list.filter(function (s) { var e = examOf(s, plan); return e && e >= td; });
    var others = list.filter(function (s) { return withExam.indexOf(s) < 0; });
    withExam.sort(function (a, b) { var x = examOf(a, plan), y = examOf(b, plan); return x < y ? -1 : x > y ? 1 : SUBJ.indexOf(a) - SUBJ.indexOf(b); });
    var past = SUBJ.filter(isPast);

    var out = [h('h1', null, '勉強ドリル'), todayBox(plan, false)];
    var rvb = reviewBox(plan); if (rvb) out.push(rvb);
    if (withExam.length) {
      out.push(h('h2', { class: 'dh-h' }, '試験が近い順'));
      out.push(h('ul', { class: 'dh-grid' }, withExam.map(function (s) { return tile(s, plan, examOf(s, plan)); })));
    }
    var more = others.map(function (s) { return tile(s, plan); });
    if (past.length) more.push(h('li', null, h('a', { class: 'dh-tile', href: '#past', style: '--c:#6b7680' },
      h('span', { class: 'dh-dot', style: '--c:#6b7680', 'aria-hidden': 'true' }, '過'),
      h('span', { class: 'dh-txt' }, h('span', { class: 'dh-tn' }, '過去の試験'), h('span', { class: 'dh-tm' }, past.length + '教科')))));
    if (more.length) out.push(h('h2', { class: 'dh-h' }, 'そのほか'), h('ul', { class: 'dh-grid' }, more));
    if (H.foot) out.push(h('p', { class: 'dh-foot' }, H.foot));
    return out;
  }

  function renderPast() {
    var past = SUBJ.filter(isPast), years = {};
    past.forEach(function (s) { (years[pastYear(s)] = years[pastYear(s)] || []).push(s); });
    var out = [h('a', { class: 'dh-back', href: '#' }, '‹ 教科をえらぶにもどる'), h('h1', null, '過去の試験'),
      h('p', { class: 'dh-lead' }, '試験が終わった教科です。記録はそのまま残っています。')];
    var ys = Object.keys(years).sort().reverse();
    if (!ys.length) out.push(h('p', { class: 'dh-note' }, 'まだありません。'));
    ys.forEach(function (y) { out.push(h('h2', { class: 'dh-h' }, y + ' 過去'), h('ul', { class: 'dh-list' }, years[y].map(function (s) { return subjCard(s, null); }))); });
    return out;
  }

  var showAllDays = false;
  function renderPlan() {
    var plan = loadPlan();
    if (!plan) { location.replace('#plan-edit'); return renderEdit(); }
    var out = [h('a', { class: 'dh-back', href: '#' }, '‹ 教科をえらぶにもどる'), h('h1', null, '勉強スケジュール')];
    if (!SUM) { out.push(h('p', { class: 'dh-note' }, sumErr ? '問題の数を読みこめませんでした。' : '読みこみ中…')); return out; }
    var sim = simulate(plan);
    out.push(todayBox(plan, true));
    if (sim.subs.length) {
      if (sim.got + 1 < sim.need) {
        out.push(h('p', { class: 'dh-warn' }, '全部の教科の「重要」を一通り解いて復習するには約' + hm(sim.need) + 'かかりますが、予定に入る時間は約' + hm(sim.got) +
          'です。足りない分は、どの教科も同じくらいの割合で減らしています（苦手は多め）。時間を増やすと、見込みが上がります。'));
      }
      // 試験までの見通し
      out.push(h('h2', { class: 'dh-h' }, '試験までの見通し'));
      var rows = sim.subs.slice().sort(function (a, b) { return a.exam < b.exam ? -1 : a.exam > b.exam ? 1 : 0; });
      out.push(h('ul', { class: 'dh-fc' }, rows.map(function (a) {
        var x = a.x, p = x.nd ? x.md / x.nd : 0;
        var cov = Math.round(a.cover * 100);
        var firstOk = a.got + 0.5 >= a.first;
        return h('li', { style: '--c:' + a.s.color },
          h('div', { class: 'dh-fct' }, dot(a.s), h('b', null, a.s.name), chipDays(a.exam), h('span', { class: 'dh-lv lv' + a.lv }, LV_NAME[a.lv])),
          h('div', { class: 'dh-fcs' }, '重要 ' + x.nd + '問のうち 覚えた ' + x.md + '問・まだ解いていない ' + (x.nd - x.sd) + '問' +
            (x.acc !== null ? '・正答率 ' + Math.round(x.acc * 100) + '%' : '')),
          bar(p, a.s.color),
          h('div', { class: 'dh-fcs' }, 'この予定だと：' + (cov >= 100 ? '試験までに「重要」を一通り解いて、復習までできる見込み' :
            firstOk ? '「重要」を一通り解き終わる見込み（復習は一部）' : '「重要」の約' + Math.round(Math.min(1, a.got / (a.first || 1)) * 100) + '%まで一通り解ける見込み') + '・合計 ' + hm(a.got)));
      })));
      // 毎日の予定
      out.push(h('h2', { class: 'dh-h' }, '毎日の予定'));
      var dl = h('ul', { class: 'dh-days' });
      var lim = showAllDays ? sim.days.length : Math.min(sim.days.length, 8);
      sim.days.slice(0, lim).forEach(function (d) {
        var head = h('div', { class: 'dh-dh' }, h('b', null, d.key === today() ? '今日 ' + md(d.key) : md(d.key)),
          h('span', null, d.off ? '休み' : hm(d.cap)),
          h('button', { type: 'button', class: 'dh-mini', 'aria-pressed': d.off ? 'true' : 'false', onclick: function () {
            var p = loadPlan(); if (p.off[d.key]) delete p.off[d.key]; else p.off[d.key] = 1; writeLS(PLAN_KEY, p); rerender();
          } }, d.off ? '休みをやめる' : 'この日は休み'));
        var body = h('div', { class: 'dh-di' });
        d.exams.forEach(function (a) { add(body, h('span', { class: 'dh-ex', style: '--c:' + a.s.color }, a.s.name + 'の試験')); });
        d.items.forEach(function (it) {
          if (it.kind === 'last') { add(body, h('span', { class: 'dh-pill', style: '--c:' + it.a.s.color }, it.a.s.name + ' 見直し' + it.min + '分')); return; }
          add(body, h('span', { class: 'dh-pill', style: '--c:' + it.a.s.color }, it.a.s.name + (it.kind === 'eve' ? '（明日が試験）' : '') + ' ' + it.q + '問・' + it.min + '分'));
        });
        if (!d.items.length && !d.off && !d.exams.length) add(body, h('span', { class: 'dh-note' }, d.cap ? 'やることはありません' : '時間が0分の曜日です'));
        dl.appendChild(h('li', { class: d.off ? 'off' : '' }, head, body));
      });
      out.push(dl);
      if (sim.days.length > 8) out.push(h('button', { type: 'button', class: 'dh-btn', onclick: function () { showAllDays = !showAllDays; rerender(); } },
        showAllDays ? '最初の8日だけにする' : '最後の試験まで全部見る（' + sim.days.length + '日）'));
    }
    out.push(h('div', { class: 'dh-row' }, h('a', { class: 'dh-btn primary', href: '#plan-edit' }, '設定を変える')));
    out.push(h('p', { class: 'dh-foot' }, '予定はドリルの記録から毎日作りなおします。問題を解くほど、残りの量に合わせて変わります。設定はこの端末だけに保存され、ほかの人には見えません。'));
    return out;
  }

  function renderEdit() {
    var cur = loadPlan(), fresh = !cur;
    var p = cur || newPlan();
    var out = [h('a', { class: 'dh-back', href: fresh ? '#' : '#plan' }, fresh ? '‹ 教科をえらぶにもどる' : '‹ スケジュールにもどる'),
      h('h1', null, fresh ? 'スケジュールを作る' : 'スケジュールの設定'),
      h('p', { class: 'dh-lead' }, '使える時間と、教科ごとの得意・苦手を決めると、毎日の予定ができます。あとからいつでも変えられます。')];
    var form = h('form', { class: 'dh-form', onsubmit: function (e) { e.preventDefault(); save(); } });
    // 1. 時間
    var mins = h('div', { class: 'dh-mins' });
    [1, 2, 3, 4, 5, 6, 0].forEach(function (wd) {
      var sel = h('select', { name: 'm' + wd, 'aria-label': WD[wd] + '曜日に使える時間' });
      MIN_OPTS.forEach(function (m) { sel.appendChild(h('option', { value: m, selected: +p.mins[wd] === m }, m ? hm(m) : 'しない')); });
      if (MIN_OPTS.indexOf(+p.mins[wd]) < 0) sel.appendChild(h('option', { value: p.mins[wd], selected: true }, hm(+p.mins[wd])));
      mins.appendChild(h('label', { class: wd === 0 || wd === 6 ? 'we' : '' }, h('span', null, WD[wd]), sel));
    });
    add(form, [h('h2', { class: 'dh-h' }, '1. 1日に使える時間'), h('p', { class: 'dh-note' }, 'バイトや授業のある曜日は短めにしてください。特定の日だけ休むときは、予定の一覧で「この日は休み」を押します。'), mins]);
    // 2. 教科
    add(form, h('h2', { class: 'dh-h' }, '2. 教科と、得意・苦手'));
    add(form, h('p', { class: 'dh-note' }, '苦手にした教科は、時間を多めに入れます。20問以上解いた教科は、正答率から最初の選択を決めています。'));
    var list = h('div', { class: 'dh-subj' });
    var rows = [];
    SUBJ.filter(planable).sort(function (a, b) {
      var x = examOf(a, p) || '9', y = examOf(b, p) || '9';
      return x < y ? -1 : x > y ? 1 : SUBJ.indexOf(a) - SUBJ.indexOf(b);
    }).forEach(function (s) {
      var x = stats(s), ps = p.subj[s.id] || {};
      var on = ps.on !== false;
      var lv = ps.lv === 0 || ps.lv === 1 || ps.lv === 2 ? ps.lv : autoLv(x);
      var auto = !(ps.lv === 0 || ps.lv === 1 || ps.lv === 2);
      var ex = examOf(s, p) || '';
      var cb = h('input', { type: 'checkbox', checked: on, 'aria-label': s.name + 'を予定に入れる' });
      var segBtns = LV_NAME.map(function (nm, i) {
        return h('button', { type: 'button', 'aria-pressed': i === lv ? 'true' : 'false', onclick: function () {
          lv = i; auto = false; segBtns.forEach(function (b, j) { b.setAttribute('aria-pressed', j === i ? 'true' : 'false'); });
          hint.textContent = hintText();
        } }, nm);
      });
      var date = h('input', { type: 'date', value: ex, min: today(), 'aria-label': s.name + 'の試験の日' });
      function hintText() {
        if (!(x && x.acc !== null && x.sd)) return 'まだ記録がありません';
        return '正答率 ' + Math.round(x.acc * 100) + '%（' + x.sd + '問解いた）' + (auto && x.sd >= 20 ? '・正答率から自動で選択' : '');
      }
      var hint = h('span', { class: 'dh-hint' }, hintText());
      var defEx = examOf(s, null) || '';
      rows.push({ s: s, get: function () { return { on: cb.checked, lv: auto ? undefined : lv, date: date.value && date.value !== defEx ? date.value : '' }; } });
      list.appendChild(h('div', { class: 'dh-srow', style: '--c:' + s.color },
        h('label', { class: 'dh-sn' }, cb, dot(s), h('b', null, s.name)),
        h('div', { class: 'dh-seg', role: 'group', 'aria-label': s.name + 'の得意・苦手' }, segBtns),
        h('label', { class: 'dh-date' }, h('span', null, '試験の日'), date),
        hint));
    });
    add(form, list);
    add(form, h('p', { class: 'dh-note' }, '試験の日は、各ドリルの設定やカレンダーの日を最初に入れています。変わったら直してください（ここで直しても、ドリルの中の設定は変わりません）。'));
    add(form, h('div', { class: 'dh-row' }, h('button', { type: 'submit', class: 'dh-btn primary' }, fresh ? 'この内容で作る' : '保存する'),
      fresh ? null : h('button', { type: 'button', class: 'dh-btn danger', onclick: function () {
        if (!confirm('スケジュールの設定を消しますか？ドリルの記録は消えません。')) return;
        try { localStorage.removeItem(PLAN_KEY); } catch (e) {}
        location.hash = '';
      } }, '設定を消す')));
    out.push(form);
    function save() {
      var np = cur ? JSON.parse(JSON.stringify(cur)) : newPlan();
      [0, 1, 2, 3, 4, 5, 6].forEach(function (wd) { np.mins[wd] = +form.elements['m' + wd].value || 0; });
      np.subj = {};
      rows.forEach(function (r) {
        var v = r.get(), o = {};
        if (!v.on) o.on = false;
        if (v.lv !== undefined) o.lv = v.lv;
        if (v.date) o.date = v.date;
        if (Object.keys(o).length) np.subj[r.s.id] = o;
      });
      np.saved = Date.now();
      if (!writeLS(PLAN_KEY, np)) { alert('この端末に保存できませんでした。'); return; }
      location.hash = 'plan';
    }
    return out;
  }

  function rerender() { render(); }
  function render() {
    root = root || el(H.root || 'dh-root');
    if (!root) return;
    cache = {};
    var hash = location.hash.replace(/^#/, '');
    var view = hash === 'past' ? renderPast() : hash === 'plan' ? renderPlan() : hash === 'plan-edit' ? renderEdit() : renderHome();
    root.innerHTML = '';
    add(root, view);
    if (render.lastHash !== hash) { window.scrollTo(0, 0); render.lastHash = hash; }
    var t = hash === 'past' ? '過去の試験' : hash === 'plan' ? '勉強スケジュール' : hash === 'plan-edit' ? 'スケジュールの設定' : '教科をえらぶ';
    document.title = t + '｜勉強ドリル';
  }
  render.lastHash = null;

  function loadSummary() {
    if (!H.summaryUrl || !window.fetch) { sumErr = true; render(); return; }
    fetch(H.summaryUrl).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { SUM = j; render(); }, function () { sumErr = true; render(); });
  }

  window.DrillHome = {
    render: render,
    views: ['', 'past', 'plan', 'plan-edit'],
    _test: { simulate: simulate, stats: stats, loadPlan: loadPlan, today: today }
  };
  if (!H.manual) window.addEventListener('hashchange', render);
  // ほかのタブ（ドリル）で記録が変わったら、もどったときに数字を新しくする
  window.addEventListener('pageshow', function (e) { if (e.persisted) render(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && (!H.isOpen || !H.isOpen())) render(); });
  render();
  loadSummary();
})();

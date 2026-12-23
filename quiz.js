// ===========================
// クイズ広場 — 題材のページの画面（genso/・nengo/ など、どの題材でも同じ）
// 題材のデータは topics/<題材>.js（window.QuizTopics）、出題は calc.js（純粋関数）
// ページは <body data-topic="genso"> で題材を選ぶ
// ===========================
(function () {
  'use strict';

  var Calc = window.Calc;
  var TOPIC = window.QuizTopics[document.body.getAttribute('data-topic')];
  var SRC = (window.Constants || {})[TOPIC.sourceKey] || null;
  var CH = Calc.choiceCount(TOPIC) + '択';
  var MARKS = ['ア', 'イ', 'ウ', 'エ'];   // 4択（昭和クイズは 3択）
  // 向きが 1 つで入力できない題材（昭和クイズ）は、「答え方」「向き」の行を出さない（選べるものが無いので）
  var ONLY_CHOICE = TOPIC.kinds.length === 1 && TOPIC.kinds[0].typing === false;
  // どの向きも入力できない題材（国旗クイズ）は、「答え方」の行と「この向きは4択だけです」を出さない
  var NO_TYPING = TOPIC.kinds.every(function (k) { return k.typing === false; });

  // --- ブラウザへの保存（README「ツールを追加するとき」12）。キーは必ず "quiz-hiroba_" で始める ---
  var KEY_PREFIX = 'quiz-hiroba_';
  var store = {
    get: function (name, fallback) {
      try {
        var v = localStorage.getItem(KEY_PREFIX + name);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) { return fallback; }
    },
    set: function (name, value) {
      try { localStorage.setItem(KEY_PREFIX + name, JSON.stringify(value)); } catch (e) { /* 保存できなくても続ける */ }
    },
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // 出題中は出し方（scr-menu）も問題の下に出す。折りたたみは出題に入るときに閉じ（出題中に出し方を変えて出し直すときは開いたまま）、メニューだけのときは開く
  function show(id) {
    var wasPlaying = !$('scr-play').hidden;
    ['scr-menu', 'scr-play', 'scr-result', 'scr-list', 'scr-print'].forEach(function (s) { $(s).hidden = !(s === id || (id === 'scr-play' && s === 'scr-menu')); });
    if (id === 'scr-menu') $('opt-box').open = true;
    else if (!(id === 'scr-play' && wasPlaying)) $('opt-box').open = false;
    document.body.classList.toggle('print-mode', id === 'scr-print');
    document.body.classList.toggle('playing', id === 'scr-play');
    window.scrollTo(0, 0);
  }

  // --- 設定（題材ごと） ---
  var COUNTS = [10, 20, 0];
  function normalizeSettings(s) {
    s = s || {};
    var kind = Calc.kindOf(TOPIC, s.kind);
    return {
      kind: kind.key,
      mode: s.mode === 'typing' ? 'typing' : 'choice',
      filters: Calc.normalizeFilters(TOPIC, s.filters),
      count: COUNTS.indexOf(s.count) >= 0 ? s.count : 10,
      weak: s.weak === true,
    };
  }
  var allSettings = store.get('settings', {}) || {};
  var settings = normalizeSettings(allSettings[TOPIC.id]);
  var records = Calc.normalizeRecords(store.get('records', {}), [TOPIC]);
  function saveSettings() {
    var all = store.get('settings', {}) || {};
    all[TOPIC.id] = settings;
    store.set('settings', all);
  }
  function saveRecords() {
    // ほかの題材の記録は触らない（このページは自分の題材だけを読み込んでいる）
    var all = store.get('records', {}) || {};
    all[TOPIC.id] = records[TOPIC.id];
    store.set('records', all);
  }

  var challenge = Calc.fromShareHash(location.hash, TOPIC);   // 共有リンクで開いたとき

  // --- メニュー ---
  function radioGroup(box, name, options, value, onChange) {
    box.textContent = '';
    options.forEach(function (o) {
      var lab = el('label', 'seg-item');
      var inp = document.createElement('input');
      inp.type = 'radio'; inp.name = name; inp.value = o.v; inp.checked = o.v === value;
      if (o.disabled) inp.disabled = true;
      inp.addEventListener('change', function () { onChange(o.v); });
      lab.appendChild(inp);
      lab.appendChild(document.createTextNode(' ' + o.label));
      box.appendChild(lab);
    });
  }

  function currentOpt() {
    var weak = settings.weak ? weakInPool() : [];
    return { kind: settings.kind, mode: settings.mode, filters: settings.filters, count: settings.count, only: weak };
  }
  function weakInPool() {
    var ids = Calc.weakIds(records, TOPIC);
    var inPool = {};
    Calc.pool(TOPIC, settings.filters).forEach(function (it) { inPool[it.id] = true; });
    return ids.filter(function (id) { return inPool[id]; });
  }

  function changed() {
    if (challenge) { challenge = null; history.replaceState(null, '', location.pathname); }
    saveSettings();
    renderMenu();
    // 1 問目に答える前なら、変えた出し方ですぐ出し直す
    if (round && !round.fromChallenge && round.i === 0 && !round.answered && !$('scr-play').hidden) restart();
  }
  function restart() {
    var o = currentOpt();
    o.seed = Calc.newSeed();
    start(o, false);
  }
  $('restart').addEventListener('click', restart);

  function renderMenu() {
    var kind = Calc.kindOf(TOPIC, settings.kind);
    radioGroup($('opt-mode'), 'mode', [
      { v: 'choice', label: CH },
      { v: 'typing', label: '入力（一問一答）', disabled: kind.typing === false },
    ], kind.typing === false ? 'choice' : settings.mode, function (v) { settings.mode = v; changed(); });
    $('mode-note').textContent = 'この向きは' + CH + 'だけです。';
    $('mode-note').hidden = kind.typing !== false || NO_TYPING;
    $('opt-mode').parentNode.hidden = NO_TYPING;
    $('opt-kind').parentNode.hidden = ONLY_CHOICE;
    radioGroup($('opt-kind'), 'kind', TOPIC.kinds.map(function (k) { return { v: k.key, label: k.label }; }), settings.kind,
      function (v) { settings.kind = v; changed(); });
    var fbox = $('opt-filters');
    fbox.textContent = '';
    (TOPIC.filters || []).forEach(function (flt) {
      var row = el('div', 'opt-row');
      row.appendChild(el('span', 'opt-label', flt.label));
      var g = el('div', 'seg');
      row.appendChild(g);
      fbox.appendChild(row);
      radioGroup(g, 'f-' + flt.key, flt.options.map(function (o) { return { v: o.v, label: o.label }; }), settings.filters[flt.key],
        function (v) { settings.filters[flt.key] = v; changed(); });
    });
    var n = Calc.pool(TOPIC, settings.filters).length;
    radioGroup($('opt-count'), 'count', COUNTS.map(function (c) { return { v: String(c), label: c ? c + '問' : 'すべて（' + n + '問）' }; }),
      String(settings.count), function (v) { settings.count = Number(v); changed(); });
    var weak = weakInPool();
    $('opt-weak').checked = settings.weak && weak.length > 0;
    $('opt-weak').disabled = weak.length === 0;
    $('weak-count').textContent = weak.length ? '（' + weak.length + '問）' : '（まだありません）';

    // 自己ベスト（同じ条件どうし）
    var key = Calc.bestKey(TOPIC, currentOpt());
    var best = records[TOPIC.id] && records[TOPIC.id].best[key];
    // 折りたたみの見出し: 「すべて」の絞り込みは省く（昭和クイズが「すべて・すべて・10問」にならないように）
    $('opt-state').textContent = describe(currentOpt()).split('・').filter(function (x) { return x !== 'すべて'; }).join('・') + (settings.weak && weak.length ? '・にがて' : '');
    $('best-line').textContent = best ? 'この条件の自己ベスト: ' + best.n + '問中 ' + best.c + '問（' + Calc.formatMs(best.ms) + '）' : '';

    // 共有されたちょうせん
    var box = $('challenge');
    box.hidden = !challenge;
    if (challenge) {
      $('challenge-text').textContent = describe(challenge) + (challenge.score != null ? '。シェアした人は ' + challenge.score + '問 正解' : '');
      // シェアした人の結果を 1 枚のカードで（正解数があるときだけ。K124）
      var host = $('challenge-card');
      if (challenge.score != null && !host.querySelector('.share-card')) {
        var total = challenge.count || Calc.pool(TOPIC, challenge.filters).length;
        window.ShareCard.mount(host, { shared: true, label: TOPIC.page.h1, result: total + '問中 ' + challenge.score + '問 正解',
          sub: describe(challenge), when: challenge.at == null ? NaN : challenge.at });
      }
    }
    renderRecords();
  }

  function describe(o) {
    var kind = Calc.kindOf(TOPIC, o.kind);
    var f = Calc.normalizeFilters(TOPIC, o.filters);
    var parts = ONLY_CHOICE ? [] : [kind.label, o.mode === 'typing' ? '入力' : CH];
    (TOPIC.filters || []).forEach(function (flt) {
      var opt = flt.options.filter(function (x) { return x.v === f[flt.key]; })[0];
      parts.push(opt.label);
    });
    var n = o.count > 0 ? Math.min(o.count, Calc.pool(TOPIC, f).length) : Calc.pool(TOPIC, f).length;
    parts.push(n + '問');
    return parts.join('・');
  }

  $('opt-weak').addEventListener('change', function (e) { settings.weak = e.target.checked; changed(); });

  // 記録の折りたたみ: にがての一覧と、記録を消すボタン
  function renderRecords() {
    var weak = Calc.weakIds(records, TOPIC);
    var bests = records[TOPIC.id] ? Object.keys(records[TOPIC.id].best).length : 0;
    $('rec-state').textContent = 'にがて ' + weak.length + '問・自己ベスト ' + bests + '件';
    var ul = $('weak-list');
    ul.textContent = '';
    weak.slice(0, 200).forEach(function (id) { ul.appendChild(el('li', null, TOPIC.label(Calc.itemById(TOPIC, id)))); });
    $('weak-empty').hidden = weak.length > 0;
  }
  $('rec-reset').addEventListener('click', function () {
    if (!window.confirm('このクイズの記録（にがて・自己ベスト）をすべて削除しますか？ 元に戻せません。')) return;
    records = {};
    records[TOPIC.id] = { items: {}, best: {} };
    saveRecords();
    renderMenu();
  });

  // --- 出題 ---
  var round = null;   // { opt, qs, i, score, miss: [], t0, answered, fromChallenge }

  // auto: 開いたときの 1 問目。入力欄にフォーカスしない（スマホのキーボードを勝手に出さない）。時間は最初に触ったときから測る
  function start(opt, fromChallenge, auto) {
    var qs = Calc.makeRound(TOPIC, opt);
    if (!qs.length) return false;
    round = { opt: opt, qs: qs, i: 0, score: 0, streak: 0, miss: [], t0: auto ? null : Date.now(), fromChallenge: !!fromChallenge, auto: !!auto };
    show('scr-play');
    ask();
    return true;
  }
  function touched() { if (round && round.t0 == null) round.t0 = Date.now(); }
  document.addEventListener('pointerdown', touched, true);
  document.addEventListener('keydown', touched, true);
  $('start').addEventListener('click', restart);
  $('challenge-start').addEventListener('click', function () {
    var o = Object.assign({}, challenge, { only: [] });
    start(o, true);
  });

  function modeOf(opt) {
    return opt.mode === 'typing' && Calc.kindOf(TOPIC, opt.kind).typing !== false ? 'typing' : 'choice';
  }

  function ask() {
    var q = round.qs[round.i];
    var it = Calc.itemById(TOPIC, q.id);
    var kind = Calc.kindOf(TOPIC, round.opt.kind);
    round.answered = false;
    $('progress').textContent = (round.i + 1) + ' / ' + round.qs.length;
    $('score').textContent = '正解 ' + round.score;
    $('question').textContent = kind.prompt(it);
    // 旗の絵（国旗クイズ）。問題に出たときに読む
    $('q-img').hidden = !kind.img;
    if (kind.img) $('q-img-i').src = kind.img(it);
    $('feedback').hidden = true;
    var choices = $('choices');
    choices.textContent = '';
    var typing = modeOf(round.opt) === 'typing';
    $('type-form').hidden = !typing;
    if (typing) {
      var inp = $('answer');
      inp.value = '';
      inp.readOnly = false;
      inp.setAttribute('inputmode', kind.numeric ? 'numeric' : 'text');
      inp.setAttribute('autocapitalize', kind.caseSensitive ? 'sentences' : 'off');
      $('answer-hint').textContent = kind.inputHint || '';
      $('answer-btn').disabled = false;
      $('skip-btn').disabled = false;
      if (!(round.auto && round.i === 0)) inp.focus();
    } else {
      q.choices.forEach(function (c, i) {
        var b;
        if (kind.choiceImg) {
          // 選択肢が旗の絵（国 → 旗）。国名は答えたあとに出す
          b = el('button', 'choice flag-choice');
          var img = document.createElement('img');
          img.src = kind.choiceImg(c); img.alt = ''; img.width = 150; img.height = 113;
          b.appendChild(img);
          b.setAttribute('aria-label', MARKS[i]);
        } else {
          b = el('button', 'choice', c);
        }
        b.type = 'button';
        b.setAttribute('data-choice', c);
        b.addEventListener('click', function () { answer(c === kind.choice(it), c, b); });
        choices.appendChild(b);
      });
    }
  }

  $('type-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (round && round.answered) { next(); return; }
    typed(false);
  });
  // 答えたあとの Enter でつぎへ（「答える」ボタンは止めてあるので、フォームの送信では進まない）。
  // 日本語入力の変換を確定する Enter（isComposing）では進まない
  $('answer').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    if (round && round.answered) { e.preventDefault(); next(); }
  });
  $('skip-btn').addEventListener('click', function () { typed(true); });

  function typed(skip) {
    if (!round || round.answered) return;
    var q = round.qs[round.i];
    var it = Calc.itemById(TOPIC, q.id);
    var kind = Calc.kindOf(TOPIC, round.opt.kind);
    var v = $('answer').value;
    var r = skip ? { ok: false } : Calc.checkTyped(kind, it, v);
    if (r.empty) { $('answer').focus(); return; }
    answer(r.ok, v, null, r.near);
  }

  function answer(ok, given, btn, near) {
    if (round.answered) return;
    round.answered = true;
    var q = round.qs[round.i];
    var it = Calc.itemById(TOPIC, q.id);
    var kind = Calc.kindOf(TOPIC, round.opt.kind);
    records = Calc.recordAnswer(records, TOPIC.id, it.id, ok);
    saveRecords();
    if (ok) { round.score += 1; round.streak += 1; } else { round.streak = 0; round.miss.push({ id: it.id, given: given }); }
    $('score').textContent = '正解 ' + round.score;
    celebrate(ok, btn);
    document.querySelectorAll('#choices .choice').forEach(function (b) {
      b.disabled = true;
      var c = b.getAttribute('data-choice');
      var mark = c === kind.choice(it) ? 'ok' : (b === btn ? 'ng' : '');
      if (mark) b.classList.add(mark);
      // 旗の下の字: 題材が字を組む関数（kind.cap）を持てばそれを使う。無ければ国名だけ（○× は CSS）
      if (kind.choiceImg) { b.appendChild(kind.cap ? el('span', 'cap own', kind.cap(c, mark)) : el('span', 'cap', c)); b.removeAttribute('aria-label'); }
    });
    if (modeOf(round.opt) === 'typing') {
      $('answer').readOnly = true;
      $('answer-btn').disabled = true;
      $('skip-btn').disabled = true;
    }
    $('fb-title').textContent = ok ? (round.streak >= 3 ? '○ 正解！ ' + round.streak + '問れんぞく' : '○ 正解') : '× 答えは ' + kind.answer(it);
    $('fb-title').className = 'fb-title ' + (ok ? 'ok' : 'ng');
    $('fb-near').hidden = near !== 'case';
    $('fb-body').textContent = TOPIC.explain(it);
    miniTable(it);
    if (TOPIC.talk) talkLine().textContent = '話のきっかけ: ' + TOPIC.talk(it);
    showOoh(it);
    var link = TOPIC.link(it);
    $('fb-link').hidden = !link;
    if (link) { $('fb-link-a').href = link.href; $('fb-link-a').textContent = '出典: ' + link.label; }
    $('next').textContent = round.i + 1 < round.qs.length ? 'つぎへ' : '結果を見る';
    $('feedback').hidden = false;
    if (modeOf(round.opt) === 'typing') $('answer').focus();   // スマホのキーボードを閉じない。Enter でつぎへ
    else $('next').focus();
  }

  // 正解・不正解の演出（SCREEN 1.4 の 3）: 正解は押した札が弾んで丸が散る、不正解は札が揺れる。点数も弾む。
  // 動きを減らす設定では何もしない（色と ○× は CSS のまま出る）
  var CALM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function replay(node, cls) {
    if (!node) return;
    node.classList.remove(cls);
    void node.offsetWidth;   // 同じクラスを付け直してアニメーションをもう一度
    node.classList.add(cls);
  }
  function celebrate(ok, btn) {
    if (CALM) return;
    var target = btn || $('type-form');
    replay(target, ok ? 'fx-ok' : 'fx-ng');
    if (ok) replay($('score'), 'fx-bump');
    if (!ok) return;
    var r = target.getBoundingClientRect();
    var burst = el('span', 'burst');
    burst.setAttribute('aria-hidden', 'true');
    burst.style.left = (r.left + r.width / 2) + 'px';
    burst.style.top = (r.top + r.height / 2) + 'px';
    var n = round.streak >= 3 ? 18 : 10;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2, d = 50 + Math.random() * (round.streak >= 3 ? 70 : 40);
      var dot = el('i');
      dot.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px');
      dot.style.setProperty('--dy', Math.round(Math.sin(a) * d) + 'px');
      dot.style.animationDelay = Math.round(Math.random() * 60) + 'ms';
      burst.appendChild(dot);
    }
    document.body.appendChild(burst);
    setTimeout(function () { burst.remove(); }, 900);
  }

  // 答えの説明の下の小さい周期表（元素だけ。題材が miniTable を持つときだけ出す。Q-1074）。マスに字は入れず、読み上げには 1 つの名前だけ
  function miniTable(it) {
    var old = $('fb-pt');
    if (old) old.remove();
    var t = TOPIC.miniTable ? TOPIC.miniTable(it) : null;
    if (!t) return;
    var box = el('div', 'pt');
    box.id = 'fb-pt';
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', t.label);
    t.cells.forEach(function (c) {
      var s = el('span', 'pt-cell' + (c.k ? ' pt-' + c.k : '') + (c.now ? ' now' : ''));
      s.style.gridRow = String(c.row);
      s.style.gridColumn = String(c.col);
      box.appendChild(s);
    });
    $('fb-body').insertAdjacentElement('afterend', box);
  }

  // 話のきっかけ（昭和クイズ。回想法カードと同じ問いかけ）を答えの説明の下に出す
  function talkLine() {
    var p = $('fb-talk');
    if (!p) { p = el('p', 'fb-talk'); p.id = 'fb-talk'; $('fb-body').insertAdjacentElement('afterend', p); }
    return p;
  }

  // 「おお」の一言（K122）: 答えの直後に 1 つ（ランダム）。「もう1つ」で次へ。データが無い題材では出さない
  var ooh = { list: [], i: 0 };
  function showOoh(it) {
    ooh.list = window.Ooh ? window.Ooh.factsFor(TOPIC.id, it) : [];
    ooh.i = window.Ooh ? window.Ooh.startIndex(ooh.list.length) : 0;
    renderOoh();
  }
  function renderOoh() {
    var f = ooh.list[ooh.i];
    $('ooh').hidden = !f;
    if (!f) return;
    $('ooh-text').textContent = f.text;
    $('ooh-src').textContent = '出典: ' + f.src.label;
    $('ooh-src').href = f.src.url;
    $('ooh-more').hidden = ooh.list.length < 2;
    $('ooh-more').textContent = 'もう1つ（' + (ooh.i + 1) + '/' + ooh.list.length + '）';
  }
  $('ooh-more').addEventListener('click', function () {
    ooh.i = window.Ooh.nextIndex(ooh.i, ooh.list.length);
    renderOoh();
    if (round && modeOf(round.opt) === 'typing') $('answer').focus();   // 入力のときは Enter でつぎへ進めるように
  });

  function next() {
    round.i += 1;
    if (round.i < round.qs.length) ask(); else finish();
  }
  $('next').addEventListener('click', next);
  $('quit').addEventListener('click', function () { round = null; renderMenu(); show('scr-menu'); });

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function finish() {
    var n = round.qs.length, s = round.score, ms = Date.now() - (round.t0 || Date.now());
    round.ms = ms;
    $('r-score').textContent = n + '問中 ' + s + '問 正解';
    $('r-time').textContent = 'かかった時間 ' + Calc.formatMs(ms);
    var msgs = [];
    // にがてだけ出した回は、条件がそろわないので自己ベストに入れない
    if (!(round.opt.only && round.opt.only.length)) {
      var rb = Calc.recordBest(records, TOPIC.id, Calc.bestKey(TOPIC, round.opt), s, n, ms, today());
      records = rb.records;
      saveRecords();
      if (rb.isBest && rb.prev) msgs.push('自己ベストを更新しました（前は ' + rb.prev.c + '問・' + Calc.formatMs(rb.prev.ms) + '）。');
      else if (rb.prev) msgs.push('この条件の自己ベストは ' + rb.prev.c + '問・' + Calc.formatMs(rb.prev.ms) + '。');
    }
    if (round.fromChallenge && challenge && challenge.score != null) {
      msgs.push('シェアした人は ' + challenge.score + '問 正解でした。');
    }
    $('r-msg').textContent = msgs.join(' ');
    var miss = $('r-miss');
    miss.textContent = '';
    var kind = Calc.kindOf(TOPIC, round.opt.kind);
    if (round.miss.length) {
      miss.appendChild(el('p', null, 'まちがえた問題'));
      var ul = el('ul');
      round.miss.forEach(function (m) {
        var it = Calc.itemById(TOPIC, m.id);
        var li = el('li', null, kind.prompt(it) + ' → ' + kind.answer(it));
        if (TOPIC.answerImg) { var im = document.createElement('img'); im.className = 'flag miss-flag'; im.alt = ''; im.width = 32; im.height = 24; im.src = TOPIC.answerImg(it); li.insertBefore(im, li.firstChild); }
        ul.appendChild(li);
      });
      miss.appendChild(ul);
    } else {
      miss.appendChild(el('p', null, 'ぜんぶ正解です。'));
    }
    $('r-weak').hidden = !round.miss.length;
    // にがてだけの回は種と条件で再現できないので、共有リンクを出さない
    var sharable = !(round.opt.only && round.opt.only.length);
    $('share-box').hidden = !sharable;
    if (sharable) shareCard(n, s, ms);
    show('scr-result');
  }

  $('again').addEventListener('click', function () {
    var o = Object.assign({}, round.opt, { seed: Calc.newSeed() });
    start(o, false);
  });
  $('r-weak').addEventListener('click', function () {
    var o = Object.assign({}, round.opt, { seed: Calc.newSeed(), only: round.miss.map(function (m) { return m.id; }), count: 0 });
    start(o, false);
  });
  $('to-menu').addEventListener('click', function () { renderMenu(); show('scr-menu'); });
  // --- 結果カード（yorozu-plans K124・企画書 60）: 結果・日時・URL。共有は Web Share API かリンクのコピーだけ ---
  // URL は題材ごとの着地ページ（<題材>/s/。OG 画像だけが違い、開くとすぐこの画面へ移る）＋「#s=」以降
  var SHARE_PAGE = 'https://yorozu-craft.com/quiz-hiroba/' + TOPIC.id + '/s/';
  function shareCard(n, s, ms) {
    var at = Date.now();
    window.ShareCard.mount($('share-host'), {
      label: TOPIC.page.h1, result: n + '問中 ' + s + '問 正解', sub: describe(round.opt) + '・' + Calc.formatMs(ms), when: at,
      url: window.ShareCard.link(SHARE_PAGE, Calc.challengeToLink(TOPIC, round.opt, s, at)),
      title: TOPIC.page.h1 + 'に挑戦', btnClass: 'btn',
    });
  }

  // --- 一覧で覚える ---
  var hidden = {};
  $('open-list').addEventListener('click', function () { renderList(); show('scr-list'); });
  $('list-back').addEventListener('click', function () { renderMenu(); show('scr-menu'); });
  function renderList() {
    var items = Calc.pool(TOPIC, settings.filters).slice().sort(function (a, b) { return TOPIC.order(a) - TOPIC.order(b); });
    $('list-title').textContent = '一覧（' + describeFilters() + '・' + items.length + TOPIC.unit + '）';
    var tg = $('list-toggles');
    tg.textContent = '';
    TOPIC.columns.forEach(function (c, i) {
      if (!c.hide) return;
      var lab = el('label', 'seg-item');
      var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !!hidden[i];
      cb.addEventListener('change', function () { hidden[i] = cb.checked; renderList(); });
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(' ' + c.label + 'をかくす'));
      tg.appendChild(lab);
    });
    var table = $('list-table');
    table.textContent = '';
    var thead = el('thead'), tr = el('tr');
    TOPIC.columns.forEach(function (c) { var th = el('th', null, c.label); th.scope = 'col'; tr.appendChild(th); });
    thead.appendChild(tr);
    table.appendChild(thead);
    var tbody = el('tbody');
    items.forEach(function (it) {
      var row = el('tr');
      TOPIC.columns.forEach(function (c, i) {
        var td = el('td');
        if (c.img) {
          var im = document.createElement('img');
          im.className = 'flag'; im.loading = 'lazy'; im.alt = ''; im.width = 48; im.height = 36;
          im.src = String(c.get(it));
          td.appendChild(im);
        } else if (hidden[i]) {
          var b = el('button', 'reveal', '？');
          b.type = 'button';
          b.setAttribute('aria-label', c.label + 'を見る');
          b.addEventListener('click', function () { td.textContent = String(c.get(it)); });
          td.appendChild(b);
        } else {
          td.textContent = String(c.get(it));
        }
        row.appendChild(td);
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
  }
  function describeFilters() {
    var f = settings.filters;
    return (TOPIC.filters || []).map(function (flt) {
      return flt.options.filter(function (x) { return x.v === f[flt.key]; })[0].label;
    }).join('・');
  }

  // --- 印刷（問題と答えの 2 枚） ---
  var printSeed = Calc.newSeed();
  $('open-print').addEventListener('click', function () { printSeed = Calc.newSeed(); renderPrint(); show('scr-print'); });
  $('print-back').addEventListener('click', function () { renderMenu(); show('scr-menu'); });
  $('print-new').addEventListener('click', function () { printSeed = Calc.newSeed(); renderPrint(); });
  $('print-go').addEventListener('click', function () { window.print(); });
  $('print-choices').addEventListener('change', renderPrint);
  $('print-choices-label').textContent = CH + 'の選択肢をつける';
  if ($('print-cards')) $('print-cards').addEventListener('change', renderPrint);
  function renderPrint() {
    var kind = Calc.kindOf(TOPIC, settings.kind);
    var cards = !!($('print-cards') && $('print-cards').checked);
    var withChoices = $('print-choices').checked || cards;
    var opt = { kind: settings.kind, mode: withChoices ? 'choice' : 'typing', filters: settings.filters, count: settings.count, seed: printSeed };
    if (kind.typing === false) opt.mode = 'choice';   // 4択だけの向き（年 → 出来事）は選択肢をつける
    $('print-choices').disabled = kind.typing === false;
    if (kind.typing === false) $('print-choices').checked = true;
    var qs = Calc.makeRound(TOPIC, opt);
    var head = ONLY_CHOICE ? describeFilters() : kind.label + '・' + describeFilters();
    $('print-desc').textContent = head + '・' + qs.length + '問（問題番号 ' + printSeed + '）' + (cards ? '。答えは逆さまに印刷されます（点線で後ろへ折り、裏返すと読めます）' : '');
    var box = $('sheets');
    box.textContent = '';
    var credit = 'yorozu-craft.com/quiz-hiroba/print/ で作成　問題番号 ' + printSeed;
    var mark = MARKS;
    if (cards) { renderCards(box, kind, qs, mark, credit); return; }
    function sheet(title, fill) {
      var s = el('section', 'sheet');
      var h = el('div', 'sheet-head');
      h.appendChild(el('h2', null, TOPIC.page.h1 + '　' + title));
      h.appendChild(el('p', 'sheet-meta', head + '・' + qs.length + '問'));
      var nm = el('p', 'sheet-name');
      nm.appendChild(el('span', 'nm', 'なまえ'));
      nm.appendChild(el('span', 'pt', 'てん　　　／ ' + qs.length));
      h.appendChild(nm);
      s.appendChild(h);
      var ol = el('ol', 'sheet-list');
      qs.forEach(function (q) { var li = el('li'); fill(li, q); ol.appendChild(li); });
      s.appendChild(ol);
      s.appendChild(el('p', 'sheet-credit', credit));
      box.appendChild(s);
    }
    sheet('問題', function (li, q) {
      var it = Calc.itemById(TOPIC, q.id);
      li.appendChild(el('span', 'q', kind.prompt(it)));
      if (kind.img) { li.className = 'has-flag'; li.appendChild(flagImg(kind.img(it))); }
      if (q.choices && kind.choiceImg) {
        var ci = el('span', 'cs-img');
        q.choices.forEach(function (c, i) { var sp = el('span', null, mark[i]); sp.appendChild(flagImg(kind.choiceImg(c))); ci.appendChild(sp); });
        li.appendChild(ci);
      } else if (q.choices) {
        var cs = el('span', 'cs');
        q.choices.forEach(function (c, i) { cs.appendChild(el('span', null, mark[i] + ' ' + c)); });
        li.appendChild(cs);
      } else {
        li.appendChild(el('span', 'blank', ''));
      }
    });
    sheet('答え', function (li, q) {
      var it = Calc.itemById(TOPIC, q.id);
      var ans = kind.answer(it);
      if (q.choices) ans = mark[q.choices.indexOf(kind.choice(it))] + '　' + ans;
      li.appendChild(el('span', 'q', kind.prompt(it)));
      var a = el('span', 'a');
      if (TOPIC.answerImg) a.appendChild(flagImg(TOPIC.answerImg(it)));
      a.appendChild(document.createTextNode(ans));
      li.appendChild(a);
    });
  }
  function flagImg(src) {
    var im = document.createElement('img');
    im.className = 'flag'; im.alt = ''; im.src = src;
    return im;
  }

  // 回想法カード（昭和クイズ）: A4 に 6 枚（2 列×3 段）。上が問題と選択肢、点線の下が答え・説明・話のきっかけ。
  // 答えは 180 度回して印刷する（点線で後ろへ折り、本のページのように裏返すと正しい向きで読める）
  function renderCards(box, kind, qs, mark, credit) {
    for (var i = 0; i < qs.length; i += 6) {
      var s = el('section', 'sheet cards-sheet');
      var grid = el('div', 'card-grid');
      qs.slice(i, i + 6).forEach(function (q, j) {
        var it = Calc.itemById(TOPIC, q.id);
        var c = el('div', 'qcard');
        var front = el('div', 'qc-front');
        front.appendChild(el('p', 'qc-head', (i + j + 1) + '　' + (TOPIC.cats ? TOPIC.cats[it.cat] : '')));
        front.appendChild(el('p', 'qc-q', kind.prompt(it)));
        var ol = el('ul', 'qc-cs');
        q.choices.forEach(function (ch, k) { ol.appendChild(el('li', null, mark[k] + '　' + ch)); });
        front.appendChild(ol);
        c.appendChild(front);
        c.appendChild(el('p', 'qc-fold', '山折り'));
        var back = el('div', 'qc-back');
        var a = el('p', 'qc-a', '答え　' + mark[q.choices.indexOf(kind.choice(it))] + '　' + kind.answer(it));
        back.appendChild(a);
        // 説明が問題と答えの繰り返しになる題材（it.cardNote）は、足りない分だけを答えの後ろに続ける
        if (it.cardNote) a.appendChild(el('span', 'qc-note', '　' + it.cardNote));
        else back.appendChild(el('p', 'qc-ex', TOPIC.explain(it)));
        if (TOPIC.talk) back.appendChild(el('p', 'qc-talk', '話のきっかけ: ' + TOPIC.talk(it)));
        c.appendChild(back);
        grid.appendChild(c);
      });
      s.appendChild(grid);
      s.appendChild(el('p', 'sheet-credit', credit + '（出典は画面の「出典と確認日」）'));
      box.appendChild(s);
    }
  }

  // 出典の折りたたみ
  if (SRC) {
    $('src-text').textContent = SRC.source + '。最終確認日 ' + SRC.checked + '。';
    var ul = $('src-links');
    (SRC.urls || [SRC.url]).forEach(function (u) {
      var li = el('li'), a = el('a', null, u);
      a.href = u; a.rel = 'noopener'; a.target = '_blank';
      li.appendChild(a); ul.appendChild(li);
    });
  }

  if (challenge) {
    settings = normalizeSettings(Object.assign({}, challenge, { weak: false }));
  }
  renderMenu();
  // 共有リンクで来たときは「同じ問題でちょうせん」を見せる。ふつうは開いたらすぐ 1 問目（SCREEN 1.4 の 1）
  if (challenge || !start(Object.assign(currentOpt(), { seed: Calc.newSeed() }), false, true)) show('scr-menu');
  document.documentElement.classList.remove('js-loading');

  // PWA: オフラインでも遊べるように（登録は ../sw.js。scope はツールの直下。README「ツールを追加するとき」13）
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    addEventListener('load', function () { navigator.serviceWorker.register('../sw.js').catch(function () {}); });
  }
})();

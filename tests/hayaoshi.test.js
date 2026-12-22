// 早押しボタン（hayaoshi.js）の判定と得点: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../hayaoshi.js');

test('最初に押した 1 人だけが受け付けられ、ほかはロックされる', () => {
  let g = H.newGame(4, 0);
  let r = H.press(g, 2);
  assert.equal(r.accepted, true);
  g = r.state;
  assert.equal(g.winner, 2);
  assert.equal(g.phase, 'locked');
  for (const p of [0, 1, 3, 2]) {
    const x = H.press(g, p);
    assert.equal(x.accepted, false, p + ' はロック');
    assert.equal(x.reason, 'locked');
    assert.equal(x.state, g, '状態は変わらない');
  }
});

test('同じ瞬間に届いた押しは、届いた順（press を呼んだ順）で先の人が勝つ', () => {
  // 画面は指ごとに pointerdown を 1 つずつ知らせる。同じフレームの 2 本の指も、先に処理したほうが勝ち
  let g = H.newGame(2, 0);
  const order = [1, 0];
  const results = order.map((p) => { const r = H.press(g, p); g = r.state; return r.accepted; });
  assert.deepEqual(results, [true, false]);
  assert.equal(g.winner, 1);
});

test('正解で +1、その問題はおしまい。つぎの問題で受付を再開', () => {
  let g = H.press(H.newGame(3, 0), 1).state;
  g = H.correct(g);
  assert.deepEqual(g.scores, [0, 1, 0]);
  assert.equal(g.phase, 'done');
  assert.equal(g.right, 1);
  assert.equal(g.winner, null);
  assert.equal(H.press(g, 0).accepted, false, 'おしまいの問題は押せない');
  g = H.next(g);
  assert.equal(g.right, null);
  assert.equal(g.q, 2);
  assert.equal(g.phase, 'open');
  assert.equal(H.press(g, 0).accepted, true);
});

test('不正解はお手つき: その人はもう押せず、ほかの人の受付を再開。全員お手つきでおしまい', () => {
  let g = H.press(H.newGame(3, 0), 0).state;
  g = H.wrong(g);
  assert.deepEqual(g.out, [0]);
  assert.equal(g.phase, 'open');
  assert.deepEqual(g.scores, [0, 0, 0], '減点なしが既定');
  assert.equal(H.press(g, 0).reason, 'out');
  g = H.wrong(H.press(g, 1).state);
  g = H.wrong(H.press(g, 2).state);
  assert.equal(g.phase, 'done');
  g = H.next(g);
  assert.deepEqual(g.out, [], 'つぎの問題でお手つきは解ける');
});

test('お手つき -1 点を選んだとき', () => {
  let g = H.press(H.newGame(2, 1), 1).state;
  g = H.wrong(g);
  assert.deepEqual(g.scores, [0, -1]);
});

test('1つもどす: 判定のまちがいを直せる。受付をもどす: 判定せずに受付を再開', () => {
  let g = H.press(H.newGame(2, 0), 0).state;
  g = H.correct(g);
  assert.deepEqual(g.scores, [1, 0]);
  g = H.undo(g);
  assert.deepEqual(g.scores, [0, 0]);
  assert.equal(g.phase, 'locked');
  assert.equal(g.winner, 0);
  g = H.wrong(g);
  assert.deepEqual(g.out, [0]);
  g = H.undo(H.undo(g));
  assert.equal(g.phase, 'open');
  assert.equal(g.winner, null);
  assert.equal(H.undo(H.newGame(2, 0)).phase, 'open', '戻す先が無ければそのまま');
  const r = H.release(H.press(H.newGame(2, 0), 1).state);
  assert.equal(r.phase, 'open');
  assert.deepEqual(r.out, [], '受付をもどしてもお手つきにしない');
});

test('キーボード: Q・P・Z・M が 1〜4 ばん。人数の外と押しっぱなしの繰り返しは数えない', () => {
  assert.equal(H.keyToPlayer('q', 4, false), 0);
  assert.equal(H.keyToPlayer('P', 4, false), 1);
  assert.equal(H.keyToPlayer('m', 4, false), 3);
  assert.equal(H.keyToPlayer('m', 2, false), -1);
  assert.equal(H.keyToPlayer('q', 2, true), -1);
  assert.equal(H.keyToPlayer('a', 4, false), -1);
});

test('順位は得点の高い順、同点は同じ順位', () => {
  const g = H.newGame(4, 0, [3, 5, 3, 0]);
  assert.deepEqual(H.ranking(g).map((r) => [r.p, r.rank]), [[1, 1], [0, 2], [2, 2], [3, 4]]);
});

test('設定の正規化: 人数は 2〜4、名前は空なら既定、12 字まで', () => {
  const s = H.normalizeSettings({ n: 9, names: ['  たろう ', '', 'あいうえおかきくけこさしすせそ'], sound: false, penalty: 1, topic: '<x>' });
  assert.equal(s.n, 2);
  assert.deepEqual(s.names, ['たろう', '2ばん', 'あいうえおかきくけこさし', '4ばん']);
  assert.equal(s.sound, false);
  assert.equal(s.penalty, 1);
  assert.equal(s.topic, '');
  assert.equal(H.normalizeSettings(null).n, 2);
  assert.equal(H.newGame(3, 0, ['x', 2]).scores.join(','), '0,2,0');
});

test('暗い設定の節に、点の字を席の色から白へ寄せる規則がある（Q-725・D582）', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'style.css'), 'utf8');
  const dark = [...css.matchAll(/@media \(prefers-color-scheme: dark\) \{([^{}]*\{[^{}]*\})+\s*\}/g)].map((m) => m[0]).join('\n');
  assert.match(dark, /\.zone-score\s*\{[^}]*color:\s*color-mix\(in srgb, var\(--c\) \d+%, #fff\)/);
  // 勝った席の白は、暗い側の規則より強い選び方で残す
  assert.match(css, /\.zone\.win \.zone-score\s*\{\s*color:\s*#fff;/);
});

test('明るい設定の橙の点の字は、地との比 3 以上の濃さで、枠の色とは別に持つ（Q-756・D599）', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'style.css'), 'utf8');
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const mix = (c, pct, bg) => c.map((v, i) => v * pct + bg[i] * (1 - pct));
  const m = css.match(/\.zone\.z3 \{ --c: (#[0-9a-f]{6}); --c-text: (#[0-9a-f]{6}); \}/);
  assert.ok(m, '.zone.z3 に --c と --c-text がある');
  assert.equal(m[1], '#b86e00');   // 枠と地の色は変えない
  const bg = hex(css.match(/:where\(:root\[data-skin="base"\]\) \{[^}]*--bg: (#[0-9a-f]{6})/)[1]);
  const text = hex(m[2]), c = hex(m[1]);
  assert.ok(ratio(text, mix(c, 0.14, bg)) >= 3);   // ふだんの席の地
  assert.ok(ratio(text, mix(c, 0.35, bg)) >= 3);   // 正解の席の地
  assert.match(css, /\.zone-score \{[^}]*color: var\(--c-text, var\(--c\)\);/);
});

test('ほかの人が押した後の席は、薄くするだけでなく aria-disabled を付ける（Q-756・D599）', () => {
  const ui = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'hayaoshi-ui.js'), 'utf8');
  assert.match(ui, /var cannot = locked \|\|[^;]*;/);
  assert.match(ui, /if \(cannot\) z\.setAttribute\('aria-disabled', 'true'\); else z\.removeAttribute\('aria-disabled'\);/);
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'style.css'), 'utf8');
  assert.match(css, /\.zone\.locked \{ opacity: 0\.35; \}/);
});

test('お手つきの席とおしまいの後の席にも aria-disabled を付ける。どちらも押しても受け付けない席（Q-810・D599）', () => {
  const ui = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'hayaoshi-ui.js'), 'utf8');
  assert.match(ui, /var cannot = locked \|\| out \|\| game\.phase === 'done';/);
  assert.doesNotMatch(ui, /z\.disabled\s*=/);   // disabled にはしない（フォーカスを外さない。Q-756）
  // 印を付ける席と、判定が受け付けない席が同じであること
  let g = H.press(H.newGame(3, 0), 0).state;
  g = H.wrong(g);
  assert.equal(g.phase, 'open');
  assert.equal(H.press(g, 0).reason, 'out');   // お手つきの席
  g = H.correct(H.press(g, 1).state);
  assert.equal(g.phase, 'done');
  for (let p = 0; p < 3; p++) assert.equal(H.press(g, p).accepted, false);   // おしまいの後は全部の席
});

test('明るい設定の正解の席の地で、4 席とも点の字の比が 3 以上（赤と緑は --c-text。Q-810・D599）', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'style.css'), 'utf8');
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const mix = (c, pct, bg) => c.map((v, i) => v * pct + bg[i] * (1 - pct));
  const bg = hex(css.match(/:where\(:root\[data-skin="base"\]\) \{[^}]*--bg: (#[0-9a-f]{6})/)[1]);
  const red = css.match(/\.zone \{\s*--c: (#[0-9a-f]{6});/)[1];
  assert.equal(red, '#c0392b');   // 枠と地の色は変えない
  const z0 = css.match(/\.zone\.z0 \{ --c-text: (#[0-9a-f]{6}); \}/);
  const z1 = css.match(/\.zone\.z1 \{ --c: (#[0-9a-f]{6}); \}/);
  const z2 = css.match(/\.zone\.z2 \{ --c: (#[0-9a-f]{6}); --c-text: (#[0-9a-f]{6}); \}/);
  const z3 = css.match(/\.zone\.z3 \{ --c: (#[0-9a-f]{6}); --c-text: (#[0-9a-f]{6}); \}/);
  assert.ok(z0 && z1 && z2 && z3, '4 席の色の規則がある');
  assert.equal(z2[1], '#2e7d32');
  const seats = [[red, z0[1]], [z1[1], z1[1]], [z2[1], z2[2]], [z3[1], z3[2]]];
  for (const [c, t] of seats) {
    assert.ok(ratio(hex(t), mix(hex(c), 0.35, bg)) >= 3, `${t} / 正解の席の地（${c}）`);
    assert.ok(ratio(hex(t), mix(hex(c), 0.14, bg)) >= 3, `${t} / ふだんの席の地（${c}）`);
  }
});

test('画面に出す問題の選びは、ボタンの前（1 画面め）に 1 つだけ在り、選べる題材はどれもページが読んでいる', () => {
  const root = require('node:path').join(__dirname, '..');
  const read = (f) => require('node:fs').readFileSync(require('node:path').join(root, f), 'utf8');
  const html = read('hayaoshi/index.html'), ui = read('hayaoshi-ui.js');
  assert.equal(html.split('id="opt-topic"').length, 2);
  assert.ok(html.indexOf('id="opt-topic"') < html.indexOf('id="scr-play"'));
  assert.match(html, /role="radiogroup" aria-labelledby="topic-label"/);
  const ids = [...ui.match(/TOPIC_CHOICES = \[(.*)\];/)[1].matchAll(/v: '([a-z]*)'/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['', 'showa', 'nengo', 'genso'], '先頭は「なし」（自分で問題を読む司会）');
  for (const id of ids.slice(1)) assert.ok(html.includes(`<script src="../topics/${id}.js"></script>`), id);
});

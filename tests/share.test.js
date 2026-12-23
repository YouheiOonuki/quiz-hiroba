// 共有される結果（yorozu-plans K124・企画書 60、ACCEPTANCE 3 章「束 B」）
// ちょうせんのリンク（#s=）に日時を足す、題材ごとの着地ページと OG 画像（6 枚、12 以内）、結果カードの部品
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const Calc = require('../calc.js');
const ShareCard = require('../share-card.js');

const ROOT = path.join(__dirname, '..');
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const TOPICS = fs.readdirSync(path.join(ROOT, 'topics')).filter((f) => f.endsWith('.js')).map((f) => require(path.join(ROOT, 'topics', f)));
const AT = Date.parse('2026-10-02T12:04:00Z');

test('ちょうせんのリンク: 日時（UNIX 秒）が入り、読むと同じ日時。範囲の外の日時は捨てる', () => {
  const t = TOPICS.find((x) => x.id === 'genso');
  const opt = { kind: t.kinds[0].key, mode: 'choice', filters: {}, count: 10, seed: 1234 };
  const h = Calc.challengeToLink(t, opt, 8, AT);
  const o = Calc.fromShareHash(h, t);
  assert.equal(o.score, 8);
  assert.equal(o.at, AT);
  assert.equal(o.seed, 1234);
  // 日時なし（前からのリンク）も読める
  assert.equal(Calc.fromShareHash(Calc.challengeToLink(t, opt, 8), t).at, undefined);
  const bad = '#s=' + Buffer.from(JSON.stringify({ t: 'genso', k: opt.kind, n: 10, s: 5, p: 3, d: 12 })).toString('base64url');
  assert.equal(Calc.fromShareHash(bad, t).at, undefined);
  // 中身は題材・出し方・種・正解数・日時だけ（名前・答えは入らない）
  const json = JSON.parse(Buffer.from(h.slice(3), 'base64url').toString());
  assert.deepEqual(Object.keys(json).sort(), ['d', 'f', 'k', 'm', 'n', 'p', 's', 't']);
});

test('ちょうせんのリンクに入る欄と、使い方の「共有リンク」の文の列が同じ（Q-750、D595）', () => {
  // 欄 → 使い方の語。日時（d）は受け取った側の結果カードに出す（quiz.js の challenge.at）ので、リンクに残して字に書く
  const WORD = { t: '題材', k: '出し方', m: '出し方', f: '出し方', n: '出し方', s: '問題の番号', p: 'シェアした人の正解数', d: '結果の日時' };
  const t = TOPICS.find((x) => x.id === 'genso');
  const opt = { kind: t.kinds[0].key, mode: 'choice', filters: {}, count: 10, seed: 1234 };
  const keys = Object.keys(JSON.parse(Buffer.from(Calc.challengeToLink(t, opt, 8, AT).slice(3), 'base64url').toString()));
  keys.forEach((k) => assert.ok(WORD[k], '使い方の語の無い欄: ' + k));
  const fromLink = [...new Set(keys.map((k) => WORD[k]))].sort();
  const m = /「同じ問題でちょうせん」のリンクには、(.+?)だけが入ります/.exec(read('guide.html'));
  assert.ok(m, 'guide.html の共有リンクの文');
  assert.deepEqual(m[1].split('・').sort(), fromLink);
  assert.match(read('quiz.js'), /when: challenge\.at == null \? NaN : challenge\.at/);
});

test('着地ページと OG 画像: 題材ごとに 1 つ（12 以内）、1200×630、noindex・広告スクリプトなし・すぐ題材の画面へ', () => {
  assert.ok(TOPICS.length <= 12);
  for (const t of TOPICS) {
    assert.deepEqual(fs.readdirSync(path.join(ROOT, t.id, 's')).sort(), ['index.html', 'og.png']);
    const b = fs.readFileSync(path.join(ROOT, t.id, 's', 'og.png'));
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1200, 630]);
    const s = read(t.id + '/s/index.html');
    assert.match(s, /<meta name="robots" content="noindex">/);
    assert.ok(s.includes(`<meta property="og:image" content="https://yorozu-craft.com/quiz-hiroba/${t.id}/s/og.png">`));
    assert.ok(s.includes('<script>location.replace("../" + location.hash);</script>'));
    assert.doesNotMatch(s, /adsbygoogle|pagead2|github\.com|x\.com|note\.com/);
    // 生成物の印は 2 行目（yorozu-plans D670・D706。build-share.mjs が出す）
    assert.equal(s.split('\n')[1], '<!-- 生成物。正本は quiz-hiroba の tools/build-share.mjs（node tools/build-share.mjs で作る。ここは手で直さない） -->', t.id);
    assert.equal((s.match(/beacon\.min\.js/g) || []).length, 1);
    assert.ok(!read('sitemap.xml').includes(`${t.id}/s/`), 'sitemap に載せない');
    const page = read(t.id + '/index.html');
    assert.ok(page.includes('<script src="../share-card.js"></script>') && page.includes('id="share-host"') && page.includes('id="challenge-card"'), t.id);
  }
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-share.mjs'), '--check']);
});

test('結果カードの部品: 外向きの要求なし・演出は 1 つで reduced-motion で止まる', () => {
  const s = read('share-card.js');
  assert.doesNotMatch(s, /https?:\/\//);
  assert.doesNotMatch(s, /\bfetch\(|XMLHttpRequest|sendBeacon|<script|\.src\s*=/);
  assert.equal((s.match(/@keyframes/g) || []).length, 1);
  assert.match(s, /@media \(prefers-reduced-motion:reduce\)\{\.share-card\{animation:none\}\}/);
  // URL の欄は高さ 44px 以上・下のボタンとの間 8px（Q-435。写しの側で上書きしない）
  assert.match(s, /\.sc-url\{[^}]*min-height:44px;margin:\.5em 0 8px;/);
  assert.equal(ShareCard.fmtWhen(AT, 'Asia/Tokyo'), '2026年10月2日 21:04');
  assert.match(read('quiz.js'), /https:\/\/yorozu-craft\.com\/quiz-hiroba\/' \+ TOPIC\.id \+ '\/s\/'/);
});

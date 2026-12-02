'use strict';
// 型 A: <main> の最初の段落は答えの文。今の最初の段落（「▶ …」のリンク）は字を変えずにその後ろ。
// 足した回: yorozu-plans D976・Q-1192
// title・description・h1 は変えない（このテストは見ない。字は行のまま）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const firstP = html => {
  const main = html.slice(html.indexOf('<main'));
  return { main, text: main.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)[1] };
};

const PAGES = [
  ['hayaoshi/guide.html',
    '1台のスマホかタブレットを2〜4人で囲み、それぞれの色のボタンを押す早押しボタンです。受付中に最初に押した1人だけが光ってほかの人のボタンはロックされ、読み上げ役が「○ 正解」か「× 不正解」を押します。',
    '<a href="./">▶ 早押しボタンへ</a>'],
];

for (const [file, answer, link] of PAGES) {
  test(`型 A: ${file} の最初の段落は答えの文、リンクの段落はその後ろ`, () => {
    const { main, text } = firstP(read(file));
    assert.equal(text, answer);
    assert.ok(main.indexOf(link) > main.indexOf(answer));
  });
}

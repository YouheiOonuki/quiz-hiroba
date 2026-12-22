// 回想法カードの紙を測る: カードになる全部の問題で、選択肢をいちばん長い組み合わせにして、字が枠（1 枚 84mm）を超えないかを見る。
// 使い方: node tools/measure-cards.mjs [撮りの置き場]   超えが 1 枚でもあれば終了コード 1
// 昭和クイズの問題・選択肢・話のきっかけ・カードの見た目を変えたら回す。Playwright は %USERPROFILE%\.yorozu\pw から読む（repo の依存に入れない）
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
const { chromium } = createRequire(path.join(os.homedir(), '.yorozu', 'pw', 'node_modules', 'x.js'))('playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/quiz-hiroba/, '');
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(path.resolve(ROOT)) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();

// 出題を、全部の問題 × いちばん長い選択肢（自分の答えと、同じ組の中で字の幅が大きい 2 つ）に差し替える
const worstRound = () => {
  const topic = window.QuizTopics.showa, kind = topic.kinds[0];
  const g = document.createElement('canvas').getContext('2d');
  g.font = '16px ' + getComputedStyle(document.body).fontFamily;
  const w = (s) => g.measureText(s).width;
  window.Calc.makeRound = () => topic.items.map((it) => {
    const own = kind.choice(it);
    const rest = [...new Set(topic.items.filter((x) => x.group === it.group).map(kind.choice))].filter((c) => c !== own).sort((a, b) => w(b) - w(a));
    return { id: it.id, choices: [rest[0], rest[1], own] };
  });
};
const measure = () => [...document.querySelectorAll('.qcard')].map((c) => {
  const b = c.getBoundingClientRect(), cs = getComputedStyle(c);
  const range = document.createRange();
  let over = 0;
  for (const p of c.querySelectorAll('p, li')) {
    range.selectNodeContents(p);
    for (const r of range.getClientRects()) over = Math.max(over, r.bottom - b.bottom, b.top - r.top, r.right - b.right, b.left - r.left);
  }
  const back = c.querySelector('.qc-back'), fold = c.querySelector('.qc-fold').getBoundingClientRect();
  range.selectNodeContents(back);
  const text = range.getBoundingClientRect();
  return {
    q: c.querySelector('.qc-q').textContent + ' ' + c.querySelector('.qc-a').textContent,
    over: Math.max(over, c.scrollHeight - c.clientHeight, fold.bottom - text.top),
    spare: Math.round((b.bottom - parseFloat(cs.paddingBottom) - text.bottom) * 10) / 10,
  };
});

let bad = 0;
// 紙: A4 の幅から @page の余白 12mm × 2 を引いた 186mm。画面: 下見
for (const [name, width, media] of [['紙', 703, 'print'], ['画面 375', 375, 'screen'], ['画面 390', 390, 'screen'], ['画面 768', 768, 'screen'], ['画面 1280', 1280, 'screen']]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/quiz-hiroba/showa/`);
  await page.evaluate(worstRound);
  await page.locator('#open-print').click();
  await page.locator('#print-cards').check();
  await page.emulateMedia({ media });
  const rows = await page.evaluate(measure);
  const over = rows.filter((r) => r.over > 0.5);
  bad += over.length;
  const least = rows.reduce((a, r) => (r.spare < a.spare ? r : a));
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  if (sw > width) bad += 1;
  console.log(`${name}: ${rows.length} 枚、超え ${over.length} 枚（最大 ${Math.max(0, ...rows.map((r) => r.over)).toFixed(1)}px）、余りの最小 ${least.spare}px（${least.q}）、横 ${sw}/${width}`);
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    const n = await page.evaluate((q) => { const cards = [...document.querySelectorAll('.qcard')]; return Math.floor(cards.findIndex((c) => (c.querySelector('.qc-q').textContent + ' ' + c.querySelector('.qc-a').textContent) === q) / 6); }, least.q);
    if (media === 'print' || width === 375) await page.locator('.cards-sheet').nth(n).screenshot({ path: path.join(out, media === 'print' ? 'kami-ichiban-nagai.png' : 'shitami-375.png') });
    if (media === 'print') { const pdf = await page.pdf({ preferCSSPageSize: true }); console.log('  PDF の頁', (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, '／ 紙', await page.locator('.cards-sheet').count()); }
  }
  await ctx.close();
}
await browser.close();
server.close();
process.exit(bad ? 1 : 0);

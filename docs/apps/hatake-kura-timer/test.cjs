// 畑と蔵のタイマーの確認。使い方：node docs/apps/hatake-kura-timer/test.cjs（Playwright が要る）
// 音声は、聞き取った文が届いた後の動きだけを見る。本物のマイクと聞き取りの精度は見ない。
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((q, s) => {
  const f = path.join(__dirname, path.basename(q.url.split(/[?#]/)[0]) || 'index.html');
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); s.end(fs.readFileSync(f));
});
const flat = t => t.replace(/\s+/g, ' ').trim();

const voice = require('./test-voice.cjs');

(async () => {
  voice.cases();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    await ctx.addInitScript(() => {
      class Fake {
        start() { if (window.__err) return setTimeout(() => { this.onerror?.({ error: window.__err }); this.onend?.(); }, 10); setTimeout(() => { this.onstart?.(); setTimeout(() => {
          const r = [{ transcript: window.__say }]; r.isFinal = true;
          this.onresult?.({ results: [r] }); this.onend?.(); }, 30); }, 10); }
        stop() { this.onend?.(); } abort() {}
      }
      window.SpeechRecognition = window.webkitSpeechRecognition = Fake;
    });
    const p = await ctx.newPage(); p.setDefaultTimeout(8000);
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(url + '#calc');
    const tab = n => p.locator('#v-calc').getByRole('button', { name: n, exact: true }).first().click();
    const set = async o => { for (const k in o) await p.locator(`[data-k="${k}"]`).fill(String(o[k])); };
    const is = async (sel, want) => { assert.strictEqual(flat(await p.locator(sel).innerText()), want, sel); console.log('ok', sel, want); };
    const has = async (sel, want) => { const t = flat(await p.locator(sel).innerText()); assert(t.includes(want), `${sel}: ${t}`); console.log('ok', sel, want); };

    await tab('亜硫酸'); await set({ s_l: 500, s_t: 40, s_c: 10 }); await is('#o-so2', '26 g'); // 500×30÷1000÷0.576
    await tab('補糖'); await set({ g_l: 200, g_b: 20, g_t: 12.5 }); await is('#o-sug', '3.74 kg'); // (12.5−20×0.57)×17×200÷1000
    await tab('瓶内二次発酵（泡）'); await set({ p_l: 100, p_p: 5, p_r: 2 }); await is('#o-sp', '1.8 kg'); // (5×4−2)×100÷1000
    await tab('添加量');
    for (const [unit, want] of [['ghl', '62.5 g'], ['mgl', '6.25 g'], ['gl', '6,250 g'], ['mlhl', '62.5 mL']]) {
      await set({ d_l: 250, d_v: 25 }); await p.locator('[data-k=d_u]').selectOption(unit); await is('#o-dose', want);
    }
    await tab('農薬'); await p.locator('#qSel').selectOption({ index: 1 });
    await set({ q_x: 1000, q_l: 300, q_t: 200 }); await has('#o-pest', '300 '); await has('#o-pest2', '最後の1杯は 100 L に 100 ');
    await tab('面積から'); await set({ q_a: 15, q_r: 200 }); await has('#o-pest', '300 ');
    await tab('ブレンド');
    while (await p.locator('#bRows [data-f="l"]').count() < 2) await p.locator('#bAdd').click();
    for (const [i, row] of [{ l: 100, a: 12, t: 6 }, { l: 300, a: 14, t: 8 }].entries())
      for (const k in row) await p.locator(`#bRows [data-f="${k}"]`).nth(i).fill(String(row[k]));
    await has('#o-blend', '400 L アルコール 13.5% 酸 7.5 g/L 750mLで約 533 本分');

    await tab('亜硫酸');
    const speak = async (sel, words) => { await p.evaluate(w => { window.__say = w; }, words); await p.locator(`.vw:has(${sel}) .mic`).click(); await p.waitForTimeout(250); return p.locator(sel).inputValue(); };
    for (const [words, want] of [['二百五十リットル', '250'], ['12.5', '12.5'], ['二十三点五', '23.5'], ['千五百', '1500'], ['十から二十', '']]) {
      await set({ s_l: '' }); assert.strictEqual(await speak('[data-k=s_l]', words), want, words); console.log('ok 声', words, want || '（入れない）');
    }

    await voice.screen(p, url);

    await p.goto(url + '#records'); await p.locator('#rMemo').click();
    assert.strictEqual(await speak('#shL', 'テスト列の除葉'), 'テスト列の除葉');
    await p.getByRole('button', { name: '保存する' }).click();
    await p.reload(); await has('body', 'テスト列の除葉');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#rBak').click()]);
    const file = await dl.path();
    await p.evaluate(() => localStorage.clear()); await p.reload();
    assert(!(await p.locator('body').innerText()).includes('テスト列の除葉'));
    await p.locator('#rFile').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: fs.readFileSync(file) });
    await p.waitForTimeout(1500); await has('body', 'テスト列の除葉'); console.log('ok バックアップから戻る');
    // 外への通信をブラウザが止めるか。経路の遮断を外し、CSP だけで止まることを見る
    await ctx.unrouteAll();
    const leaked = await p.evaluate(async () => {
      const blocked = []; document.addEventListener('securitypolicyviolation', e => blocked.push(e.effectiveDirective));
      let sent = false; try { await fetch('https://example.com/?x=1', { mode: 'no-cors' }); sent = true; } catch (e) {}
      new Image().src = 'https://example.com/x.png'; await new Promise(r => setTimeout(r, 300));
      return { sent, blocked };
    });
    assert.strictEqual(leaked.sent, false);
    for (const d of ['connect-src', 'img-src']) assert(leaked.blocked.includes(d), `${d} が止まっていない`);
    console.log('ok 外への通信はブラウザが止める');
    assert.deepStrictEqual(errors, []);
    console.log('すべて通りました');
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error('NG', e.message); process.exitCode = 1; });

// 「話す」ボタンの確認。test.cjs から呼ばれる。文の一覧（voice-cases.json）と、画面での動きの両方を見る。
const assert = require('assert'), fs = require('fs'), path = require('path');
const V = require('./voice.js');
const NOW = new Date('2026-07-01T09:00');

// 1. 文 → 道具と値。1件でも違えば止める
function cases() {
  const pests = eval(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').match(/const PEST=(\[[\s\S]*?\]\]);/)[1]).map(p => p[0]);
  const list = JSON.parse(fs.readFileSync(path.join(__dirname, 'voice-cases.json'), 'utf8')), ng = [];
  const like = (a, b) => b && (V.canon(b).includes(V.canon(a)) || V.canon(a).includes(V.canon(b)));
  for (const c of list) {
    const r = V.parse(c.say, { pests, counters: [], now: NOW }), g = { ...r }, e = [];
    if (r.intent !== c.intent) e.push(`道具 ${r.intent}（正しくは ${c.intent}）`);
    else {
      if (r.intent === 'pest') g.name = pests[r.pest ?? r.choices[0]];
      if (r.intent === 'calc') g.value = Function('return ' + r.expr)();
      for (const [k, want] of Object.entries(c.slots || {})) {
        const got = g[k], ok = k === 'rows' ? JSON.stringify(want.map(o => [o.l, o.a, o.t])) === JSON.stringify(got.map(o => [o.l, o.a, o.t]))
          : typeof want === 'number' ? Math.abs(want - got) < 1e-6 : ['name', 'label'].includes(k) ? like(want, got) : want === got;
        if (!ok) e.push(`${k}=${JSON.stringify(got)}（正しくは ${JSON.stringify(want)}）`);
      }
      // 言っていない数字を勝手に埋めていないか
      if (['pest', 'so2', 'sugar', 'sparkling', 'dose'].includes(r.intent)) for (const k of ['x', 'l', 'a', 'per10a', 'target', 'current', 'brix', 'atm', 'rs', 'amount'])
        if (r[k] != null && !(k in c.slots) && !(k === 'l' && r.tank === r.l)) e.push(`言っていない ${k}=${r[k]}`);
    }
    if (e.length) ng.push(`「${c.say}」 ${e.join('、')}`);
  }
  assert.strictEqual(ng.length, 0, '\n' + ng.join('\n')); console.log(`ok 文 ${list.length} 件`);
}

// 2. 聞き違えた文字 → 正しい作業が候補に出るか。関係ない言葉では何も起きないか
function misheard() {
  const Y = require('./yomi.js'), list = JSON.parse(fs.readFileSync(path.join(__dirname, 'misheard-cases.json'), 'utf8'));
  let hit = 0, n = 0; const wrong = [];
  for (const c of list) {
    const r = V.parse(c.heard, { pests: [], counters: [], now: NOW }), g = Y.guess(c.heard, Y.WORKS);
    const run = V.sure(r, c.heard) ? (r.f && r.f['作業']) || r.item || r.intent : g.auto;
    if (run && run !== c.want) wrong.push(`「${c.heard}」で ${run} が動いた（正しくは ${c.want || '何もしない'}）`);
    if (c.want) { n++; if (run ? run === c.want : g.list.includes(c.want)) hit++; }
  }
  assert.strictEqual(wrong.length, 0, '\n' + wrong.join('\n')); assert(hit / n >= .95, `聞き違いから届く割合 ${hit}/${n}`);
  console.log(`ok 聞き違い ${hit}/${n} 件が候補か自動で届く。違うものは1件も動かない`);
}

// 3. 画面：声を一度も使わずに全部できるか。声が外れても1回押せば直るか
async function screen(p, url) {
  const ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('hk.' + k) || 'null'), k);
  const big = async () => (await p.locator('#vBig').innerText()).trim(), all = () => p.locator('#vp').innerText();
  const press = n => p.locator('#vBtns').getByRole('button', { name: n, exact: true }).click();
  const open = async v => { await p.locator(`[data-go="${v}"]:visible`).first().click(); await p.locator('#v-' + v).waitFor(); };
  const home = async () => { await p.goto(url + '#home'); await p.locator('#hTiles').waitFor(); };
  const say = async (...w) => { await p.evaluate(w => { window.__say = w; }, w); await p.locator('#tk').click(); await p.waitForTimeout(150); };
  const type = async n => { for (const c of String(n)) await p.locator(`#vPad [data-n="${c}"]`).click(); await p.locator('#vPad [data-ok]').click(); };
  const controls = () => p.evaluate(() => [...document.querySelectorAll('button,a,input,select,textarea,summary')].filter(e => e.offsetParent && !e.closest('details:not([open])>:not(summary)')).map(e => Math.round(e.getBoundingClientRect().height)));

  await home(); let c = await controls(); assert(c.length <= 7, `最初の画面のボタンが多い ${c.length}`); assert(Math.min(...c) >= 60, '最初の画面に小さいボタンがある');
  console.log('ok 最初の画面 押せる物', c.length, '個、いちばん低い物', Math.min(...c), 'px');
  for (const v of ['log', 'pest', 'timer', 'counter', 'more']) { await home(); await open(v); c = await controls(); assert(Math.min(...c) >= 52, `小さいボタンがある ${v} ${Math.min(...c)}`); }

  // 声なしで、最初の画面から：作業の記録は2回、タイマーも2回
  await home(); await open('log'); await p.locator('[data-w="除葉"]').click(); let r = (await ls('records'))[0];
  assert.deepStrictEqual([r.kind, r.cat, r.item, r.f['作業']], ['memo', '農業', '作業', '除葉']);
  await press('場所や時間も書く'); await p.locator('#shF input').first().fill('A列'); await p.getByRole('button', { name: '保存する' }).click();
  assert.strictEqual((await ls('records')).length, 1); assert.strictEqual((await ls('records'))[0].f['場所・列'], 'A列'); assert.strictEqual((await ls('records'))[0].at, r.at);
  await home(); await open('log'); await p.locator('[data-w="剪定"]').click(); await press('取り消す'); assert.strictEqual((await ls('records')).length, 1); await press('おわる'); console.log('ok 記録は押すのが2回。書き足しと取り消しもできる');
  await open('timer'); await p.locator('#tPre').getByText('20分').click(); assert.strictEqual((await ls('timers'))[0].total, 1200000); await p.locator('#back').click();
  await open('counter'); await p.locator('#cPre').getByText('箱').click(); await p.locator('[data-a="inc"]').click(); assert.strictEqual((await ls('counters'))[0].value, 1);
  await home(); await open('pest'); await p.locator('#pRows').getByText('ライメイ').click(); assert((await all()).includes('3,000～4,000')); await p.locator('[data-p="3000"]').click(); await type(300); assert((await big()).startsWith('100 '), await big());
  await press('タンク1杯ごとの量を見る'); await type(200); assert((await all()).includes('最後の1杯は 100 L'), await all()); const n0 = (await ls('records')).length; await press('記録する'); assert.strictEqual((await ls('records')).length, n0 + 1); await press('おわる');
  await open('pest'); await p.locator('#pRows').getByText('ライメイ').click(); await type(1000); await type(300); assert((await all()).includes('範囲'), '範囲の外の警告が出ない'); await press('おわる');
  const calc = async (k, vals, want) => { await open('more'); await p.locator(`[data-calc="${k}"]`).click(); for (const v of vals) await type(v); assert.strictEqual(await big(), want); console.log('ok 声なし', k, want); await press('おわる'); };
  await calc('so2', [500, 40, 10], '26 g'); await calc('sugar', [200, 20, 12.5], '3.74 kg'); await calc('sparkling', [100, 5, 2], '1.8 kg'); await calc('dose', [250, 25], '62.5 g');

  // 声：外れたら近い言葉を出す。選んだものは次から覚えている
  await say('女優'); assert.strictEqual(await p.locator('#vBtns .btn').first().innerText(), '除葉'); assert.strictEqual((await ls('records'))[0].kind, 'calc'); await press('除葉'); assert.strictEqual((await ls('records'))[0].f['作業'], '除葉'); await press('おわる');
  await say('女優'); assert.strictEqual(await big(), '除葉'); await press('おわる'); console.log('ok 「女優」→ 除葉を選ぶ → 次からすぐ除葉');
  await say('全然ちがう言葉', '除葉'); assert((await all()).includes('除葉')); await p.locator('#vBtns .btn').last().waitFor(); await p.goto(url + '#home'); await p.reload();
  const n1 = (await ls('records')).length; await say('今日いい天気だな'); assert.strictEqual((await ls('records')).length, n1); await p.reload();
  await say('ジマンダイセン1000倍で300リットル'); assert.strictEqual(await big(), '300 g'); await press('おわる');
  await say('地盤大戦1000倍で300リットル'); assert((await all()).includes('ジマンダイセン'), await all()); await p.reload();
  await say('ライメイ 300リットル'); await type(3000); assert((await big()).startsWith('100 ')); await press('おわる');
  await p.evaluate(() => { window.__dup = 1; }); await say('除葉が終わった'); assert.strictEqual((await ls('records'))[0].label, '除葉が終わった', '途中の言葉が重なっている'); await p.evaluate(() => { window.__dup = 0; }); await press('おわる'); console.log('ok 途中の言葉を重ねて返す端末でも1文になる');
  // 音声が使えないときは、文字で同じことができる
  await p.evaluate(() => { window.__err = 'service-not-allowed'; }); await p.locator('#tk').click(); await p.waitForTimeout(150);
  assert((await all()).includes('音声認識が使えません')); await p.locator('#vType').fill('メタカリ500リットルに30ppm添加'); await press('決める'); assert((await big()).includes('26 g')); await p.evaluate(() => { window.__err = ''; });
}
module.exports = { cases, misheard, screen };

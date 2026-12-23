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

// 2. 画面：ボタン1つで、聞く・計算する・記録する・取り消す
async function screen(p, url) {
  const ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('hk.' + k) || 'null'), k);
  const say = async w => { await p.evaluate(w => { window.__say = w; }, w); await p.locator('#tk').click(); await p.waitForTimeout(120); };
  const big = async () => (await p.locator('#vBig').innerText()).trim(), all = () => p.locator('#vp').innerText();
  const press = n => p.locator('#vBtns').getByRole('button', { name: n, exact: true }).click();
  const is = async (w, want) => { await say(w); const t = await big(); assert(t.includes(want), `「${w}」 → ${t}（正しくは ${want}）`); console.log('ok 話す', w, '→', t); };

  let at = null;
  for (const v of ['records', 'stopwatch', 'timer', 'alarm', 'counter', 'calc']) {
    await p.goto(url + '#' + v); const b = await p.locator('#tk').boundingBox();
    assert(b.height >= 88 && b.width >= 340, `話すボタンが小さい ${v}`); if (at) assert.deepStrictEqual(b, at, `話すボタンの場所が違う ${v}`); at = b;
  }
  console.log('ok 話すボタンはどの画面でも同じ場所', at.width, '×', at.height);

  await is('ジマンダイセン1000倍で300リットル タンク200リットル', '300 '); assert((await all()).includes('ラベル'));
  for (const b of await p.locator('#vBtns .btn').all()) assert((await b.boundingBox()).height >= 72, '結果のボタンが小さい');
  const n0 = (await ls('records') || []).length; await say('記録して'); assert.strictEqual((await ls('records')).length, n0 + 1);
  await say('取り消し'); assert.strictEqual((await ls('records')).length, n0); console.log('ok 声で記録と取り消し'); await press('閉じる');
  await is('亜硫酸 500リットルを今10ppmから40ppmにしたい', '26 g');
  await is('補糖 200リットル ブリックス20 アルコール12.5パーセントにしたい', '3.74 kg');
  await is('スパークリング100リットル5気圧 残糖2グラム', '1.8 kg');
  await is('ベントナイト 1ヘクトあたり25グラム 250リットル', '62.5 g');
  await is('100リットル12%と300リットル14%をブレンド', '13.5%');
  await is('3かける5足す2', '17');
  await is('ピジャージュ20分タイマー', '20分'); assert.strictEqual((await ls('timers'))[0].total, 1200000); await press('取り消す'); assert.strictEqual((await ls('timers')).length, 0); await press('閉じる');
  await is('午後3時半に休憩アラーム', '15:30'); await press('取り消す'); assert.strictEqual((await ls('alarms')).length, 0);
  await is('テストコンテナ三つ追加', '3'); await is('テストコンテナ二つ追加', '5'); await say('取り消し'); assert.strictEqual((await ls('counters')).find(c => c.name === 'テストコンテナ').value, 3);

  // 足りない数字は聞き返す。一覧の倍数を勝手に使わない
  await is('ライメイ 300リットル', '何倍'); assert((await all()).includes('3,000～4,000')); await is('三千倍', '100 ');
  await is('亜硫酸 目標30ppm', '何リットル'); await is('500', '今のSO'); await is('ゼロ', '26 g');
  await is('ライメイ 1000倍 300リットル', '300 '); assert((await all()).includes('範囲'), '範囲の外の警告が出ない');
  await is('ボルドー50倍200リットル', 'どの薬');

  // 分からない言葉では何もしない。使い残した数字は知らせる
  const before = JSON.stringify([await ls('records'), await ls('timers'), await ls('counters')]);
  await is('今日いい天気だな', 'もう一度'); assert.strictEqual(JSON.stringify([await ls('records'), await ls('timers'), await ls('counters')]), before);
  await say('ジマンダイセン1000倍で300リットル 77'); assert((await all()).includes('使っていない数字'));
  await is('A列の除葉が終わった', '作業'); const r = (await ls('records'))[0]; assert.strictEqual(r.f['作業'], '除葉'); await press('取り消す'); await press('閉じる');
  assert(await p.locator('#vp').isHidden());

  // 音声が使えないとき（iPhone のホーム画面から開いたときなど）は、文字で同じことができる
  await p.evaluate(() => { window.__err = 'service-not-allowed'; }); await p.locator('#tk').click(); await p.waitForTimeout(150);
  assert((await all()).includes('音声認識が使えません')); await p.locator('#vType').fill('メタカリ500リットルに30ppm添加'); await press('決める'); assert((await big()).includes('26 g'));
  await p.evaluate(() => { window.__err = ''; }); await press('閉じる'); console.log('ok 聞き返し・警告・取り消し・文字で入れる');
}
module.exports = { cases, screen };

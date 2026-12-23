/* 話した文から「どの道具を、どの数字で使うか」を決める。画面にも保存にも触らない。外へも送らない。
   決まり：言っていない数字は埋めない（足りなければ need に入れて聞き返す）。どれにも当てはまらなければ unknown を返す。
   使い方：HKVoice.parse(文, {pests:[薬剤名...], counters:[名前...], pending:前の返り値, now:Date}) */
(function (root) {
  'use strict';
  const KN = '〇零一二三四五六七八九十百千万';
  const DG = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 }, UN = { '十': 10, '百': 100, '千': 1000 };
  function toNum(b) {
    let tot = 0, sec = 0, cur = '';
    const val = d => { if (cur === '') return d; const v = /^\d+(\.\d+)?$/.test(cur) ? +cur : NaN; cur = ''; return v; };
    for (const c of b) {
      if (c in UN) sec += val(1) * UN[c];
      else if (c === '万') { const v = sec + val(sec ? 0 : 1); tot += v * 10000; sec = 0; }
      else cur += c in DG ? DG[c] : c;
    }
    return tot + sec + val(0);
  }
  /* 漢数字は、うしろに単位や計算の言葉が来るときだけ数字に直す（「一番」「二次発酵」を守る） */
  const AFTER = /^(リットル|リッター|ヘクト|ミリ|キロ|グラム|パー|%|ppm|ピーピー|倍|分|秒|時|アール|反|町|気圧|バール|度|箱|個|つ|本|回|列|番|ケース|コンテナ|枚|人|足す|たす|引く|ひく|かける|掛ける|割る|わる|プラス|マイナス|ブリックス|点|[Ll]|kg|g|a|房|株|樽|袋|台|センチ)/;
  function canon(t) {
    let s = String(t || '').normalize('NFKC').replace(/[。、!?！？「」]/g, ' ').replace(/エスオー(ツー|2)|so[2₂]/gi, '亜硫酸').trim();
    s = s.replace(/(えーっ?と|えっと|えーと|えと|ええと|んーと|うーんと|うーん|んー|あのー|あのう|そのー|えー+|あー+)/g, ' ').replace(/(^|\s)あの(?=\s|[^\s畑木樽])/g, '$1');
    s = s.replace(/(\d),(?=\d{3})/g, '$1').replace(/([^\d])\s+|\s+(?=[^\d])/g, '$1');
    [['ひと', 1], ['ふた', 2], ['みっ', 3], ['よっ', 4], ['いつ', 5], ['むっ', 6], ['なな', 7], ['やっ', 8], ['ここの', 9]].forEach(([w, n]) => { s = s.replace(new RegExp(w + 'つ', 'g'), n + 'つ'); });
    s = s.replace(new RegExp(`([\\d${KN}])(?:点|てん)(?=[\\d〇零一二三四五六七八九])`, 'g'), '$1.');
    s = s.replace(new RegExp(`[\\d.${KN}]+`, 'g'), (m, i, all) => {
      if (!/[^\d.]/.test(m)) return m;
      const rest = all.slice(i + m.length);
      if (!/\d/.test(m) && (!AFTER.test(rest) && !(rest === '' && m.length > 1)) || /^次/.test(rest)) return m;
      const v = toNum(m.replace(/\.$/, '')); return isFinite(v) ? String(+v.toFixed(6)) : m;
    });
    const R = [
      [/ミリグラム(?:パー|\/|毎|まい)(?:リットル|リッター|L)/gi, 'mg/L'], [/ミリ(?:リットル)?(?:パー|\/)ヘクト(?:リットル)?/g, 'mL/hL'], [/グラム(?:パー|\/|毎|まい)ヘクト(?:リットル)?/g, 'g/hL'], [/グラム(?:パー|\/|毎|まい)(?:リットル|リッター|L)/gi, 'g/L'],
      [/g\/hl/gi, 'g/hL'], [/mg\/l/gi, 'mg/L'], [/ml\/hl/gi, 'mL/hL'], [/g\/l(?![a-z])/gi, 'g/L'],
      [/ミリリットル|ミリリッター|(?<=\d)ml(?![a-z/])/gi, 'mL'], [/ヘクトリットル|ヘクトリッター|(?<=\d)hl(?![a-z])/gi, 'hL'], [/キロリットル|(?<=\d)kl(?![a-z])/gi, 'kL'], [/リットル|リッター|リッタ(?!ー)|ℓ|(?<=\d)l(?![a-z])/gi, 'L'],
      [/ヘクト(?!L|パスカル)/g, 'hL'], [/ピーピーエム|ピーピーM|ppm/gi, 'ppm'], [/パーセント|(?<=\d)パー(?!ル)/g, '%'], [/ヘクタール|(?<=\d)ha(?![a-z])/gi, 'ha'], [/(?<=\d)アール/g, 'a'], [/町歩?(?=[^\s]|$)/g, m => m === '町歩' ? '町' : m],
      [/反歩/g, '反'], [/(?<=\d)キロ(?:グラム)?(?!L|メートル)/g, 'kg'], [/ミリグラム/g, 'mg'], [/(?<=\d)グラム/g, 'g'], [/気圧|(?<=\d)バール|(?<=\d)bar/gi, '気圧'],
      [/ブリックス|ブリクス|brix/gi, 'Brix'], [/ペーハー|ピーエイチ|ピーエッチ|ph(?![a-z])/gi, 'pH'],
      [/(\d+)町(\d+)反/g, (m, a, b) => (+a * 10 + +b) + '反'], [/(\d+)反半/g, (m, a) => (+a + .5) + '反'], [/(\d+)時間半/g, (m, a) => (+a + .5) + '時間'], [/(\d+)分半/g, (m, a) => (+a + .5) + '分'],
    ];
    for (const [a, b] of R) s = s.replace(a, b);
    return s;
  }
  const NUM = '(\\d+(?:\\.\\d+)?)';
  const UNIT = 'g/hL|mg/L|g/L|mL/hL|hL|kL|mL|L|ppm|%|倍|ha|a(?![a-z])|反|町|気圧|kg|mg|g|時間|分|秒|時|度|℃|つ|個|箱|本|ケース|コンテナ|袋|枚|回|房|株|樽|人|列|番|センチ|月|日';
  function qty(s) {
    const out = [], re = new RegExp(NUM + '(' + UNIT + ')?', 'g'); let m;
    while ((m = re.exec(s))) { let v = +m[1], u = m[2] || ''; if (u === 'hL') { v *= 100; u = 'L'; } if (u === 'kL') { v *= 1000; u = 'L'; } out.push({ v: +v.toFixed(6), u, i: m.index, e: m.index + m[0].length }); }
    out.forEach((q, i) => { q.b = s.slice(i ? out[i - 1].e : 0, q.i); q.n = s.slice(q.e, i + 1 < out.length ? out[i + 1].i : s.length); });
    return out;
  }
  const area = q => q.u === 'a' ? q.v : q.u === '反' ? q.v * 10 : q.u === '町' || q.u === 'ha' ? q.v * 100 : null;
  /* 薬剤名：かなの違いと長音をそろえ、「フロアブル」などのうしろを落として探す */
  const kata = s => s.normalize('NFKC').replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96)).toUpperCase().replace(/[ー\s・]/g, '');
  const stem = n => kata(n.replace(/（.*$/, '').replace(/(ドライフロアブル|フロアブル|顆粒水和剤|顆粒水溶剤|水和剤|水溶剤|液剤|乳剤|WDG|SG)+$/g, '').replace(/(20|SG)$/, ''));
  function findPest(raw, names) {
    const s = kata(String(raw || '').replace(/アイシー/g, 'IC')); let best = [], len = 0;
    (names || []).forEach((n, i) => { const k = stem(n); if (k.length > 1 && s.includes(k)) { if (k.length > len) { best = [i]; len = k.length; } else if (k.length === len) best.push(i); } });
    if (!best.length) { /* 「ボルドー」だけなど、名前の一部 */ if (/ボルド/.test(s)) (names || []).forEach((n, i) => { if (/ボルド/.test(kata(n))) best.push(i); }); }
    if (best.length > 1) { const narrow = best.filter(i => { const p = (names[i].match(/（(.*?)）/) || [])[1]; return p && p.split('・').some(w => s.includes(kata(w).slice(0, 3))); }); if (narrow.length === 1) best = narrow; }
    return best;
  }
  const strip = (s, ws) => { ws.forEach(w => { s = s.replace(w, ''); }); return s.replace(/^[はがをにでのとも、。\s]+|[はがをにでのとも、。\s]+$/g, ''); };
  const DONE = /([^\s]た|[込積運進組飲済産摘刻踏沈澄]んだ|[剥はも]いだ|てる|ている|てきた|済み|済|完了|終了|終わり|あり|開始)(よ|ね|わ|な|です|とこ|ところ|から|けど|ぞ|っす)*$/;
  const segDone = raw => String(raw).trim().split(/[\s、。]+/).some(w => w.length > 3 && DONE.test(w) && !/たら$/.test(w));
  const ASK = /(したい|(?<!だい)たい|ください|下さい|教えて|計算|いくら|いくつ|何グラム|何g|何kg|どれくらい|どのくらい|どれだけ|必要|んだけど|ほしい|欲しい|お願い|要る|いるか|いります|つもり|予定|知り|なるの|なるか|どうなる|なきゃ|しよう|けよう|ろう$|何(ミリ|キロ|グラム)|するには|すには|げるには|といて(ね|よ)?$|ておいて(ね|よ)?$)/;
  const WORK = [['剪定', /剪定|せん定/], ['誘引', /誘引/], ['芽かき', /芽かき|芽欠き|メカキ/], ['摘心', /摘心|てき心|摘芯/], ['除葉', /除葉|葉っぱ取り|葉取り/], ['草刈り', /草刈|草を刈|くさかり/], ['施肥', /施肥|肥料|堆肥/], ['片付け', /片付け|片づけ/]];
  const CELLAR = [['除梗・破砕', /除梗|破砕/], ['プレス', /プレス|圧搾|搾汁|搾り|しぼり/], ['酵母添加', /酵母/], ['ピジャージュ', /ピジャージュ|櫂入れ/], ['ルモンタージュ', /ルモンタージュ|ポンピングオーバー/], ['補糖', /補糖|砂糖/], ['亜硫酸添加', /亜硫酸|メタカリ|メタ重/], ['澱引き', /澱引き|おり引き|オリ引き/], ['アッサンブラージュ', /アッサンブラージュ|ブレンド/], ['ティラージュ', /ティラージュ/], ['デゴルジュマン', /デゴルジュマン/]];
  const STAGE = [['萌芽', /萌芽/], ['展葉', /展葉/], ['開花', /開花|花が咲/], ['結実', /結実|実止まり/], ['ベレゾン', /ベレゾン|ベレーゾン|色づき|着色|色づい/], ['成熟', /成熟/], ['落葉', /落葉/]];
  const PLACE = /([A-Za-zＡ-Ｚ\d]+列(?:目)?(?:の?\d+番)?|(?:東|西|南|北|上|下|第\d+)(?:の)?(?:畑|圃場|斜面))/;
  function memo(raw, s, cx, pest) {
    const f = {}, q = qty(s), one = u => q.find(x => x.u === u), r = { intent: 'memo', cat: '', item: '', f, text: raw.replace(/^(記録|メモ)(して|する|に|として|、|:|\s)*/, '').trim() };
    const near = (re, us) => q.find(x => re.test(x.b) && us.includes(x.u)), place = (s.match(PLACE) || [])[1];
    const sprayed = /防除|散布|農薬|消毒|撒い|まい(た|て)|薬剤/.test(s) && !/肥料|堆肥|水を/.test(s);
    if (pest.length || sprayed) { r.cat = '農業'; r.item = '防除'; if (pest.length === 1) f['薬剤'] = cx.pests[pest[0]]; const x = one('倍'), l = one('L'); if (x) f['倍数'] = x.v; if (l) f['散布液(L)'] = l.v; if (place) f['場所・列'] = place; return r; }
    const ph = near(/pH(が|は|を)?$/, ['']), sg = near(/比重(が|は)?$/, ['']), ta = near(/酸(が|は|度)*$/, ['g/L', '']), tmp = near(/温(度)?(が|は)?$|温.{0,3}$/, ['度', '℃', '']), so = one('ppm');
    const bx = q.find(x => /(Brix|糖度|糖)(が|は|で)?$/.test(x.b) && ['', '度', '%'].includes(x.u));
    const cw0 = /(足し|入れ|添加|加え|投入)/.test(s) && CELLAR.find(w => w[1].test(s));
    if (cw0 && !ph && !sg && !tmp) { r.cat = '醸造'; r.item = '醸造作業'; f['作業'] = cw0[0]; const l = one('L'); if (l) f['量(L)'] = l.v; return r; }
    if (ph || sg || tmp || so || /発酵|分析|比重|品温/.test(s) && !/肥料/.test(s) || bx && /タンク|キュベ|樽|果汁|もろみ/.test(s)) {
      if (!/気温/.test(s) || ph || sg || so) {
        r.cat = '醸造'; r.item = '発酵・分析'; if (ph) f['pH'] = ph.v; if (sg) f['比重'] = sg.v; if (tmp) f['品温(℃)'] = tmp.v; if (so && !/総亜硫酸/.test(s)) f['遊離SO₂(ppm)'] = so.v; if (bx) f['Brix'] = bx.v; if (ta && /総酸|酸度/.test(ta.b)) f['総酸(g/L)'] = ta.v;
        const al = q.find(x => /アルコール(度数)?(が|は)?$/.test(x.b)); if (al) f['アルコール(%)'] = al.v; const tk = s.match(/((?:タンク|キュベ|樽)(?:の)?[A-Za-z\d]+(?:番)?|[A-Za-z\d]+番?(?:タンク|キュベ|樽))/); if (tk) f['キュベ・タンク'] = tk[1]; return r;
      }
    }
    if (/瓶詰め|びん詰め/.test(s)) { r.cat = '醸造'; r.item = '瓶詰め'; const b = one('本'); if (b) f['本数'] = b.v; return r; }
    const cw = CELLAR.find(w => w[1].test(s)); if (cw) { r.cat = '醸造'; r.item = '醸造作業'; f['作業'] = cw[0]; const l = one('L'); if (l) f['量(L)'] = l.v; return r; }
    if (/収穫(?!前|まで|予定)|収量|取れた|採れた|穫れた/.test(s)) { r.cat = '農業'; r.item = '収穫'; const k = one('kg'), c = one('コンテナ') || q.find(x => /コンテナ$/.test(x.b)) || one('箱') || one('ケース'); if (k) f['重さ(kg)'] = k.v; if (c) f['コンテナ'] = c.v; if (bx) f['Brix'] = bx.v; if (place) f['場所・列'] = place; return r; }
    if (one('kg') && !/肥料|堆肥|石灰|まい|撒/.test(s) || /(とり|採り|取り|獲り|摘み|もぎ)(終|きっ)|摘んだ/.test(s) && !/葉|芽|草/.test(s)) { r.cat = '農業'; r.item = '収穫'; const k = one('kg'), c = one('コンテナ') || one('箱') || one('ケース'); if (k) f['重さ(kg)'] = k.v; if (c) f['コンテナ'] = c.v; if (bx) f['Brix'] = bx.v; if (place) f['場所・列'] = place; return r; }
    if (bx || ta) { r.cat = '醸造'; r.item = '発酵・分析'; if (bx) f['Brix'] = bx.v; if (ta) f['総酸(g/L)'] = ta.v; return r; }
    const mat = NAMES.find(n => n[1].test(s)); if (mat && DONE.test(s)) { r.cat = '醸造'; r.item = '醸造作業'; f['作業'] = 'その他'; const l = one('L'); if (l) f['量(L)'] = l.v; return r; }
    const w = WORK.find(w => w[1].test(s)) || ((DONE.test(s) || segDone(raw)) && /摘房|摘粒|袋(かけ|掛け)|傘(かけ|掛け)|笠(かけ|掛け)|副梢|灌水|水やり|定植|植え|耕|ネット|支柱|雨よけ|被覆|枝拾|粗皮|ビニール/.test(s) ? ['その他'] : null); if (w) { r.cat = '農業'; r.item = '作業'; f['作業'] = w[0]; if (place) f['場所・列'] = place; const h = one('時間'), mi = one('分'), p = one('人'); if (h) f['時間(h)'] = h.v; else if (mi) f['時間(h)'] = +(mi.v / 60).toFixed(2); if (p) f['人数'] = p.v; return r; }
    const st = STAGE.find(w => w[1].test(s)), dis = s.match(/(べと病|うどんこ病?|灰色かび病?|灰カビ|晩腐病|黒とう病|褐斑病|さび病|ハダニ|カメムシ|コガネムシ|スカシバ|ヨコバイ|スリップス|アブラムシ|鳥害|シカ|鹿|アライグマ|病気|虫食い)/);
    if (st || dis || /新梢|葉っぱ|葉の|葉が|実が|房が|芽が|花が|粒が|樹勢|枝が|センチ|副梢|巻きひげ/.test(s)) { r.cat = '農業'; r.item = '生育観察'; if (st) f['生育ステージ'] = st[0]; if (dis) f['病害虫'] = dis[1]; if (place) f['品種・場所'] = place; return r; }
    if (/タンク|樽|キュベ|ワイン|醸造|澱|もろみ|果汁/.test(s)) r.cat = '醸造'; else if (/畑|圃場|列|棚|垣根|支柱|ワイヤー|雑草|土|霜|苗/.test(s)) r.cat = '農業';
    if (r.cat === '農業' && DONE.test(s) && /(直した|張|立て|植え|作業|掃除|修理|交換|終わ)/.test(s)) { r.item = '作業'; f['作業'] = 'その他'; if (place) f['場所・列'] = place; }
    return r;
  }
  /* 計算ごとの必要な値と、聞き返しの言葉 */
  const NEED = {
    pest: a => [a.x == null && 'x', a.l == null && a.a == null && 'l', a.l == null && a.a != null && a.per10a == null && 'per10a'],
    so2: a => [a.l == null && 'l', a.target == null && 'target', !a.add && a.current == null && 'current'],
    sugar: a => [a.l == null && 'l', a.brix == null && 'brix', a.target == null && 'target'],
    sparkling: a => [a.l == null && 'l', a.atm == null && 'atm', a.rs == null && 'rs'],
    dose: a => [a.l == null && 'l', a.amount == null && 'amount'],
    blend: a => [(a.rows || []).length < 2 && 'rows', (a.rows || []).some(o => o.l == null) && 'rowl'],
    timer: a => [!a.op && !a.sec && 'sec'], alarm: a => [!a.time && 'time'], counter: a => [!a.name && 'name'],
  };
  const fin = r => { r.need = (NEED[r.intent] ? NEED[r.intent](r) : []).filter(Boolean); return r; };
  const val = (q, us) => { const x = q.find(x => us.includes(x.u)); return x ? x.v : undefined; };
  const set = (o, k, v) => { if (v !== undefined && v !== null && isFinite(v)) o[k] = v; };
  function clock(s, now) {
    const m = s.match(/(午前|午後|朝|昼|夕方|夜|今晩|明日の朝|あしたの朝|明け方)?の?(\d{1,2})(?:時(?:(\d{1,2})分?|(半))?|:(\d{2}))(?!間)/);
    if (!m) return /正午/.test(s) ? '12:00' : null;
    let h = +m[2]; const mi = m[4] ? 30 : +(m[3] || m[5] || 0); if (h > 24 || mi > 59) return null; if (h === 24) h = 0;
    const pm = /午後|昼|夕方|夜|今晩/.test(m[1] || ''), am = /午前|朝|明け方/.test(m[1] || '') || /目覚まし|起こして/.test(s);
    if (pm && h < 12 && !(m[1] === '昼' && h > 5)) h += 12;
    /* 「3時に教えて」は、これから先に来るほう */
    if (!pm && !am && h >= 1 && h <= 11 && !m[5]) { const n = now.getHours() * 60 + now.getMinutes(), t = h * 60 + mi; if (t <= n && t + 720 > n) h += 12; }
    return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }
  function calcExpr(s) {
    let e = s.replace(/(って|は|の答え)?(いくつ|いくら|なんぼ|何になる|どう|計算して).*$/, '').replace(/(引い|足し|割っ)たら/g, m => ({ 引: '引く', 足: '足す', 割: '割る' })[m[0]]).replace(/(かけ|掛け)たら/g, 'かける');
    const m2 = e.match(/^(\d+(?:\.\d+)?)(から|に|と|を)(\d+(?:\.\d+)?)(を|で)?(引く|ひく|足す|たす|かける|掛ける|割る|わる)/);
    if (m2) { const o = { 引: '-', ひ: '-', 足: '+', た: '+', か: '*', 掛: '*', 割: '/', わ: '/' }[m2[5][0]]; if ((o === '-') === (m2[2] === 'から') && !(o === '/' && m2[2] !== 'を') && !/\d/.test(e.slice(m2[0].length))) return m2[1] + o + m2[3]; }
    e = e.replace(/(足す|たす|プラス)/g, '+').replace(/(引く|ひく|マイナス)/g, '-').replace(/(かける|掛ける|×|x(?=\d))/g, '*').replace(/(割る|わる|÷)/g, '/').replace(/(は|って|を|いくつ|いくら|何|計算|して|する|教えて|ください|=|イコール|です|か)+$/g, '');
    e = e.replace(/^(計算|電卓)(して|で)?/, '');
    return /^-?\d+(\.\d+)?([-+*/]\d+(\.\d+)?)+$/.test(e) ? e : null;
  }
  function so2(s, q) {
    const r = { intent: 'so2' }; set(r, 'l', val(q, ['L']));
    /* どちらが今で、どちらが目標かは、前後の言葉で決める。決められなければ空けておいて聞き返す */
    const p = q.filter(x => x.u === 'ppm' || x.u === '' && (/(今|現在|いま|目標|狙い|遊離|フリー|から|測定値|実測)/.test(x.b) || /^(から|まで|を目標|に(したい|する|戻|上げ))/.test(x.n) || x.u === '' && /亜硫酸(は|が)?$/.test(x.b)));
    const now = x => /(今|現在|いま|実測|測定値|分析値|測ったら|元)[^目狙]*$/.test(x.b) || /^(しか|ある|あって|入って|から|だけど|なんだけど|まで(落|下|減)|に(落|下が|減))/.test(x.n);
    const aim = x => /(目標|狙い|めざ|目指)[^今現]*$/.test(x.b) || /^(まで(?!落|下|減)|に(?!落|下が|減)|狙|目標|を(目標|狙|目指|めざ)|くらいに|ぐらいに|ほど?に)/.test(x.n);
    const zero = /(亜硫酸|遊離|フリー|今|現在|まだ)[^\d]{0,8}(ゼロ|無し|なし|入ってない|入れてない|無添加)|(ゼロ|0)から/.test(s);
    let nw = p.filter(x => now(x) && !aim(x)), am = p.filter(x => aim(x) && !now(x)), rest = p.filter(x => !nw.includes(x) && !am.includes(x));
    if (p.length === 2) { if (am.length === 1 && !nw.length) nw = rest; else if (nw.length === 1 && !am.length) am = rest; }
    if (am.length === 1) r.target = am[0].v; if (nw.length === 1) r.current = nw[0].v;
    if (p.length === 1 && !am.length && !nw.length) { r.target = p[0].v; if (/添加|足|分|加え|入れ/.test(s)) r.add = true; }
    if (r.current == null && zero) { r.current = 0; delete r.add; }
    return fin(r);
  }
  function pest(s, q, cx, hit) {
    const r = { intent: 'pest', pest: hit.length === 1 ? hit[0] : null, choices: hit.length > 1 ? hit : [] };
    set(r, 'x', val(q, ['倍']));
    let t = s, m;
    if ((m = t.match(new RegExp(`(?:10a|1反|反)(?:あたり|当たり|当り|当|につき|に)(?:は|で|が)?${NUM}L`))) || (qty(t).filter(x => area(x) != null).length > 1 && (m = t.match(new RegExp(`10a(?:で|は)?${NUM}L`))))) { r.per10a = +m[1]; t = t.replace(m[0], ' '); }
    if (r.per10a == null && (m = t.match(new RegExp(`(^|[^\\d.])(?:反|10a)(?:で|に|は)?${NUM}L`)))) { r.per10a = +m[2]; t = t.replace(m[0], ' '); }
    if ((m = t.match(new RegExp(`(?:タンク|スプレーヤー|スピスプ|SS|動噴|噴霧器)(?:容量|の容量|の大きさ)?(?:が|は|に|で)?${NUM}(?:L|(?=なん|だけど|で))`, 'i'))) || (m = t.match(new RegExp(`${NUM}L(?:の)?(?:タンク|スプレーヤー|スピスプ|SS|動噴|噴霧器)`, 'i')))) { r.tank = +m[1]; t = t.replace(m[0], ' '); }
    const q2 = qty(t); set(r, 'l', val(q2, ['L'])); const ar = q2.find(x => area(x) != null); if (ar) r.a = area(ar);
    if (r.l != null && r.a != null && r.per10a == null) delete r.a; /* 全体の液量を言っていればそれを使う */
    if (r.l == null && r.a == null && r.tank != null) r.l = r.tank; /* タンク1杯分 */
    return fin(r);
  }
  const NAMES = [['ベントナイト', /ベントナイト/], ['酵母', /酵母|イースト/], ['酵母栄養剤', /栄養剤|DAP|ダップ/i], ['乳酸菌', /乳酸菌|MLF|マロ/i], ['酵素', /酵素|ペクチナーゼ/], ['タンニン', /タンニン/], ['酒石酸', /酒石酸/], ['清澄剤', /清澄剤|卵白|ゼラチン|PVPP/i]];
  function dose(s, q) {
    const r = { intent: 'dose' }; let t = s, m;
    if ((m = t.match(new RegExp(`(1?hL|100L|1L|L)(?:あたり|当たり|当り|につき)${NUM}(mg|mL|ミリ|g)`))) || (m = t.match(new RegExp(`(1hL)に${NUM}(mL|g)`)))) {
      const per = /^1?L$/.test(m[1]) ? 'L' : 'hL', u = { 'g|hL': 'ghl', 'mg|L': 'mgl', 'g|L': 'gl', 'mL|hL': 'mlhl', 'ミリ|hL': 'mlhl' }[m[3] + '|' + per]; if (u) { r.unit = u; r.amount = +m[2]; t = t.replace(m[0], ' '); }
    }
    /* 「ヘクトリットル20グラム」「リッター2グラム」「100リットルに3ミリの割合」 */
    if (r.amount == null && ((m = t.match(new RegExp(`(?:^|[^\\d.])(hL|L)(?:に|で|は)?${NUM}(mg|mL|ミリ|g)`))) || (m = t.match(new RegExp(`(?<![\\d.])(1hL|100L|1L)(?:に|で|は|につき)?${NUM}(mg|mL|ミリ|g)(?=(?:の|という)?割合|ずつ|の比率|で|今回|(?:が|って)決まり)`))))) {
      const per = /^1?L$/.test(m[1]) ? 'L' : 'hL', u = { 'g|hL': 'ghl', 'mg|L': 'mgl', 'g|L': 'gl', 'mL|hL': 'mlhl', 'ミリ|hL': 'mlhl' }[m[3] + '|' + per]; if (u) { r.unit = u; r.amount = +m[2]; t = t.replace(m[0], ' '); }
    }
    const q2 = qty(t), d = q2.find(x => ['g/hL', 'mg/L', 'g/L', 'mL/hL', 'ppm'].includes(x.u));
    if (r.amount == null && d) { r.amount = d.v; r.unit = { 'g/hL': 'ghl', 'mg/L': 'mgl', 'ppm': 'mgl', 'g/L': 'gl', 'mL/hL': 'mlhl' }[d.u]; }
    set(r, 'l', val(q2, ['L'])); const n = NAMES.find(n => n[1].test(s)); if (n) r.name = s.match(n[1])[0];
    return fin(r);
  }
  function blend(s, q) {
    /* 数字ごとに、量・アルコール・酸のどれかを決める。濃さと量のどちらを先に言っても、1つ分ずつ組にする */
    const rows = [], kind = x => x.u === 'L' ? 'l' : x.u === 'g/L' || x.u === '' && /酸(度|は|が|を|の)?$/.test(x.b) ? 't' : x.u === '%' || x.u === '度' || x.u === '' && /アルコール(度数)?(は|が|を|の)?$/.test(x.b) ? 'a' : null;
    const ks = q.map(x => [kind(x), x.v]).filter(x => x[0]), lead = ks.length && ks[0][0] !== 'l'; let cur = {};
    for (const [k, v] of ks) {
      if (!lead && k === 'l' && cur.l != null) { rows.push(cur); cur = {}; }
      if (lead && k === 'a' && cur.a != null) { rows.push(cur); cur = {}; }
      cur[k] = v;
      if (lead && k === 'l') { rows.push(cur); cur = {}; }
    }
    if (cur.l != null || cur.a != null) rows.push(cur);
    /* 「14のほうは220L」：先に言った度数を指して量を足す */
    q.forEach((x, i) => { const nx = q[i + 1]; if (x.u === '' && /^の(ほう|方)/.test(x.n) && nx && nx.u === 'L') { const o = rows.find(o => o.a === x.v), w = rows.find(o => o !== undefined && o.l === nx.v); if (o && w && o !== w) { delete w.l; o.l = nx.v; } } });
    return fin({ intent: 'blend', rows: rows.map(o => ({ ...o })) });
  }
  function counter(s, raw, q, cx) {
    const minus = /減ら|マイナス|引い|引く|ひいて/.test(s), x = q[q.length - 1], n = x ? x.v : 1, known = (cx.counters || []).filter(c => c && canon(s).includes(canon(c))).sort((a, b) => b.length - a.length)[0];
    let name = known || strip(s.replace(new RegExp(NUM + '(' + UNIT + ')?', 'g'), ''), [/カウンター|カウント/g, /(追加|足し|増やし|減らし|引い|数え|プラス|マイナス|入れ)(して|といて|ておいて|て|とく|る|する)?/g, /(して|する|お願い|ください|さらに|もう|あと|した|分|の数|といて)/g]);
    if (!name && x && ['コンテナ', '箱', 'ケース', '袋', '樽'].includes(x.u)) name = x.u;
    return fin({ intent: 'counter', name, delta: minus ? -n : n });
  }
  function timerLabel(s) { return strip(s.replace(new RegExp(NUM + '(時間|分|秒)', 'g'), ''), [/タイマー/g, /(後|あと|経ったら|たったら|したら|で|に)?(教えて|知らせて|鳴らして|呼んで|お知らせして|通知して)/g, /(スタート|開始|セット|かけて|始めて|はじめて|動かして|お願い|計って|測って|はかって|入れて|作って|して|ください|後に|経ったら|たったら)/g, /^(後|あと)|(後|あと)$/g]).replace(/^の|の$/g, ''); }
  function detect(raw, cx) {
    const s = canon(raw), q = qty(s), hit = findPest(raw, cx.pests), has = re => re.test(s), done = !ASK.test(s) && (DONE.test(s) || /使ったの|(散布|防除|作業|収穫)(が|は)?(完了|終了|済)|(始まった|終わった|出てきた)(?!ら)/.test(s) || segDone(raw));
    if (!s) return { intent: 'unknown' };
    if (has(/(何が|なにが|何を)(できる|出来る)|できること|頼める|どんなこと|使い方|(どう|どうやって)(使|つか|話|言)|何て言えば|(何|なに)を?(して|やって)くれる|どんなアプリ|なんて言えば|ヘルプ/)) return { intent: 'help' };
    if (has(/^(記録|メモ)/) && !has(/^(記録|メモ)(を)?(見せて|開いて|一覧)/) && s.replace(/^(記録|メモ)(して|する|に|として)*/, '')) return memo(raw, s, cx, hit);
    /* 時間もの */
    if (has(/ストップウォッチ|計測|ラップ/) || has(/^(スタート|ストップ|開始|停止)(して)?$/)) { const op = has(/ラップ/) ? 'lap' : has(/リセット|ゼロに|0に/) ? 'reset' : has(/止め|停止|ストップ(?!ウォッチ)|終了|終わ/) ? 'stop' : 'start'; return { intent: 'stopwatch', op, need: [] }; }
    if (!q.some(x => ['時間', '分', '秒'].includes(x.u)) && has(/(時間|タイム).{0,3}(測|計|はか)|(測|計|はか)(り|る|るの)?(始め|はじめ|スタート|開始)/)) return { intent: 'stopwatch', op: has(/止め|終|ストップ/) ? 'stop' : 'start', need: [] };
    if (has(/タイマー/) && has(/(止め|消し|消す|停止|ストップ|キャンセル|取り消)/)) return { intent: 'timer', op: 'stop', need: [] };
    const dur = q.filter(x => ['時間', '分', '秒'].includes(x.u)), sec = dur.reduce((a, x) => a + x.v * { '時間': 3600, '分': 60, '秒': 1 }[x.u], 0), tell = has(/教えて|知らせ|声(を)?(かけ|掛け)|合図|言って(ね|くれ|ください|ほしい|$)|鳴らして|呼んで|起こして|通知/);
    const at = clock(s, cx.now || new Date());
    if (has(/アラーム|目覚まし/) || at && (tell || has(/になったら/)) && !has(/タイマー/)) { const lb = strip(s, [/(明日の朝|午前|午後|朝|昼|夕方|夜|今晩|明け方)?の?\d{1,2}(時(\d{1,2}分?|半)?|:\d{2})/g, /正午/g, /アラーム/g, /(になったら|教えて|知らせて|鳴らして|呼んで|起こして|お知らせ|通知|かけて|セット|入れて|お願い|ください|して)/g]).replace(/^の|の$|(の)?時間$/g, ''); return fin({ intent: 'alarm', time: at, label: lb }); }
    if (has(/タイマー/) || sec && !at && (tell && /(鳴らして|教えて|知らせて|呼んで)/.test(s) || !done) && (tell || has(/(分|秒|時間)(後|あと|経|たった|測|計|はか)/) || has(/(測|計|はか)(って|る)(て|もらえる|もらえます|くれる|くれます|ほしい|ね|よ|か)*$/))) return fin({ intent: 'timer', sec: sec || undefined, label: timerLabel(s) });
    if (sec && !at && tell) return fin({ intent: 'timer', sec, label: timerLabel(s) });
    /* 済んだことの記録。計算の頼みと紛らわしいので先に見る */
    const count = (has(/(もう|さらに|あと)\d+(個|つ|箱|ケース|コンテナ|袋)/) || has(/(追加|足して|増やして|減らして|(引い|足し|増やし|減らし)と|プラス\d|マイナス\d|カウント|カウンター|数えて)/)) && !hit.length && !q.some(x => ['L', 'ppm', '%', '倍', 'g/hL', 'mg/L', 'g/L', 'mL/hL', 'g', 'kg', '気圧'].includes(x.u)) && !/\d[-+*/]\d/.test(calcExpr(s) || '');
    if (count) return counter(s, raw, q, cx);
    if (done) { const m = memo(raw, s, cx, hit); if (m.item || m.cat) return m; }
    /* 計算 */
    const nL = q.filter(x => x.u === 'L').length, mixed = has(/混ぜ|まぜ|ブレンド|合わせ|一緒に|アッサンブラージュ/) || has(/足す|加え/) && nL > 1;
    if (mixed && !has(/亜硫酸|メタカリ|補糖|砂糖/) && !hit.length && (nL > 1 || q.filter(x => x.u === '%' || x.u === '度').length > 1 || has(/計算|ブレンド|アッサンブラージュ/))) return blend(s, q);
    if (has(/気圧|瓶内|ティラージュ|スパークリング|泡/)) { const r = { intent: 'sparkling' }; set(r, 'l', val(q, ['L'])); set(r, 'atm', val(q, ['気圧'])); const rs = q.find(x => /残糖/.test(x.b) || x.u === 'g/L'); if (rs) r.rs = rs.v; else if (has(/残糖.{0,3}(ゼロ|なし|無し|ない)|ドライ/)) r.rs = 0; if (r.atm != null || r.l != null || has(/計算|補糖|砂糖|糖/)) return fin(r); }
    if (has(/亜硫酸|メタカリ|メタ重|ピロ亜|あ硫酸|アリュウサン|ありゅうさん/)) return so2(s, q);
    if (q.some(x => x.u === '倍') || hit.length || has(/農薬|希釈/)) return pest(s, q, cx, hit);
    if (q.some(x => x.u === 'ppm') && has(/上げ|まで|したい|足し|目標/) && !NAMES.some(n => n[1].test(s))) return so2(s, q);
    if (has(/補糖|砂糖|ほとう|糖を足|加糖/) || has(/Brix|糖度/) && has(/アルコール|%/) && (ASK.test(s) || has(/上げ|目標|狙/))) {
      const r = { intent: 'sugar' }; set(r, 'l', val(q, ['L'])); const b = q.find(x => /(Brix|糖度|糖)[^\d]{0,4}$/.test(x.b) && x.u !== 'L') || q.find(x => /^Brix/.test(x.n) && ['', '度'].includes(x.u)) || q.find(x => x.u === '度' && !/アルコール/.test(x.b)); if (b) r.brix = b.v;
      const t = q.find(x => x !== b && (x.u === '%' || x.u === '度' || x.u === '' && /アルコール|目標/.test(x.b))); if (t) r.target = t.v; return fin(r);
    }
    if (q.some(x => ['g/hL', 'mg/L', 'mL/hL', 'g/L'].includes(x.u)) || NAMES.some(n => n[1].test(s)) && (has(/(L|hL)(あたり|当たり|につき)/) || ASK.test(s) || q.some(x => x.u === 'L'))) return dose(s, q);
    const ex = calcExpr(s); if (ex) return { intent: 'calc', expr: ex, need: [] };
    /* 残りは、畑や蔵の言葉があるときだけ記録にする */
    if (!ASK.test(s) && !has(/(かな|だろう|でしょう|ですか|の\?|ますか|っけ)$/)) { const m = memo(raw, s, cx, hit); if (m.item && (done || q.length || Object.keys(m.f).length)) return m; }
    return { intent: 'unknown' };
  }
  /* 聞き返しへの答え：足りない値だけを埋める */
  function answer(raw, p, cx) {
    const s = canon(raw), q = qty(s), r = JSON.parse(JSON.stringify(p)), k = p.need[0];
    if (k === 'name') { r.name = raw.trim(); return fin(r); }
    if (k === 'time') { r.time = clock(s, cx.now || new Date()); return r.time ? fin(r) : null; }
    if (k === 'sec') { const d = q.filter(x => ['時間', '分', '秒'].includes(x.u)).reduce((a, x) => a + x.v * { '時間': 3600, '分': 60, '秒': 1 }[x.u], 0); if (!d) return null; r.sec = d; return fin(r); }
    if (k === 'rowl') { const c = q.filter(x => x.u === 'L' || x.u === ''); if (c.length !== 1) return null; r.rows.find(o => o.l == null).l = c[0].v; return fin(r); }
    if (k === 'rows') { const b = blend(s, q); if (!b.rows.length) return null; r.rows = (p.rows || []).concat(b.rows); return fin(r); }
    if (k === 'l' && p.intent === 'pest') { const n = pest(s, q, cx, []); if (n.l != null || n.a != null) { ['l', 'a', 'per10a', 'tank'].forEach(x => { if (n[x] != null) r[x] = n[x]; }); return fin(r); } }
    if (k === 'amount') { const d = dose(s, q); if (d.amount == null) return null; r.amount = d.amount; r.unit = d.unit; return fin(r); }
    const U = { l: ['L', ''], per10a: ['L', ''], x: ['倍', ''], target: ['ppm', '%', '度', ''], current: ['ppm', ''], brix: ['度', '', '%'], atm: ['気圧', ''], rs: ['g/L', 'g', ''] }[k] || [''];
    if ((k === 'current' || k === 'rs') && /^(ゼロ|0|なし|無し|ない|入ってない|分からない|わからない)/.test(s)) { r[k] = 0; return fin(r); }
    const c = q.filter(x => U.includes(x.u)); if (c.length !== 1) return null;
    r[k] = c[0].v; return fin(r);
  }
  /* 計算で使わなかった数字。取り違えのしるしなので、画面で知らせる */
  function unusedNums(raw, r) {
    if (!['pest', 'so2', 'sugar', 'sparkling', 'dose', 'blend'].includes(r.intent)) return [];
    let s = canon(raw).replace(/(10a|1反|反|1?hL|100L|1L|1hL)(?=(あたり|当たり|当り|当|につき|に\d))/g, ' ').replace(/(IC)?ボルドー?(液)?(66|48)[A-Za-z]?/g, ' ').replace(/ミギワ20|ミギワ2十/g, ' ');
    const have = [], walk = v => { if (typeof v === 'number') have.push(v); else if (v && typeof v === 'object') for (const k in v) if (k !== 'pest' && k !== 'choices') walk(v[k]); }; walk(r); if (r.a != null) have.push(r.a / 10, r.a / 100, r.a);
    return qty(s).filter(x => !['日', '月', '番', '列', 'つ', '個'].includes(x.u) && !have.some(h => Math.abs(h - x.v) < 1e-6) && !(x.u === 'a' && x.v === 10)).map(x => x.v + x.u);
  }
  function command(raw) {
    const s = canon(raw).replace(/(お願い(します)?|ください|ね|よ)$/, '');
    if (/^(これ|それ|今の|この結果)?(を|で)?(記録|保存)(して|する|しといて|しておいて|で)?$/.test(s)) return 'save';
    if (/^(これ|それ|今の)?(を|は)?(取り消し|取り消|取消|キャンセル|違う|ちがう|間違い|間違えた|やめて?|やめる|なし)(て|して|する|た)?$/.test(s)) return 'undo';
    if (/^(閉じ(て|る)|とじて|戻(って|る)|もどる|終わり|オッケー|OK|了解)$/i.test(s)) return 'close';
    return null;
  }
  function parse(raw, cx) {
    cx = cx || {}; const c = command(raw); if (c) return { intent: 'command', op: c, need: [] };
    const d = detect(raw, cx);
    if (cx.pending && cx.pending.need && cx.pending.need.length) {
      const fresh = d.intent !== 'unknown' && d.intent !== 'memo' && d.intent !== cx.pending.intent && !(cx.pending.intent === 'pest' && d.intent === 'dose');
      if (!fresh) { const a = answer(raw, cx.pending, cx); if (a) return a; }
      if (d.intent === 'unknown') return { ...cx.pending, again: true };
    }
    if (!d.need) d.need = [];
    const un = unusedNums(raw, d); if (un.length) d.unused = un;
    return d;
  }
  /* 道具を動かしてよいか。数字も頼む言葉も無い計算と、項目の決まらない記録は、聞き違いかもしれないので動かさない */
  const sure = (r, t) => !(r.intent === 'unknown' || r.intent === 'command' || r.intent === 'memo' && !r.item || ['so2', 'sugar', 'sparkling', 'dose', 'blend', 'pest'].includes(r.intent) && !/[\d一二三四五六七八九十百千]|計算|どれ|何|量|いくつ|いくら/.test(t));
  const api = { sure, parse, canon, findPest, fin };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HKVoice = api;
})(typeof self !== 'undefined' ? self : this);

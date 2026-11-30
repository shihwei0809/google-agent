// 國小 1–6 年級數學動態無限出題引擎 (108 單元：每年級上/下學期各 9 單元，對齊 108 課綱)
window.MATH_CURRICULUM = (() => {
  'use strict';

  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
  const lcm = (a, b) => (a * b) / gcd(a, b);

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function makeChoices(ans, candidates) {
    const set = new Set([String(ans)]);
    for (const c of candidates) {
      if (set.size >= 4) break;
      const s = String(c);
      if (s !== String(ans) && !s.includes('NaN')) set.add(s);
    }
    let delta = 1;
    while (set.size < 4) {
      const num = Number(ans);
      if (!Number.isNaN(num)) {
        const cand = num + (delta % 2 === 0 ? delta : -delta);
        if (cand >= 0) set.add(String(cand));
      } else {
        set.add(`${ans} (${delta})`);
      }
      delta++;
    }
    return shuffle([...set]);
  }

  function svgRect(w, h, unit = 'cm') {
    return `<svg viewBox="0 0 220 120" class="math-svg"><rect x="45" y="22" width="120" height="66" rx="6" fill="#ffd8a8" stroke="#e8590c" stroke-width="3"/><text x="105" y="16" text-anchor="middle" font-size="13" font-weight="bold" fill="#2b2d42">${w} ${unit}</text><text x="176" y="59" font-size="13" font-weight="bold" fill="#2b2d42">${h} ${unit}</text></svg>`;
  }
  function svgTriangle(b, h) {
    return `<svg viewBox="0 0 220 120" class="math-svg"><polygon points="40,95 180,95 110,22" fill="#d0ebff" stroke="#1971c2" stroke-width="3"/><line x1="110" y1="22" x2="110" y2="95" stroke="#e03131" stroke-width="2" stroke-dasharray="4"/><text x="110" y="112" text-anchor="middle" font-size="12" font-weight="bold">底 ${b} cm</text><text x="122" y="65" font-size="12" font-weight="bold" fill="#e03131">高 ${h} cm</text></svg>`;
  }
  function svgDots(a, b) {
    let dots = '';
    for (let i = 0; i < Math.min(a, 20); i++) dots += `<circle cx="${20 + (i % 10) * 18}" cy="${22 + Math.floor(i / 10) * 20}" r="6.5" fill="#ff6b6b"/>`;
    for (let j = 0; j < Math.min(b, 20); j++) dots += `<circle cx="${20 + (j % 10) * 18}" cy="${68 + Math.floor(j / 10) * 20}" r="6.5" fill="#339af0"/>`;
    return `<svg viewBox="0 0 220 110" class="math-svg">${dots}</svg>`;
  }
  function svgClock(hour, minute) {
    const hAngle = ((hour % 12) + minute / 60) * 30 - 90;
    const mAngle = minute * 6 - 90;
    const hx = 60 + Math.cos(hAngle * Math.PI / 180) * 24, hy = 60 + Math.sin(hAngle * Math.PI / 180) * 24;
    const mx = 60 + Math.cos(mAngle * Math.PI / 180) * 36, my = 60 + Math.sin(mAngle * Math.PI / 180) * 36;
    return `<svg viewBox="0 0 120 120" class="math-svg"><circle cx="60" cy="60" r="48" fill="#fff9db" stroke="#f08c00" stroke-width="4"/><text x="60" y="22" text-anchor="middle" font-size="11" font-weight="bold">12</text><text x="98" y="64" text-anchor="middle" font-size="11" font-weight="bold">3</text><text x="60" y="103" text-anchor="middle" font-size="11" font-weight="bold">6</text><text x="22" y="64" text-anchor="middle" font-size="11" font-weight="bold">9</text><line x1="60" y1="60" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}" stroke="#2b2d42" stroke-width="4" stroke-linecap="round"/><line x1="60" y1="60" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" stroke="#e03131" stroke-width="2.5" stroke-linecap="round"/><circle cx="60" cy="60" r="3.5" fill="#2b2d42"/></svg>`;
  }
  function svgPizza(num, den) {
    const cx = 60, cy = 60, r = 44;
    let slices = '';
    for (let i = 0; i < den; i++) {
      const a1 = (i * 2 * Math.PI) / den - Math.PI / 2, a2 = ((i + 1) * 2 * Math.PI) / den - Math.PI / 2;
      const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1), x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
      const large = (2 * Math.PI / den) > Math.PI ? 1 : 0;
      slices += `<path d="M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${i < num ? '#ffa94d' : '#fff3bf'}" stroke="#d9480f" stroke-width="2"/>`;
    }
    return `<svg viewBox="0 0 120 120" class="math-svg">${slices}</svg>`;
  }
  function svgCircle(r) {
    return `<svg viewBox="0 0 140 120" class="math-svg"><circle cx="70" cy="60" r="42" fill="#d0ebff" stroke="#1971c2" stroke-width="3"/><line x1="70" y1="60" x2="112" y2="60" stroke="#e03131" stroke-width="2.5"/><text x="91" y="54" text-anchor="middle" font-size="12" font-weight="bold" fill="#e03131">r=${r}</text></svg>`;
  }

  // 共用動態題型工廠（每個模式皆可產生 25+ 不重複題目）
  const G = {
    count10: () => { const a = rand(1, 5), b = rand(1, 5), ans = a + b; return { prompt: `數數看：${a} 顆紅球加上 ${b} 顆藍球共有幾顆？`, speakText: `${a} 加 ${b} 共有幾顆`, visualSvg: svgDots(a, b), choices: makeChoices(ans, [ans + 1, Math.max(1, ans - 1), ans + 2]), answer: String(ans), explain: `${a} + ${b} = ${ans} 顆。` }; },
    cmpLen: () => { const a = rand(3, 18), b = rand(2, 17); const diff = Math.abs(a - b) || 1; const hi = Math.max(a, b + (a === b ? 1 : 0)), lo = Math.min(a, b); const ans = hi - lo; return { prompt: `紅鉛筆長 ${hi} 公分，藍鉛筆長 ${lo} 公分，兩枝相差幾公分？`, speakText: `${hi} 公分和 ${lo} 公分相差幾公分`, choices: makeChoices(ans, [hi + lo, ans + 1, Math.max(1, ans - 1)]), answer: String(ans), explain: `${hi} − ${lo} = ${ans} 公分。` }; },
    ordinal: () => { const item = ['冰淇淋', '盪鞦韆', '小火車', '溜滑梯', '領獎品'][rand(0, 4)], f = rand(1, 14), ans = f + 1; return { prompt: `排隊玩${item}，小明前面有 ${f} 個人，小明排在第幾個？`, speakText: `小明前面有 ${f} 個人，排在第幾個`, choices: makeChoices(ans, [f, f + 2, Math.max(1, f - 1)]), answer: String(ans), explain: `${f} + 1 = 第 ${ans} 個。` }; },
    split10: () => { const t = rand(5, 10), p = rand(1, t - 1), ans = t - p; return { prompt: `${t} 可以分成 ${p} 和多少？`, speakText: `${t} 可以分成 ${p} 和多少`, visualSvg: svgDots(p, ans), choices: makeChoices(ans, [ans + 1, Math.max(0, ans - 1), t]), answer: String(ans), explain: `${p} + ${ans} = ${t}。` }; },
    addRange: (minA, maxA, minB, maxB) => () => { const a = rand(minA, maxA), b = rand(minB, maxB), ans = a + b; return { prompt: `${a} + ${b} = ？`, speakText: `${a} 加 ${b} 等於多少`, choices: makeChoices(ans, [ans + 1, Math.max(0, ans - 1), ans + 10]), answer: String(ans), explain: `${a} + ${b} = ${ans}。` }; },
    subRange: (minA, maxA, minB) => () => { const a = rand(minA, maxA), b = rand(minB, a - 1), ans = a - b; return { prompt: `${a} − ${b} = ？`, speakText: `${a} 減 ${b} 等於多少`, choices: makeChoices(ans, [ans + 1, Math.max(0, ans - 1), ans + 10]), answer: String(ans), explain: `${a} − ${b} = ${ans}。` }; },
    shapes: () => { const items = [['正方形', 4], ['三角形', 3], ['長方形', 4], ['五邊形', 5], ['六邊形', 6]]; const [s, n] = items[rand(0, 4)], k = rand(1, 4), ans = n * k; return { prompt: `${k} 個${s}合起來一共有幾條邊？`, speakText: `${k} 個${s}共有幾條邊`, choices: makeChoices(ans, [ans + 1, ans + 2, Math.max(1, ans - 1)]), answer: String(ans), explain: `1 個${s}有 ${n} 條邊，${k} 個共有 ${ans} 條邊。` }; },
    solids: () => { const objs = [['正方體積木', 6], ['長方體紙盒', 6], ['骰子', 6], ['三角柱', 5], ['四角錐', 5]]; const [o, f] = objs[rand(0, 4)], k = rand(1, 3), ans = f * k; return { prompt: `${k} 個${o}合起來共有幾個平面？`, speakText: `${k} 個${o}共有幾個面`, choices: makeChoices(ans, [ans + 2, ans - 1, ans + 4]), answer: String(ans), explain: `1 個${o}有 ${f} 個面，${k} 個共有 ${ans} 個面。` }; },
    clockHalf: () => { const h = rand(1, 12), m = rand(0, 1) * 30, ans = m === 0 ? `${h} 點整` : `${h} 點半`; return { prompt: `看時鐘，現在是幾點？（指針在 ${h} ${m === 0 ? '整' : '半'}）`, speakText: `看時鐘現在是幾點`, visualSvg: svgClock(h, m), choices: makeChoices(ans, [`${(h % 12) + 1} 點整`, `${h} 點${m === 0 ? '半' : '整'}`, `${(h % 12) + 1} 點半`]), answer: ans, explain: `短針在 ${h}，長針在 ${m === 0 ? '12' : '6'}，是 ${ans}。` }; },
    clockMin: () => { const h = rand(1, 12), m = rand(1, 11) * 5, ans = `${h} 點 ${m} 分`; return { prompt: `時鐘短針指在 ${h}、長針指在 ${m / 5}，是幾點幾分？`, speakText: `短針在 ${h} 長針在 ${m / 5} 是幾點幾分`, visualSvg: svgClock(h, m), choices: makeChoices(ans, [`${h} 點 ${m / 5} 分`, `${(h % 12) + 1} 點 ${m} 分`, `${h} 點 ${(m + 5) % 60} 分`]), answer: ans, explain: `長針走一大格是 5 分，${m / 5} × 5 = ${m} 分，所以是 ${ans}。` }; },
    placeVal: (maxH) => () => { const h = maxH > 0 ? rand(1, maxH) : 0, t = rand(1, 9), o = rand(1, 9), ans = h * 100 + t * 10 + o; return { prompt: `${h > 0 ? `${h} 個百、` : ''}${t} 個十和 ${o} 個一合起來是多少？`, speakText: `${h > 0 ? `${h}個百` : ''}${t}個十和${o}個一是多少`, choices: makeChoices(ans, [ans + 10, ans - 10, h * 100 + o * 10 + t]), answer: String(ans), explain: `合起來是 ${ans}。` }; },
    coins: () => { const n50 = rand(0, 1), n10 = rand(1, 4), n5 = rand(1, 3), n1 = rand(1, 4), ans = n50 * 50 + n10 * 10 + n5 * 5 + n1; return { prompt: `${n50 ? `${n50}個50元、` : ''}${n10}個10元、${n5}個5元和${n1}個1元，共多少元？`, speakText: `一共多少元`, choices: makeChoices(ans, [ans + 5, ans - 5, ans + 10]), answer: String(ans), explain: `合計 ${ans} 元。` }; },
    weekday: () => { const days = ['日', '一', '二', '三', '四', '五', '六']; const i = rand(0, 6), add = rand(1, 6), ans = `星期${days[(i + add) % 7]}`; return { prompt: `今天是星期${days[i]}，再過 ${add} 天是星期幾？`, speakText: `今天星期${days[i]}再過${add}天是星期幾`, choices: makeChoices(ans, [`星期${days[(i + add + 1) % 7]}`, `星期${days[(i + add + 6) % 7]}`, `星期${days[i]}`]), answer: ans, explain: `往後數 ${add} 天是 ${ans}。` }; },
    statsCount: () => { const a = rand(3, 12), b = rand(4, 14), c = rand(2, 10), ans = a + b + c; return { prompt: `班上投票：蘋果 ${a} 票、香蕉 ${b} 票、橘子 ${c} 票，一共幾票？`, speakText: `${a} 票加 ${b} 票加 ${c} 票一共幾票`, choices: makeChoices(ans, [ans + 2, ans - 2, a + b]), answer: String(ans), explain: `${a} + ${b} + ${c} = ${ans} 票。` }; },
    mul: (aMin, aMax, bMin = 2, bMax = 9) => () => { const a = rand(aMin, aMax), b = rand(bMin, bMax), ans = a * b; return { prompt: `${a} × ${b} = ？`, speakText: `${a} 乘以 ${b} 等於多少`, choices: makeChoices(ans, [ans + a, Math.max(1, ans - b), a + b]), answer: String(ans), explain: `${a} × ${b} = ${ans}。` }; },
    divExact: (dMin, dMax, qMin, qMax) => () => { const d = rand(dMin, dMax), q = rand(qMin, qMax), a = d * q; return { prompt: `${a} ÷ ${d} = ？`, speakText: `${a} 除以 ${d} 等於多少`, choices: makeChoices(q, [q + 1, Math.max(1, q - 1), q + 2]), answer: String(q), explain: `${d} × ${q} = ${a}，所以商是 ${q}。` }; },
    divRem: () => { const d = rand(4, 9), q = rand(3, 14), r = rand(1, d - 1), a = d * q + r, ans = `${q} ... ${r}`; return { prompt: `${a} ÷ ${d} = ？`, speakText: `${a} 除以 ${d} 商和餘數是多少`, choices: makeChoices(ans, [`${q - 1} ... ${r + d}`, `${q + 1} ... ${r}`, `${q} ... 0`]), answer: ans, explain: `${d}×${q}=${d * q}，餘 ${r}。` }; },
    unitConv: (u1, u2, factor) => () => { const big = rand(1, 7), small = rand(1, 9) * (factor === 1000 ? 100 : 10), ans = big * factor + small; return { prompt: `${big} ${u1} ${small} ${u2} = ？ ${u2}`, speakText: `${big}${u1}${small}${u2}等於幾${u2}`, choices: makeChoices(ans, [big * 10 + small, ans + factor, ans + 10]), answer: String(ans), explain: `1 ${u1} = ${factor} ${u2}，合計 ${ans} ${u2}。` }; },
    calendarDays: () => { const d1 = rand(2, 14), d2 = d1 + rand(3, 12), ans = `${d2 - d1 + 1} 天`; return { prompt: `從 6 月 ${d1} 日到 6 月 ${d2} 日，共經過幾天（含頭尾）？`, speakText: `6月${d1}日到${d2}日共幾天`, choices: makeChoices(ans, [`${d2 - d1} 天`, `${d2 - d1 + 2} 天`, `${d2 - d1 - 1} 天`]), answer: ans, explain: `${d2} − ${d1} + 1 = ${d2 - d1 + 1} 天。` }; },
    twoStepAddSub: () => { const a = rand(15, 45), b = rand(10, 30), c = rand(5, 20), ans = a + b - c; return { prompt: `車上原有 ${a} 人，上車 ${b} 人後又下車 ${c} 人，現在有幾人？`, speakText: `原有${a}人上車${b}人下車${c}人現在幾人`, choices: makeChoices(ans, [a + b + c, a - b + c, ans + 5]), answer: String(ans), explain: `${a} + ${b} − ${c} = ${ans} 人。` }; },
    twoStepMul: () => { const box = rand(3, 8), each = rand(4, 9), extra = rand(2, 12), ans = box * each + extra; return { prompt: `一盒餅乾有 ${each} 片，買 ${box} 盒再多送 ${extra} 片，共有幾片？`, speakText: `一盒${each}片買${box}盒送${extra}片共有幾片`, choices: makeChoices(ans, [box * each, ans + each, (box + extra) * each]), answer: String(ans), explain: `${each} × ${box} + ${extra} = ${ans} 片。` }; },
    perimeter: () => { const w = rand(5, 18), h = rand(3, 14), ans = (w + h) * 2; return { prompt: `長 ${w} cm、寬 ${h} cm 的長方形，周長是多少 cm？`, speakText: `長${w}寬${h}的長方形周長是多少`, visualSvg: svgRect(w, h), choices: makeChoices(ans, [w * h, w + h, ans + 2]), answer: String(ans), explain: `(${w} + ${h}) × 2 = ${ans} cm。` }; },
    pizzaFrac: () => { const den = [3, 4, 5, 6, 7, 8, 9, 10][rand(0, 7)], num = rand(1, den - 1), ans = `${num}/${den}`; return { prompt: `把披薩平分成 ${den} 片，圖中塗色 ${num} 片佔全部的幾分之幾？`, speakText: `平分成${den}片塗色${num}片是幾分之幾`, visualSvg: svgPizza(num, den), choices: makeChoices(ans, [`${den}/${num}`, `${num}/${den + 1}`, `${num + 1}/${den}`]), answer: ans, explain: `平分 ${den} 份塗 ${num} 份，是 ${ans}。` }; },
    sameDenom: (isAdd) => () => { const den = rand(5, 12); if (isAdd) { const a = rand(1, den - 2), b = rand(1, den - a), ans = `${a + b}/${den}`; return { prompt: `${a}/${den} + ${b}/${den} = ？`, speakText: `${den}分之${a}加${den}分之${b}`, choices: makeChoices(ans, [`${a + b}/${den * 2}`, `${a + b + 1}/${den}`, `${Math.max(1, a - b)}/${den}`]), answer: ans, explain: `分母不變，分子 ${a} + ${b} = ${a + b}。` }; } const a = rand(3, den - 1), b = rand(1, a - 1), ans = `${a - b}/${den}`; return { prompt: `${a}/${den} − ${b}/${den} = ？`, speakText: `${den}分之${a}減${den}分之${b}`, choices: makeChoices(ans, [`${a - b}/${den * 2}`, `${a + b}/${den}`, `${a - b + 1}/${den}`]), answer: ans, explain: `分母不變，分子 ${a} − ${b} = ${a - b}。` }; },
    decAdd: (places) => () => { const m = places === 1 ? 10 : 100, a = (rand(12, 85 * (m / 10)) / m).toFixed(places), b = (rand(11, 55 * (m / 10)) / m).toFixed(places), ans = (Number(a) + Number(b)).toFixed(places); return { prompt: `${a} + ${b} = ？`, speakText: `${a} 加 ${b}`, choices: makeChoices(ans, [(Number(ans) + 1).toFixed(places), (Number(ans) - 0.1).toFixed(places), (Number(ans) + 0.2).toFixed(places)]), answer: ans, explain: `小數點對齊相加得 ${ans}。` }; },
    time24h: () => { const pm = rand(1, 11), m = rand(10, 50), ans = `${pm + 12} 時 ${m} 分`; return { prompt: `下午 ${pm} 時 ${m} 分，用 24 小時制表示是幾時幾分？`, speakText: `下午${pm}時${m}分是24小時制幾時幾分`, choices: makeChoices(ans, [`${pm} 時 ${m} 分`, `${pm + 10} 時 ${m} 分`, `${pm + 12} 時 ${m + 5} 分`]), answer: ans, explain: `下午時段加上 12 小時：${pm} + 12 = ${pm + 12} 時 ${m} 分。` }; },
    round1000: () => { const b = rand(2, 9) * 1000, t = rand(100, 999), num = b + t, ans = t >= 500 ? b + 1000 : b; return { prompt: `將 ${num} 四捨五入取概數到「千位」是多少？`, speakText: `將${num}四捨五入到千位`, choices: makeChoices(ans, [t >= 500 ? b : b + 1000, b + 500, num]), answer: String(ans), explain: `百位是 ${Math.floor(t / 100)}，結果為 ${ans}。` }; },
    triAngle: () => { const a = rand(30, 80), b = rand(30, 80), ans = 180 - a - b; return { prompt: `三角形已知兩角為 ${a}° 和 ${b}°，第三角是幾度？`, speakText: `三角形兩角${a}度和${b}度第三角幾度`, choices: makeChoices(ans, [180 - a, 90 - a, ans + 10]), answer: String(ans), explain: `180 − ${a} − ${b} = ${ans}°。` }; },
    rotAngle: () => { const a = rand(20, 140), b = 180 - a; return { prompt: `一條直線（平角 180°）被分成兩角，其中一角 ${a}°，另一角幾度？`, speakText: `平角分成兩角一角${a}度另一角幾度`, choices: makeChoices(b, [90 - a > 0 ? 90 - a : a + 10, 360 - a, b + 10]), answer: String(b), explain: `平角 180° − ${a}° = ${b}°。` }; },
    fourOpsNoBr: () => { const a = rand(10, 35), b = rand(2, 9), c = rand(2, 8), ans = a + b * c; return { prompt: `${a} + ${b} × ${c} = ？`, speakText: `${a}加${b}乘${c}`, choices: makeChoices(ans, [(a + b) * c, ans + 10, a + b + c]), answer: String(ans), explain: `先乘除後加減：${a} + ${b * c} = ${ans}。` }; },
    fourOpsBr: () => { const a = rand(8, 25), b = rand(2, 12), c = rand(2, 8), ans = (a + b) * c; return { prompt: `(${a} + ${b}) × ${c} = ？`, speakText: `括號${a}加${b}乘${c}`, choices: makeChoices(ans, [a + b * c, ans - c, ans + c]), answer: String(ans), explain: `先算括號 ${a + b} × ${c} = ${ans}。` }; },
    areaRect: () => { const w = rand(4, 22), h = rand(3, 16), ans = w * h; return { prompt: `長方形長 ${w} cm、寬 ${h} cm，面積是多少平方公分？`, speakText: `長${w}寬${h}面積是多少`, visualSvg: svgRect(w, h), choices: makeChoices(ans, [(w + h) * 2, ans + w, Math.max(1, ans - h)]), answer: String(ans), explain: `${w} × ${h} = ${ans} 平方公分。` }; },
    areaCompound: () => { const w1 = rand(4, 10), h1 = rand(3, 7), w2 = rand(3, 8), h2 = rand(2, 6), ans = w1 * h1 + w2 * h2; return { prompt: `L 型地板由兩個長方形拼成：(${w1}×${h1}) 和 (${w2}×${h2}) cm，總面積幾平方公分？`, speakText: `兩個長方形拼成的總面積是多少`, choices: makeChoices(ans, [w1 * h1, ans + 10, (w1 + w2) * (h1 + h2)]), answer: String(ans), explain: `${w1 * h1} + ${w2 * h2} = ${ans} 平方公分。` }; },
    improperToMixed: () => { const den = rand(3, 8), w = rand(1, 5), rem = rand(1, den - 1), top = w * den + rem, ans = `${w} 又 ${rem}/${den}`; return { prompt: `假分數 ${top}/${den} 換成帶分數是多少？`, speakText: `${den}分之${top}換成帶分數`, choices: makeChoices(ans, [`${w + 1} 又 ${rem}/${den}`, `${w} 又 ${den}/${rem}`, `${rem} 又 ${w}/${den}`]), answer: ans, explain: `${top} ÷ ${den} = ${w} 餘 ${rem}。` }; },
    equivFrac: () => { const d = rand(2, 7), n = rand(1, d - 1), k = rand(2, 6), ans = `${n * k}/${d * k}`; return { prompt: `將 ${n}/${d} 擴分 ${k} 倍後的等值分數是？`, speakText: `${d}分之${n}擴分${k}倍是多少`, choices: makeChoices(ans, [`${n + k}/${d + k}`, `${n * k}/${d}`, `${n}/${d * k}`]), answer: ans, explain: `分子分母同乘 ${k} 得 ${ans}。` }; },
    gcdQ: () => { const cp = [[2,3],[3,4],[2,5],[3,5],[4,5],[3,7],[5,6],[4,7]], [p,q] = cp[rand(0,7)], g = rand(2,12), a = g*p, b = g*q; return { prompt: `${a} 和 ${b} 的「最大公因數」是多少？`, speakText: `${a}和${b}的最大公因數`, choices: makeChoices(g, [g*2, Math.max(1,g-1), lcm(a,b)]), answer: String(g), explain: `最大公因數為 ${g}。` }; },
    lcmQ: () => { const cp = [[2,3],[3,4],[2,5],[3,5],[4,5],[3,7],[5,6]], [p,q] = cp[rand(0,6)], g = rand(2,6), a = g*p, b = g*q, ans = lcm(a,b); return { prompt: `${a} 和 ${b} 的「最小公倍數」是多少？`, speakText: `${a}和${b}的最小公倍數`, choices: makeChoices(ans, [a*b===ans?ans*2:a*b, ans+a, g]), answer: String(ans), explain: `最小公倍數為 ${ans}。` }; },
    diffDenom: (isAdd) => () => { const pairs = [[2,3],[2,5],[3,4],[3,5],[4,5],[2,4],[3,6],[4,8]], [d1,d2] = pairs[rand(0,7)], n1 = rand(1,d1-1), n2 = rand(1,d2-1), cd = lcm(d1,d2), m1 = n1*(cd/d1), m2 = n2*(cd/d2); if (isAdd) { const top = m1+m2, g = gcd(top,cd), ans = `${top/g}/${cd/g}`; return { prompt: `${n1}/${d1} + ${n2}/${d2} = ？`, speakText: `${d1}分之${n1}加${d2}分之${n2}`, choices: makeChoices(ans, [`${n1+n2}/${d1+d2}`, `${top/g+1}/${cd/g}`, `${Math.max(1,top/g-1)}/${cd/g}`]), answer: ans, explain: `通分後為 ${ans}。` }; } const big = Math.max(m1,m2), small = Math.min(m1,m2), diff = big===small?1:big-small, left = m1>=m2?`${n1}/${d1} − ${n2}/${d2}`:`${n2}/${d2} − ${n1}/${d1}`, g = gcd(diff,cd), ans = `${diff/g}/${cd/g}`; return { prompt: `${left} = ？`, speakText: `${left}等於多少`, choices: makeChoices(ans, [`1/${cd}`, `${diff/g+1}/${cd/g}`, `2/${cd}`]), answer: ans, explain: `通分相減得 ${ans}。` }; },
    fracMulInt: () => { const d = rand(3, 8), n = rand(1, d - 1), k = rand(2, 6), ans = n * k; return { prompt: `(${n}/${d}) × ${d * k} = ？`, speakText: `${d}分之${n}乘${d * k}`, choices: makeChoices(ans, [ans + k, n * d, ans + 1]), answer: String(ans), explain: `先約分得 ${n} × ${k} = ${ans}。` }; },
    fracMulFrac: () => { const d1 = rand(2, 5), d2 = rand(3, 7), n1 = rand(1, d1 - 1), n2 = rand(1, d2 - 1), top = n1 * n2, bot = d1 * d2, g = gcd(top, bot), ans = `${top / g}/${bot / g}`; return { prompt: `(${n1}/${d1}) × (${n2}/${d2}) = ？`, speakText: `${d1}分之${n1}乘${d2}分之${n2}`, choices: makeChoices(ans, [`${n1 + n2}/${bot}`, `${top / g + 1}/${bot / g}`, `${top}/${bot + 1}`]), answer: ans, explain: `分子乘分子、分母乘分母，約分後為 ${ans}。` }; },
    decMul: () => { const a = rand(11, 45) / 10, b = rand(2, 9), ans = Number((a * b).toFixed(1)); return { prompt: `${a.toFixed(1)} × ${b} = ？`, speakText: `${a.toFixed(1)}乘${b}`, choices: makeChoices(ans, [Number((ans * 10).toFixed(1)), Number((ans + 1).toFixed(1)), Number((ans - 0.5).toFixed(1))]), answer: String(ans), explain: `點回一位小數得 ${ans}。` }; },
    areaTri: () => { const b = rand(4, 14) * 2, h = rand(3, 11), ans = (b * h) / 2; return { prompt: `三角形底 ${b} cm、高 ${h} cm，面積是多少平方公分？`, speakText: `三角形底${b}高${h}面積是多少`, visualSvg: svgTriangle(b, h), choices: makeChoices(ans, [b * h, b + h, ans + b]), answer: String(ans), explain: `底 × 高 ÷ 2 = ${ans} 平方公分。` }; },
    volumeBox: () => { const l = rand(3, 9), w = rand(2, 7), h = rand(2, 6), ans = l * w * h; return { prompt: `長 ${l}、寬 ${w}、高 ${h} cm 的長方體，體積是多少立方公分？`, speakText: `長${l}寬${w}高${h}體積是多少`, choices: makeChoices(ans, [l + w + h, l * w, ans + 6]), answer: String(ans), explain: `${l} × ${w} × ${h} = ${ans} 立方公分。` }; },
    surfaceArea: () => { const s = rand(2, 16), ans = 6 * s * s; return { prompt: `邊長 ${s} 公分的正方體，表面積是多少平方公分？`, speakText: `邊長${s}公分的正方體表面積是多少`, choices: makeChoices(ans, [s * s * s, 4 * s * s, ans + 6]), answer: String(ans), explain: `6 個正方形面：6 × ${s} × ${s} = ${ans} 平方公分。` }; },
    percentDiscount: () => { const p = rand(2, 12) * 100, d = [6, 7, 8, 9][rand(0, 3)], ans = p * d / 10; return { prompt: `商品原價 ${p} 元，打 ${d} 折後特價多少元？`, speakText: `原價${p}元打${d}折是多少元`, choices: makeChoices(ans, [p - d * 10, p * (10 - d) / 10, ans + 50]), answer: String(ans), explain: `${p} × 0.${d} = ${ans} 元。` }; },
    primePick: () => { const primes = [2,3,5,7,11,13,17,19,23,29,31,37,41,43,47], comps = [4,6,8,9,10,12,14,15,16,18,20,21,22,24,25,27,28,30]; const p = primes[rand(0,14)], cs = shuffle(comps).slice(0,3); return { prompt: `下列哪一個數是「質數」？（${shuffle([p,...cs]).join(', ')}）`, speakText: `下列哪一個數是質數`, choices: makeChoices(p, cs), answer: String(p), explain: `${p} 只有 1 和自己兩個因數。` }; },
    fracDivInt: () => { const n = rand(2, 8), d = rand(2, 5), ans = n * d; return { prompt: `${n} ÷ 1/${d} = ？`, speakText: `${n}除以${d}分之1`, choices: makeChoices(ans, [n + d, n * 2, ans + d]), answer: String(ans), explain: `乘以倒數 ${d}：${n} × ${d} = ${ans}。` }; },
    decDiv: () => { const q = rand(4, 22), b = [0.2, 0.4, 0.5][rand(0, 2)], a = Number((q * b).toFixed(1)); return { prompt: `${a} ÷ ${b} = ？`, speakText: `${a}除以${b}`, choices: makeChoices(q, [q + 1, q * 10, Math.max(1, q - 2)]), answer: String(q), explain: `同乘 10 後相除得 ${q}。` }; },
    ratioSimple: () => { const bases = [[2,3],[3,4],[2,5],[3,5],[4,5],[3,7],[5,6],[4,7]], [p,q] = bases[rand(0,7)], k = rand(2,8), ans = `${p} : ${q}`; return { prompt: `${p*k} : ${q*k} 化為最簡整數比是多少？`, speakText: `${p*k}比${q*k}最簡整數比`, choices: makeChoices(ans, [`${q} : ${p}`, `${p+1} : ${q}`, `${p*k} : ${q}`]), answer: ans, explain: `同除以 ${k} 得 ${ans}。` }; },
    circleCirc: () => { const r = rand(2, 12), ans = Number((r * 2 * 3.14).toFixed(2)); return { prompt: `半徑 ${r} cm 的圓，圓周長約是多少 cm？（π=3.14）`, speakText: `半徑${r}公分的圓周長`, visualSvg: svgCircle(r), choices: makeChoices(ans, [Number((r*3.14).toFixed(2)), Number((r*r*3.14).toFixed(2)), Number((ans+3.14).toFixed(2))]), answer: String(ans), explain: `直徑 ${r * 2} × 3.14 = ${ans} cm。` }; },
    circleArea: () => { const r = rand(2, 12), ans = Number((r * r * 3.14).toFixed(2)); return { prompt: `半徑 ${r} cm 的圓，圓面積約是多少平方公分？（π=3.14）`, speakText: `半徑${r}公分的圓面積`, visualSvg: svgCircle(r), choices: makeChoices(ans, [Number((r*2*3.14).toFixed(2)), Number((r*3.14).toFixed(2)), Number((ans+3.14).toFixed(2))]), answer: String(ans), explain: `${r} × ${r} × 3.14 = ${ans} 平方公分。` }; },
    sectorArea: () => { const r = [4,6,8,10,12][rand(0,4)], deg = [60,90,120,180,270][rand(0,4)], full = r*r*3.14, ans = Number((full*deg/360).toFixed(2)); return { prompt: `半徑 ${r} cm、圓心角 ${deg}° 的扇形面積約是多少？（π=3.14）`, speakText: `半徑${r}圓心角${deg}度扇形面積`, choices: makeChoices(ans, [Number(full.toFixed(2)), Number((ans*2).toFixed(2)), Number((r*2*3.14).toFixed(2))]), answer: String(ans), explain: `${full.toFixed(2)} × (${deg}/360) = ${ans}。` }; },
    speedRate: () => { const s = rand(4, 14) * 10, h = rand(2, 6), d = s * h; return { prompt: `🏎️ 萌車 ${h} 小時開了 ${d} 公里，平均時速是多少（km/h）？`, speakText: `${h}小時開${d}公里時速是多少`, choices: makeChoices(s, [s + 10, s - 10, d * h]), answer: String(s), explain: `速率 = ${d} ÷ ${h} = ${s} km/h。` }; },
    speedDist: () => { const s = rand(4, 12) * 10, h = rand(2, 6), d = s * h; return { prompt: `🏎️ 萌車以時速 ${s} km/h 開了 ${h} 小時，共跑幾公里？`, speakText: `時速${s}開${h}小時共幾公里`, choices: makeChoices(d, [s / h, d + s, d - 20]), answer: String(d), explain: `距離 = ${s} × ${h} = ${d} 公里。` }; },
    speedTime: () => { const s = rand(4, 10) * 10, h = rand(2, 7), d = s * h; return { prompt: `🏎️ 距離終點 ${d} 公里，車速 ${s} km/h，需要幾小時到達？`, speakText: `距離${d}公里時速${s}需要幾小時`, choices: makeChoices(h, [h + 1, Math.max(1, h - 1), h + 2]), answer: String(h), explain: `時間 = ${d} ÷ ${s} = ${h} 小時。` }; },
    baseRatio: () => { const base = rand(2, 12) * 20, r = [0.25, 0.5, 1.5][rand(0, 2)], ans = base * (1 + r); return { prompt: `哥哥有 ${base} 元，弟弟是哥哥的 ${r} 倍，兩人共有多少元？`, speakText: `哥哥${base}元弟弟是${r}倍兩人共有多少`, choices: makeChoices(ans, [base * r, base + 50, ans + 20]), answer: String(ans), explain: `${base} × (1 + ${r}) = ${ans} 元。` }; }
  };

  const u = (id, grade, semester, title, subtitle, conceptTitle, conceptDesc, gen) => ({
    id, grade, semester, subject: 'math', title, subtitle,
    concepts: [{ title: conceptTitle, desc: conceptDesc }], gen
  });

  const UNITS = [
    // ===== 小一上 (9) =====
    u('m_g1_s1_1', 1, 1, '10 以內的數與數量', '小一上・第1單元', '數一數', '點數紅點與藍點，合起來就是總數。', G.count10),
    u('m_g1_s1_2', 1, 1, '比長短與高矮', '小一上・第2單元', '比長短', '對齊起點再比終點，大的減小的就是相差長度。', G.cmpLen),
    u('g1_length_cmp', 1, 1, '排隊順序與第幾個', '小一上・第3單元', '幾個 vs 第幾個', '前面有 n 個人，自己就是第 n+1 個。', G.ordinal),
    u('g1_num10', 1, 1, '10 以內的分與合', '小一上・第4單元', '10 的好朋友', '1+9、2+8、3+7、4+6、5+5 都是 10！', G.split10),
    u('m_g1_s1_5', 1, 1, '10 以內的加法', '小一上・第5單元', '合起來變多', '把兩個數合起來就是加法。', G.addRange(1, 5, 1, 5)),
    u('m_g1_s1_6', 1, 1, '10 以內的減法', '小一上・第6單元', '拿走變少', '從大數裡面拿走一部分就是減法。', G.subRange(5, 10, 1)),
    u('g1_shapes', 1, 1, '認識平面圖形', '小一上・第7單元', '邊與角', '三角形3邊、正方形與長方形4邊。', G.shapes),
    u('m_g1_s1_8', 1, 1, '認識立體形狀', '小一上・第8單元', '正方體與圓柱', '正方體有6個正方形面，球體最會滾動。', G.solids),
    u('compare_clock', 1, 1, '整點與半點時鐘', '小一上・第9單元', '看時鐘', '短針看時、長針指 12 是整點、指 6 是半點。', G.clockHalf),

    // ===== 小一下 (9) =====
    u('add_sub_20', 1, 2, '20 以內加法（湊十法）', '小一下・第1單元', '湊十法', '先把加數拆開湊成 10，再加剩下的數。', G.addRange(5, 12, 3, 8)),
    u('m_g1_s2_2', 1, 2, '20 以內減法', '小一下・第2單元', '退位減法', '先用 10 去減，再把剩下的加回來。', G.subRange(11, 20, 2)),
    u('m_g1_s2_3', 1, 2, '50 以內的數與位值', '小一下・第3單元', '十位與個位', '3 個十和 7 個一合起來是 37。', G.placeVal(0)),
    u('g1_num100', 1, 2, '100 以內的數與順序', '小一下・第4單元', '百數表', '十位越大數越大；十位一樣再比個位。', G.placeVal(0)),
    u('g1_coins', 1, 2, '認識錢幣與換算', '小一下・第5單元', '硬幣換算', '1個10元=2個5元=10個1元。', G.coins),
    u('g1_add_sub_2d', 1, 2, '二位數不進位加法', '小一下・第6單元', '分開加', '十位加十位、個位加個位。', G.addRange(11, 52, 11, 45)),
    u('m_g1_s2_7', 1, 2, '二位數不退位減法', '小一下・第7單元', '分開減', '十位減十位、個位減個位。', G.subRange(35, 98, 11)),
    u('m_g1_s2_8', 1, 2, '日曆與星期幾', '小一下・第8單元', '一週 7 天', '星期日、一、二、三、四、五、六循環。', G.weekday),
    u('m_g1_s2_9', 1, 2, '分類與計數統計', '小一下・第9單元', '畫記統計', '一個「正」字代表 5 票。', G.statsCount),

    // ===== 小二上 (9) =====
    u('g2_num200', 2, 1, '200 以內的數與位值', '小二上・第1單元', '百位十位個位', '1個百、2個十、5個一是 125。', G.placeVal(2)),
    u('add_sub_100', 2, 1, '二位數進位加法', '小二上・第2單元', '滿十進一', '個位滿 10 記得向十位進 1。', G.addRange(18, 69, 14, 49)),
    u('m_g2_s1_3', 2, 1, '二位數退位減法', '小二上・第3單元', '借一當十', '個位不夠減向十位借 1 當 10。', G.subRange(42, 99, 15)),
    u('m_g2_s1_4', 2, 1, '公分與長度加減', '小二上・第4單元', '公分 (cm)', '測量長度時尺的 0 刻度要對齊起點。', G.cmpLen),
    u('m_g2_s1_5', 2, 1, '認識幾點幾分', '小二上・第5單元', '5 分一格', '長針走一大格是 5 分鐘。', G.clockMin),
    u('mul_99', 2, 1, '2 與 5 的乘法', '小二上・第6單元', '2 和 5 倍數', '5 的乘法尾數一定是 0 或 5。', G.mul(2, 5)),
    u('m_g2_s1_7', 2, 1, '4 與 8 的乘法', '小二上・第7單元', '4 和 8 倍數', '8 的乘法就是 4 的乘法的 2 倍！', G.mul(4, 8)),
    u('m_g2_s1_8', 2, 1, '3 與 6 的乘法', '小二上・第8單元', '3 和 6 倍數', '6 的乘法是 3 的乘法的 2 倍！', G.mul(3, 6)),
    u('g2_geometry', 2, 1, '平行、垂直與面的認識', '小二上・第9單元', '平行與垂直', '直角相交是垂直，永不相交是平行。', G.solids),

    // ===== 小二下 (9) =====
    u('m_g2_s2_1', 2, 2, '1000 以內的數', '小二下・第1單元', '千以內的數', '10 個百就是 1 個千 (1000)。', G.placeVal(9)),
    u('m_g2_s2_2', 2, 2, '三位數加減法', '小二下・第2單元', '三位數直式', '個、十、百位對齊計算。', G.addRange(120, 480, 110, 450)),
    u('g2_mul_69', 2, 2, '7 與 9 的乘法', '小二下・第3單元', '7 和 9 乘法', '9×n 剛好等於 10×n − n！', G.mul(7, 9)),
    u('m_g2_s2_4', 2, 2, '九九乘法總特訓', '小二下・第4單元', '交換律', 'a × b = b × a，背熟更快！', G.mul(2, 9)),
    u('length_time', 2, 2, '公尺與公分換算', '小二下・第5單元', '1m = 100cm', '1 公尺等於 100 公分。', G.unitConv('公尺', '公分', 100)),
    u('g2_calendar', 2, 2, '年、月、日與天數', '小二下・第6單元', '天數計算', '包含頭尾記得「後減前再加 1」。', G.calendarDays),
    u('m_g2_s2_7', 2, 2, '平面圖形邊與角', '小二下・第7單元', '邊與頂點', '多邊形有幾條邊就有幾個角。', G.shapes),
    u('g2_div_intro', 2, 2, '平分與除法啟蒙', '小二下・第8單元', '平分概念', '每人分到一樣多就是除法。', G.divExact(2, 6, 2, 9)),
    u('m_g2_s2_9', 2, 2, '兩步驟加減應用題', '小二下・第9單元', '先加後減', '照題意順序一步一步列式。', G.twoStepAddSub),

    // ===== 小三上 (9) =====
    u('g3_num10000', 3, 1, '10000 以內的數', '小三上・第1單元', '四位數', '千位、百位、十位、個位對齊。', G.addRange(1100, 4500, 1100, 4200)),
    u('m_g3_s1_2', 3, 1, '四位數加法與進位', '小三上・第2單元', '四位數進位', '滿 10 就往前一位進 1。', G.addRange(1500, 4900, 1300, 4800)),
    u('m_g3_s1_3', 3, 1, '四位數減法與退位', '小三上・第3單元', '四位數退位', '不夠減向前一位借 1 當 10。', G.subRange(3500, 9500, 1100)),
    u('mul_div_3d', 3, 1, '二位數乘以一位數', '小三上・第4單元', '乘法直式', '先乘個位再乘十位。', G.mul(12, 89, 3, 9)),
    u('m_g3_s1_5', 3, 1, '三位數乘以一位數', '小三上・第5單元', '三位數乘法', '逐位相乘記得加進位。', G.mul(105, 320, 2, 9)),
    u('m_g3_s1_6', 3, 1, '除法與整除計算', '小三上・第6單元', '乘除互逆', '用「除數 × 商 = 被除數」驗算。', G.divExact(3, 9, 6, 19)),
    u('g3_div_rem', 3, 1, '除法與餘數計算', '小三上・第7單元', '餘數守則', '餘數一定要比除數小！', G.divRem),
    u('perimeter_weight', 3, 1, '長方形與正方形周長', '小三上・第8單元', '周長公式', '周長 = (長 + 寬) × 2。', G.perimeter),
    u('m_g3_s1_9', 3, 1, '毫米與公分換算', '小三上・第9單元', '1cm = 10mm', '1 公分等於 10 毫米。', G.unitConv('公分', '毫米', 10)),

    // ===== 小三下 (9) =====
    u('fraction_intro', 3, 2, '分數初步（披薩圓餅圖）', '小三下・第1單元', '分子與分母', '分母是總份數，分子是塗色份數。', G.pizzaFrac),
    u('g3_frac_add', 3, 2, '同分母分數加法', '小三下・第2單元', '同分母加法', '分母不變，分子相加。', G.sameDenom(true)),
    u('m_g3_s2_3', 3, 2, '同分母分數減法', '小三下・第3單元', '同分母減法', '分母不變，分子相減。', G.sameDenom(false)),
    u('g3_weight', 3, 2, '公斤與公克換算', '小三下・第4單元', '1kg = 1000g', '1 公斤等於 1000 公克。', G.unitConv('公斤', '公克', 1000)),
    u('g3_capacity', 3, 2, '公升與毫升換算', '小三下・第5單元', '1L = 1000mL', '1 公升等於 1000 毫升。', G.unitConv('公升', '毫升', 1000)),
    u('m_g3_s2_6', 3, 2, '一位小數加減', '小三下・第6單元', '小數點對齊', '十分位對十分位、個位對個位。', G.decAdd(1)),
    u('m_g3_s2_7', 3, 2, '24 小時制時間換算', '小三下・第7單元', '下午 + 12', '下午時段加上 12 小時就是 24 小時制。', G.time24h),
    u('m_g3_s2_8', 3, 2, '乘法兩步驟應用', '小三下・第8單元', '先乘後加', '先算總共有幾個，再加上額外的。', G.twoStepMul),
    u('m_g3_s2_9', 3, 2, '表格與報讀統計', '小三下・第9單元', '資料加總', '看懂表格數字並正確加總。', G.statsCount),

    // ===== 小四上 (9) =====
    u('m_g4_s1_1', 4, 1, '一億以內的數', '小四上・第1單元', '萬位與億位', '四位一撇：個、萬、億。', G.addRange(10000, 45000, 10000, 45000)),
    u('m_g4_s1_2', 4, 1, '大數加減法', '小四上・第2單元', '大數直式', '位數對齊不漏進退位。', G.subRange(25000, 89000, 12000)),
    u('m_g4_s1_3', 4, 1, '旋轉角與平角計算', '小四上・第3單元', '平角 180°', '直線構成的平角是 180 度。', G.rotAngle),
    u('angles_decimal', 4, 1, '三角形內角和 180°', '小四上・第4單元', '內角和 180°', '三個內角相加必為 180 度。', G.triAngle),
    u('m_g4_s1_5', 4, 1, '二位數乘以二位數', '小四上・第5單元', '二位數乘法', '注意十位數相乘要補 0 對齊。', G.mul(12, 49, 11, 29)),
    u('m_g4_s1_6', 4, 1, '三位數除以二位數', '小四上・第6單元', '估商技巧', '先把除數看成整十來試商。', G.divExact(11, 25, 11, 35)),
    u('g4_equiv_frac', 4, 1, '假分數換帶分數', '小四上・第7單元', '分子 ÷ 分母', '商是整數，餘數當新分子。', G.improperToMixed),
    u('m_g4_s1_8', 4, 1, '公里與公尺換算', '小四上・第8單元', '1km = 1000m', '1 公里等於 1000 公尺。', G.unitConv('公里', '公尺', 1000)),
    u('four_ops', 4, 1, '四則運算（先乘除）', '小四上・第9單元', '先乘除後加減', '沒有括號時，乘法與除法優先算！', G.fourOpsNoBr),

    // ===== 小四下 (9) =====
    u('m_g4_s2_1', 4, 2, '四則運算（含括號）', '小四下・第1單元', '括號最優先', '看到括號一定要先算括號裡面！', G.fourOpsBr),
    u('g4_big_round', 4, 2, '四捨五入取概數', '小四下・第2單元', '四捨五入', '0–4 捨去，5–9 進位。', G.round1000),
    u('g4_decimal', 4, 2, '兩位小數加減', '小四下・第3單元', '兩位小數', '小數點對齊，末位可補 0。', G.decAdd(2)),
    u('m_g4_s2_4', 4, 2, '小數乘以整數', '小四下・第4單元', '小數乘法', '先當整數乘，再點回小數點。', G.decMul),
    u('area', 4, 2, '長方形與正方形面積', '小四下・第5單元', '面積 = 長 × 寬', '別和周長搞混囉！', G.areaRect),
    u('m_g4_s2_6', 4, 2, '複合圖形面積', '小四下・第6單元', '切割法', '切成兩個長方形各自算面積再相加。', G.areaCompound),
    u('m_g4_s2_7', 4, 2, '等值分數與擴分', '小四下・第7單元', '擴分性質', '分子與分母同乘一個不為 0 的數。', G.equivFrac),
    u('g4_time_calc', 4, 2, '時間加減與跨日', '小四下・第8單元', '60 進位', '分鐘滿 60 進 1 小時。', G.twoStepAddSub),
    u('g4_charts', 4, 2, '長條圖與折線圖判讀', '小四下・第9單元', '圖表總和', '讀取各項目數據並加總比較。', G.statsCount),

    // ===== 小五上 (9) =====
    u('m_g5_s1_1', 5, 1, '多位小數加減', '小五上・第1單元', '小數對齊', '注意小數點與千分位對齊。', G.decAdd(2)),
    u('m_g5_s1_2', 5, 1, '因數與找因數', '小五上・第2單元', '整除概念', '能整除某數的整數就是它的因數。', G.divExact(4, 15, 3, 12)),
    u('factors_multiples', 5, 1, '最大公因數', '小五上・第3單元', '最大公因數', '同時整除兩數的最大整數。', G.gcdQ),
    u('m_g5_s1_4', 5, 1, '倍數與公倍數判別', '小五上・第4單元', '倍數概念', '某數乘以 1, 2, 3... 都是它的倍數。', G.mul(11, 25, 3, 9)),
    u('g5_lcm', 5, 1, '最小公倍數', '小五上・第5單元', '最小公倍數', '兩數共同的最小正倍數。', G.lcmQ),
    u('m_g5_s1_6', 5, 1, '約分與擴分應用', '小五上・第6單元', '擴分等值', '分子分母同乘或同除不改變大小。', G.equivFrac),
    u('frac_diff_denom', 5, 1, '異分母分數加法', '小五上・第7單元', '通分相加', '先找分母公倍數通分再相加。', G.diffDenom(true)),
    u('m_g5_s1_8', 5, 1, '異分母分數減法', '小五上・第8單元', '通分相減', '先找分母公倍數通分再相減。', G.diffDenom(false)),
    u('m_g5_s1_9', 5, 1, '平行四邊形面積', '小五上・第9單元', '底 × 高', '平行四邊形面積 = 底 × 高。', G.areaRect),

    // ===== 小五下 (9) =====
    u('g5_poly_area', 5, 2, '三角形與梯形面積', '小五下・第1單元', '底 × 高 ÷ 2', '別忘記除以 2 喔！', G.areaTri),
    u('g5_frac_mul', 5, 2, '分數乘以整數', '小五下・第2單元', '先約分更快', '整數和分母能約分就先約分。', G.fracMulInt),
    u('m_g5_s2_3', 5, 2, '分數乘以分數', '小五下・第3單元', '分子乘分子', '分母乘分母，最後化為最簡分數。', G.fracMulFrac),
    u('g5_dec_mul_div', 5, 2, '小數乘以整數與小數', '小五下・第4單元', '小數位數', '積的小數位數等於兩乘數小數位數之和。', G.decMul),
    u('m_g5_s2_5', 5, 2, '小數除以整數', '小五下・第5單元', '商的小數點', '商的小數點要和被除數對齊。', G.decDiv),
    u('volume_percent', 5, 2, '長方體與正方體體積', '小五下・第6單元', '長 × 寬 × 高', '體積單位是立方公分 (cm³)。', G.volumeBox),
    u('m_g5_s2_7', 5, 2, '長方體與正方體表面積', '小五下・第7單元', '6 個面總和', '正方體表面積 = 6 × 邊長 × 邊長。', G.surfaceArea),
    u('m_g5_s2_8', 5, 2, '比率與百分率換算', '小五下・第8單元', '1% = 0.01', '全部當作 1（100%）。', G.percentDiscount),
    u('g5_percent', 5, 2, '打折與加成生活應用', '小五下・第9單元', '打折算法', '打 8 折 = 原價 × 0.8。', G.percentDiscount),

    // ===== 小六上 (9) =====
    u('g6_prime', 6, 1, '質數與合數判別', '小六上・第1單元', '質數定義', '只有 1 和自己兩個因數；最小質數是 2。', G.primePick),
    u('m_g6_s1_2', 6, 1, '質因數分解與最大公因數', '小六上・第2單元', '短除法', '找出共同質因數相乘。', G.gcdQ),
    u('m_g6_s1_3', 6, 1, '分數除以整數', '小六上・第3單元', '乘以倒數', '除以 n 等於乘以 1/n。', G.fracMulFrac),
    u('frac_div_ratio', 6, 1, '分數除以分數', '小六上・第4單元', '倒數相乘', '除以分數 = 乘以它的倒數。', G.fracDivInt),
    u('g6_dec_ops', 6, 1, '小數除以小數', '小六上・第5單元', '移位變整數', '除數與被除數同乘 10 或 100。', G.decDiv),
    u('g6_ratio', 6, 1, '比與最簡整數比', '小六上・第6單元', '化簡比', '前項後項同除以最大公因數。', G.ratioSimple),
    u('m_g6_s1_7', 6, 1, '比值與比例應用', '小六上・第7單元', '比值 = 前 ÷ 後', '比例相等時內項積 = 外項積。', G.ratioSimple),
    u('m_g6_s1_8', 6, 1, '圓周長計算（π = 3.14）', '小六上・第8單元', '圓周長公式', '圓周長 = 直徑 × 3.14。', G.circleCirc),
    u('circle_area', 6, 1, '圓面積計算（π = 3.14）', '小六上・第9單元', '圓面積公式', '圓面積 = 半徑 × 半徑 × 3.14。', G.circleArea),

    // ===== 小六下 (9) =====
    u('g6_sector', 6, 2, '扇形弧長與面積', '小六下・第1單元', '圓心角比例', '整圓面積 × (圓心角 ÷ 360°)。', G.sectorArea),
    u('m_g6_s2_2', 6, 2, '分數與小數四則混合', '小六下・第2單元', '統一格式', '先全換成分數或小數再計算。', G.fourOpsBr),
    u('speed', 6, 2, '速率（求速率＝距離÷時間）', '小六下・第3單元', '速率公式', '速率 = 距離 ÷ 時間。', G.speedRate),
    u('m_g6_s2_4', 6, 2, '速率（求距離＝速率×時間）', '小六下・第4單元', '距離公式', '距離 = 速率 × 時間。', G.speedDist),
    u('m_g6_s2_5', 6, 2, '速率（求時間＝距離÷速率）', '小六下・第5單元', '時間公式', '時間 = 距離 ÷ 速率。', G.speedTime),
    u('g6_base_avg', 6, 2, '基準量與比較量（母子和）', '小六下・第6單元', '母子和', '母子和 = 基準量 × (1 + 倍數)。', G.baseRatio),
    u('m_g6_s2_7', 6, 2, '基準量與比較量（百分率）', '小六下・第7單元', '折扣比較', '比較量 ÷ 基準量 = 比值。', G.percentDiscount),
    u('m_g6_s2_8', 6, 2, '柱體體積與表面積', '小六下・第8單元', '底面積 × 高', '柱體體積 = 底面積 × 柱高。', G.volumeBox),
    u('m_g6_s2_9', 6, 2, '平均數與生活應用題', '小六下・第9單元', '平均數', '總和 ÷ 個數 = 平均數。', G.twoStepAddSub)
  ];

  function getUnitsByGrade(grade, semester = null) {
    return UNITS.filter(item => item.grade === Number(grade) && (semester == null || item.semester === Number(semester)));
  }
  function getUnit(id) {
    return UNITS.find(item => item.id === id) || UNITS[0];
  }
  function generateQuestions(unitId, count = 10, difficulty = 'normal', excludePrompts = new Set()) {
    const unit = getUnit(unitId);
    const qs = [];
    const seen = new Set(excludePrompts || []);
    let attempts = 0;
    const maxAttempts = count * 40;
    while (qs.length < count && attempts < maxAttempts) {
      attempts++;
      const q = unit.gen(difficulty);
      if (seen.has(q.prompt)) continue;
      seen.add(q.prompt);
      q.speakLang = 'zh-TW';
      qs.push(q);
    }
    while (qs.length < count) {
      const q = unit.gen(difficulty);
      q.speakLang = 'zh-TW';
      qs.push(q);
    }
    return qs;
  }

  return { UNITS, getUnitsByGrade, getUnit, generateQuestions };
})();

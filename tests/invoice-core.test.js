// v59 식자재 거래명세서 계산 시험: 원근 변환·종이 찾기·문서처럼·AI 결과 정리·매달 변동 (public/invoice-core.js)
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const box = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, '..', 'public', 'invoice-core.js'), 'utf8'))(box);
const C = box.exports;

// ---------- 1) 원근 변환 ----------
{
  const from = [[10, 20], [180, 5], [190, 140], [5, 130]], to = [[0, 0], [99, 0], [99, 149], [0, 149]];
  const H = C.homography(from, to);
  from.forEach((p, i) => { const [x, y] = C.applyH(H, ...p); assert.ok(Math.abs(x - to[i][0]) < 1e-6 && Math.abs(y - to[i][1]) < 1e-6, "모서리 → 모서리"); });
  assert.deepEqual(C.outSize([[0, 0], [3000, 0], [3000, 4000], [0, 4000]], 2000), [1500, 2000], "긴 변 2000");
}

// 회색 바탕 위에 비뚤어진 흰 종이 + 검은 글씨 줄
function scene(W, H, quad) {
  const data = new Uint8ClampedArray(W * H * 4);
  const inside = (x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % 4]; const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax); if (c < 0) s++; } return s === 0 || s === 4; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, inP = inside(x, y), text = inP && y % 20 < 3 && x % 7 < 5;
    const v = !inP ? 70 : text ? 20 : 235;
    data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255;
  }
  return { data, width: W, height: H };
}
{
  const quad = [[40, 30], [260, 50], [250, 330], [30, 310]], img = scene(300, 360, quad);
  const found = C.detectCorners(img);
  assert.ok(found, "종이를 찾음");
  found.forEach((p, i) => assert.ok(Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1]) < 6, `모서리 ${i} 근처: ${p} vs ${quad[i]}`));
  const [w, h] = C.outSize(found, 400), flat = C.warp(img, found, w, h);
  let white = 0; for (let i = 0; i < w * h; i++) if (flat.data[i * 4] > 200 || flat.data[i * 4] < 40) white++;
  assert.ok(white / (w * h) > 0.9, "펼친 결과는 거의 종이만 (회색 바탕 없음)");
  // 종이가 없는 사진(전부 같은 회색) → null
  const gray = new Uint8ClampedArray(100 * 100 * 4).fill(70);
  assert.equal(C.detectCorners({ data: gray, width: 100, height: 100 }), null, "못 찾으면 null");
  // 사진 전체가 종이 → 전체 모서리 근처
  const full = C.detectCorners(scene(100, 100, [[-5, -5], [105, -5], [105, 105], [-5, 105]]));
  assert.ok(!full || full[2][0] > 90, "전체가 종이면 null 또는 전체");
  const d = C.defaultCorners(100, 200); assert.deepEqual(d[0], [6, 12]);
}

// ---------- 2) 문서처럼 ----------
{
  const W = 120, H = 80, data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {   // 왼쪽 어둡고(그림자) 오른쪽 밝은 종이 + 글씨
    const o = (y * W + x) * 4, paper = 130 + x, text = y > 30 && y < 34 && x % 10 < 6;
    data[o] = data[o + 1] = data[o + 2] = text ? paper * 0.25 : paper; data[o + 3] = 255;
  }
  const out = C.enhance({ data, width: W, height: H }, "doc");
  const at = (x, y) => out.data[(y * W + x) * 4];
  assert.ok(at(5, 10) > 235 && at(115, 10) > 235, `그림자 진 종이도 하얗게: ${at(5, 10)}, ${at(115, 10)}`);
  assert.ok(at(2, 32) < 90 && at(112, 32) < 90, `글씨는 진하게: ${at(2, 32)}, ${at(112, 32)}`);
}

// ---------- 3) AI 결과 정리 ----------
{
  const n = C.normalize({
    supplier: { name: " 행복상회 ", biz_no: "123-45-67890", phone: "" }, invoice_date: "2026-12-03", doc_no: "",
    items: [
      { name: "양파", spec: "15kg", unit: "망", qty: "2", unit_price: "18,000", amount: null, tax: null, note: "" },
      { name: "대파", spec: "1단", unit: "단", qty: 10, unit_price: 3000, amount: 31000, tax: null, note: "" },
      { name: "", spec: "", unit: "", qty: null, unit_price: null, amount: null, tax: null, note: "" },
      { name: "깐마늘", spec: "1kg", unit: "kg", qty: 3, unit_price: null, amount: 27000, tax: null, note: "" },
    ],
    supply_total: 94000, tax_total: null, grand_total: null, confidence: "high", warnings: [],
  });
  assert.equal(n.supplier, "행복상회"); assert.equal(n.supplier_biz, "123-45-67890");
  assert.equal(n.items.length, 3, "빈 줄 빠짐");
  assert.equal(n.items[0].unit_price, 18000); assert.equal(n.items[0].amount, 36000, "금액 없으면 수량 × 단가");
  assert.equal(n.items[2].unit_price, 9000, "단가 없으면 금액 ÷ 수량");
  assert.ok(n.warnings.some(w => w.includes("대파")), "수량 × 단가 ≠ 금액 경고");
  assert.ok(!n.warnings.some(w => w.includes("공급가액")), "품목 합 94,000 = 공급가액");
  assert.equal(n.grand_total, 94000, "합계 없으면 공급가액 + 세액");
  const bad = C.normalize({ supplier: { name: "A" }, invoice_date: "", items: [{ name: "쌀", qty: 1, unit_price: 50000, amount: 50000 }], supply_total: 90000 });
  assert.ok(bad.warnings.some(w => w.includes("거래일자")), "날짜 없음 경고");
  assert.ok(bad.warnings.some(w => w.includes("공급가액")), "품목 합 ≠ 공급가액 경고");
  assert.equal(bad.invoice_date, null);
  assert.equal(bad.month_balance, null, "월말 합계 없으면 null"); assert.equal(bad.balance_label, "");
  const mb = C.normalize({ supplier: { name: "A" }, invoice_date: "2026-11-30", items: [], month_balance: "1,234,500", balance_label: " 채권 잔액 " });
  assert.equal(mb.month_balance, 1234500, "월말 합계 숫자로"); assert.equal(mb.balance_label, "채권 잔액");
  assert.equal(C.toNum("(1,200)"), -1200); assert.equal(C.toNum("12,345원"), 12345); assert.equal(C.toNum("abc"), null);
}

// ---------- 4) 매달 변동 ----------
{
  const inv = (id, supplier, date, items, status = "confirmed") => ({ id, supplier, invoice_date: date, status, items, grand_total: items.reduce((t, o) => t + o.amount, 0) });
  const it = (name, spec, qty, unit_price) => ({ name, spec, unit: "", qty, unit_price, amount: qty * unit_price });
  const all = [
    inv("a", "행복상회", "2026-11-05", [it("양파", "15kg", 2, 18000), it("대파", "1단", 10, 3000), it("깻잎", "1kg", 1, 12000)]),
    inv("b", "(주)바다수산", "2026-11-20", [it("고등어", "", 20, 4000)]),
    inv("c", "행복상회", "2026-12-02", [it("양파", "15kg", 2, 19800), it("대파 ", "1단", 10, 2700), it("감자", "20kg", 1, 32000)]),
    inv("d", "행복 상회", "2026-12-15", [it("양파", "15KG", 1, 21000)]),
    inv("e", "바다수산", "2026-12-10", [it("고등어", "", 20, 4040)], "extracted"),
    inv("f", "행복상회", "2026-12-20", [it("양파", "15kg", 99, 1)], "scanned"),   // 사진만 → 빠짐
    { ...inv("g", "행복상회", "2026-12-21", [it("양파", "15kg", 99, 1)]), deleted_at: "2026-12-22" },   // 지운 것 → 빠짐
  ];
  const R = C.compare(all, "2026-12");
  assert.equal(R.prevYm, "2026-11");
  const by = n => R.rows.find(r => r.name.trim() === n);
  const onion = by("양파");
  assert.equal(onion.qty, 3, "업체 이름 띄어쓰기·규격 대소문자 달라도 같은 품목");
  assert.equal(onion.avg, (2 * 19800 + 21000) / 3, "평균 단가 = 금액 ÷ 수량");
  assert.equal(onion.status, "up"); assert.ok(Math.abs(onion.change - (20200 / 18000 - 1)) < 1e-9);
  assert.ok(onion.inMonth, "이번 달 안에서 단가 바뀜 (19,800 → 21,000)");
  assert.equal(by("대파").status, "down");
  assert.equal(by("고등어").status, "same", "1% 변동은 그대로 (3% 기준), (주) 떼고 같은 업체");
  assert.equal(by("감자").status, "new");
  assert.deepEqual(R.gone.map(g => g.name), ["깻잎"]);
  assert.deepEqual(R.summary, { up: 1, down: 1, new: 1, gone: 1 });
  assert.equal(R.rows[0].name, "양파", "오른 품목이 맨 위");
  assert.equal(R.cur.count, 3, "사진만·지운 명세서 빠짐");
  assert.equal(R.cur.total, 2 * 19800 + 10 * 2700 + 32000 + 21000 + 20 * 4040);
  assert.equal(R.impact, Math.round((onion.avg - 18000) * 3 + (2700 - 3000) * 10), "단가 변동 영향");
  const sup = R.suppliers.find(s => s.name.includes("행복"));
  assert.equal(sup.total, 2 * 19800 + 10 * 2700 + 32000 + 21000); assert.equal(sup.prevTotal, 36000 + 30000 + 12000);
  assert.equal(C.prevYM("2026-01"), "2025-12");
}

console.log("거래명세서 계산 통과");

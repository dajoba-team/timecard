// ============================================================
// 거래명세서 — 화면과 상관없는 계산만 모은 파일 (브라우저 window.InvoiceCore / node require 둘 다)
//   1) 스캔: 종이 네 모서리 찾기 · 비뚤어진 사진 펴기(원근 보정) · 문서처럼 하얗게
//   2) AI 결과 정리: 숫자·날짜 다듬기, 합계 확인
//   3) 매달 변동: 품목별 단가·수량을 지난달과 비교
// ============================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.InvoiceCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------- 1) 스캔 ----------
  // 4점 → 4점 원근 변환(호모그래피). from/to: [[x,y]×4] (왼위, 오위, 오아래, 왼아래). 반환: 3×3 행렬(길이 9, h33 = 1)
  function homography(from, to) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = from[i], [u, v] = to[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    const h = solve(A, b);
    return h ? [...h, 1] : null;
  }
  function solve(A, b) {   // 가우스 소거 (부분 피벗)
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  const applyH = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // 펼친 결과 크기: 네 변 길이로 정하고, 긴 변을 maxLong 이하로
  function outSize(c, maxLong = 2000) {
    let w = Math.max(dist(c[0], c[1]), dist(c[3], c[2])), h = Math.max(dist(c[0], c[3]), dist(c[1], c[2]));
    const s = Math.min(1, maxLong / Math.max(w, h, 1));
    return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
  }

  // 원근 보정: src {data,width,height}(RGBA) 의 네 모서리 c 를 w×h 직사각형으로. 양선형 보간
  function warp(src, c, w, h) {
    const H = homography([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]], c);   // 결과 → 원본 좌표
    const out = new Uint8ClampedArray(w * h * 4), S = src.data, SW = src.width, SH = src.height;
    for (let y = 0; y < h; y++) {
      // 한 줄 안에서는 분자·분모가 x에 따라 일정하게 늘어나요 (곱셈 줄이기)
      let nx = H[1] * y + H[2], ny = H[4] * y + H[5], nw = H[7] * y + H[8];
      for (let x = 0; x < w; x++, nx += H[0], ny += H[3], nw += H[6]) {
        const sx = nx / nw, sy = ny / nw, o = (y * w + x) * 4;
        const x0 = Math.floor(sx), y0 = Math.floor(sy);
        if (x0 < 0 || y0 < 0 || x0 >= SW - 1 || y0 >= SH - 1) { out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = 255; continue; }
        const fx = sx - x0, fy = sy - y0, i00 = (y0 * SW + x0) * 4, i10 = i00 + 4, i01 = i00 + SW * 4, i11 = i01 + 4;
        for (let k = 0; k < 3; k++) {
          const t = S[i00 + k] + (S[i10 + k] - S[i00 + k]) * fx, bt = S[i01 + k] + (S[i11 + k] - S[i01 + k]) * fx;
          out[o + k] = t + (bt - t) * fy;
        }
        out[o + 3] = 255;
      }
    }
    return { data: out, width: w, height: h };
  }

  // 종이 네 모서리 자동 찾기 (작게 줄인 사진에서): 밝은 종이 부분 중 가장 큰 덩어리의 꼭짓점
  //   못 찾으면 null → 화면에서 기본 위치(가장자리 안쪽)로
  function detectCorners(img) {
    const { data, width: W, height: H } = img, n = W * H, g = new Uint8Array(n), hist = new Array(256).fill(0);
    for (let i = 0; i < n; i++) { const v = (data[i * 4] * 299 + data[i * 4 + 1] * 587 + data[i * 4 + 2] * 114) / 1000 | 0; g[i] = v; hist[v]++; }
    const t = otsu(hist, n), mask = new Uint8Array(n);
    for (let i = 0; i < n; i++) mask[i] = g[i] > t ? 1 : 0;
    // 가장 큰 밝은 덩어리 (4방향 연결)
    const lab = new Int32Array(n), stack = new Int32Array(n);
    let best = -1, bestSize = 0, cur = 0;
    for (let s = 0; s < n; s++) {
      if (!mask[s] || lab[s]) continue;
      cur++; let sp = 0, size = 0; stack[sp++] = s; lab[s] = cur;
      while (sp) {
        const p = stack[--sp]; size++;
        const x = p % W, y = (p / W) | 0;
        if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = cur; stack[sp++] = p - 1; }
        if (x < W - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = cur; stack[sp++] = p + 1; }
        if (y > 0 && mask[p - W] && !lab[p - W]) { lab[p - W] = cur; stack[sp++] = p - W; }
        if (y < H - 1 && mask[p + W] && !lab[p + W]) { lab[p + W] = cur; stack[sp++] = p + W; }
      }
      if (size > bestSize) { bestSize = size; best = cur; }
    }
    if (best < 0 || bestSize < n * 0.15 || bestSize > n * 0.985) return null;   // 너무 작거나 사진 전체가 종이
    let tl, tr, br, bl, mTL = Infinity, mTR = -Infinity, mBR = -Infinity, mBL = Infinity;
    for (let p = 0; p < n; p++) {
      if (lab[p] !== best) continue;
      const x = p % W, y = (p / W) | 0, s = x + y, d = x - y;
      if (s < mTL) { mTL = s; tl = [x, y]; }
      if (s > mBR) { mBR = s; br = [x, y]; }
      if (d > mTR) { mTR = d; tr = [x, y]; }
      if (d < mBL) { mBL = d; bl = [x, y]; }
    }
    const quad = [tl, tr, br, bl];
    return quadArea(quad) > n * 0.12 ? quad : null;
  }
  function otsu(hist, n) {
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, t = 128;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sB += i * hist[i];
      const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; t = i; }
    }
    return t;
  }
  const quadArea = q => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % 4]; return s + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;
  const defaultCorners = (W, H, m = 0.06) => [[W * m, H * m], [W * (1 - m), H * m], [W * (1 - m), H * (1 - m)], [W * m, H * (1 - m)]];

  // 문서처럼: 그림자·누런 종이를 하얗게, 글씨는 진하게 (mode 'doc' = 흑백 문서, 'color' = 색 유지하며 밝게)
  function enhance(img, mode = "doc") {
    const { data, width: W, height: H } = img, n = W * H, g = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = (data[i * 4] * 299 + data[i * 4 + 1] * 587 + data[i * 4 + 2] * 114) / 1000;
    // 배경(종이 밝기) = 넓게 흐린 밝기. 적분 이미지로 상자 평균
    const r = Math.max(8, Math.round(Math.max(W, H) / 40)), I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
    const out = new Uint8ClampedArray(n * 4);
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1), area = (y1 - y0) * (x1 - x0);
        const bg = Math.max(40, (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / area * 1.04);
        const i = y * W + x, o = i * 4, k = Math.min(3, 255 / bg);   // 그림자가 진해도 종이를 하얗게 (최대 3배)
        if (mode === "doc") {
          let v = g[i] * k; v = v > 235 ? 255 : v < 60 ? v * 0.6 : (v - 60) * (255 / 175);   // 대비 높이기
          out[o] = out[o + 1] = out[o + 2] = v;
        } else {
          out[o] = data[o] * k; out[o + 1] = data[o + 1] * k; out[o + 2] = data[o + 2] * k;
        }
        out[o + 3] = 255;
      }
    }
    return { data: out, width: W, height: H };
  }

  // ---------- 2) AI 결과 정리 ----------
  const toNum = v => {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    const s = String(v).replace(/[,\s원₩]/g, "").replace(/^\((.*)\)$/, "-$1");
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    return Number(s);
  };
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") && !isNaN(new Date(s + "T00:00:00Z"));
  // AI가 준 JSON → 저장할 모양. 수량×단가와 금액이 다르거나, 품목 합과 공급가액이 다르면 경고
  function normalize(raw) {
    const r = raw || {}, warnings = Array.isArray(r.warnings) ? r.warnings.map(String) : [];
    const items = (Array.isArray(r.items) ? r.items : []).map(it => {
      const o = {
        name: String(it.name || "").trim(), spec: String(it.spec || "").trim(), unit: String(it.unit || "").trim(),
        qty: toNum(it.qty), unit_price: toNum(it.unit_price), amount: toNum(it.amount), tax: toNum(it.tax), note: String(it.note || "").trim(),
      };
      if (o.amount === null && o.qty !== null && o.unit_price !== null) o.amount = Math.round(o.qty * o.unit_price);
      if (o.unit_price === null && o.qty && o.amount !== null) o.unit_price = Math.round(o.amount / o.qty * 100) / 100;
      return o;
    }).filter(o => o.name);
    items.forEach(o => {
      if (o.qty !== null && o.unit_price !== null && o.amount !== null && Math.abs(o.qty * o.unit_price - o.amount) > Math.max(10, Math.abs(o.amount) * 0.01))
        warnings.push(`'${o.name}' 수량 × 단가(${fmt(o.qty * o.unit_price)})와 금액(${fmt(o.amount)})이 달라요`);
    });
    const supply = toNum(r.supply_total), tax = toNum(r.tax_total), sumItems = items.reduce((t, o) => t + (o.amount || 0), 0);
    let grand = toNum(r.grand_total);
    if (grand === null && supply !== null) grand = supply + (tax || 0);
    if (supply !== null && items.length && Math.abs(sumItems - supply) > Math.max(10, supply * 0.01) && Math.abs(sumItems - (grand || 0)) > Math.max(10, (grand || 0) * 0.01))
      warnings.push(`품목 금액 합(${fmt(sumItems)})이 공급가액(${fmt(supply)})과 달라요 — 빠진 줄이 없는지 확인해 주세요`);
    const date = isDate(r.invoice_date) ? r.invoice_date : null;
    if (!date) warnings.push("거래일자를 못 읽었어요 — 날짜를 넣어 주세요");
    return {
      supplier: String(r.supplier?.name || r.supplier || "").trim(), supplier_biz: String(r.supplier?.biz_no || r.supplier_biz || "").trim() || null,
      invoice_date: date, doc_no: String(r.doc_no || "").trim() || null, items,
      supply_total: supply ?? (items.length ? sumItems : null), tax_total: tax, grand_total: grand ?? (items.length ? sumItems + (tax || 0) : null),
      month_balance: toNum(r.month_balance), balance_label: String(r.balance_label || "").trim(),
      confidence: ["high", "medium", "low"].includes(r.confidence) ? r.confidence : "medium", warnings,
    };
  }

  // ---------- 3) 매달 변동 ----------
  const norm = s => String(s || "").toLowerCase().replace(/[\s()\[\]{}·,.\-_/*]/g, "");
  // (주)·㈜·주식회사 같은 회사 표시는 빼고 비교 → '(주)바다수산' = '바다수산'
  const supplierKey = s => norm(String(s || "").replace(/\(\s*[주유]\s*\)|㈜|㈲|주식회사|유한회사|농업회사법인|영농조합법인/g, ""));
  const itemKey = (supplier, it) => supplierKey(supplier) + "|" + norm(it.name) + "|" + norm(it.spec);
  const ymOf = d => String(d || "").slice(0, 7);
  const prevYM = ym => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
  const counts = inv => !inv.deleted_at && (inv.status === "extracted" || inv.status === "confirmed") && inv.invoice_date;

  // 한 달 묶음: 품목별 수량·금액·평균 단가(금액 ÷ 수량)·최저/최고 단가, 업체별 합계
  function monthStats(invoices, ym) {
    const items = new Map(), suppliers = new Map();
    let total = 0, count = 0;
    for (const inv of invoices) {
      if (!counts(inv) || ymOf(inv.invoice_date) !== ym) continue;
      count++;
      const amt = toNum(inv.grand_total) ?? (inv.items || []).reduce((t, o) => t + (toNum(o.amount) || 0), 0);
      total += amt || 0;
      const sk = supplierKey(inv.supplier) || "(업체 없음)", s = suppliers.get(sk) || { name: inv.supplier || "(업체 없음)", total: 0, count: 0 };
      s.total += amt || 0; s.count++; suppliers.set(sk, s);
      for (const it of inv.items || []) {
        if (!it.name) continue;
        const k = itemKey(inv.supplier, it), qty = toNum(it.qty), price = toNum(it.unit_price), amount = toNum(it.amount);
        const o = items.get(k) || { key: k, name: it.name, spec: it.spec || "", unit: it.unit || "", supplier: inv.supplier || "", qty: 0, amount: 0, priced: 0, pricedQty: 0, min: null, max: null, last: null, lastDate: "" };
        if (qty !== null) o.qty += qty;
        if (amount !== null) o.amount += amount;
        if (price !== null) {
          if (qty) { o.priced += price * qty; o.pricedQty += qty; }
          o.min = o.min === null ? price : Math.min(o.min, price); o.max = o.max === null ? price : Math.max(o.max, price);
          if (inv.invoice_date >= o.lastDate) { o.last = price; o.lastDate = inv.invoice_date; }
        }
        items.set(k, o);
      }
    }
    for (const o of items.values()) o.avg = o.pricedQty ? Math.round(o.priced / o.pricedQty * 100) / 100 : o.last;
    return { ym, items, suppliers, total, count };
  }

  // 이번 달 vs 지난달. threshold: 이만큼(비율) 넘게 바뀌면 '오름/내림'
  function compare(invoices, ym, threshold = 0.03) {
    const cur = monthStats(invoices, ym), prev = monthStats(invoices, prevYM(ym)), rows = [];
    for (const o of cur.items.values()) {
      const p = prev.items.get(o.key), change = p && p.avg && o.avg !== null ? (o.avg - p.avg) / p.avg : null;
      rows.push({ ...o, prevAvg: p ? p.avg : null, prevQty: p ? p.qty : null, change,
        status: !p ? "new" : change === null ? "same" : change >= threshold ? "up" : change <= -threshold ? "down" : "same",
        inMonth: o.min !== null && o.max !== null && o.max - o.min > Math.max(1, o.min * 0.005) });
    }
    const gone = [...prev.items.values()].filter(p => !cur.items.has(p.key));
    const order = { up: 0, down: 1, new: 2, same: 3 };
    rows.sort((a, b) => order[a.status] - order[b.status] || Math.abs(b.change || 0) - Math.abs(a.change || 0) || b.amount - a.amount);
    const sup = [...new Set([...cur.suppliers.keys(), ...prev.suppliers.keys()])].map(k => ({
      name: (cur.suppliers.get(k) || prev.suppliers.get(k)).name, total: cur.suppliers.get(k)?.total || 0, prevTotal: prev.suppliers.get(k)?.total || 0, count: cur.suppliers.get(k)?.count || 0,
    })).sort((a, b) => b.total - a.total);
    // 단가 변동이 이번 달 금액에 준 영향 = (이번 단가 − 지난 단가) × 이번 수량
    const impact = rows.reduce((t, r) => t + (r.status === "up" || r.status === "down" ? (r.avg - r.prevAvg) * (r.qty || 0) : 0), 0);
    return { ym, prevYm: prev.ym, cur, prev, rows, gone, suppliers: sup, impact: Math.round(impact),
      summary: { up: rows.filter(r => r.status === "up").length, down: rows.filter(r => r.status === "down").length, new: rows.filter(r => r.status === "new").length, gone: gone.length } };
  }

  // ---------- 4) 식자재 결제 (v61) ----------
  // ym 달(거래일자 기준) 명세서를 업체별로 묶어 다음 달 초에 보낼 금액을 정해요.
  //   보낼 금액 = 월말 합계(month_balance)가 있는 가장 늦은 명세서의 그 금액 (없으면 명세서 합계를 더하고 'noBalance' 경고) + 조정(반품·할인 −)
  //   sups = { [업체키]: { name, bank:{ code, acct, holder }, method:'transfer'|'card', acctOk } }
  //   pay  = 이번 결제 기록 { items:{ [업체키]: { adj, paidAt, paidAmt } } }, prevPay = 지난달 결제 기록 (갑자기 크게 늘었는지 비교)
  //   서버 알림(supabase/functions/tc-notyet-check/invpay.mjs)도 같은 규칙 — tests/invpay.test.js가 같은지 확인
  const digits = s => String(s || "").replace(/\D/g, "");
  function settle(invoices, ym, sups, pay, prevPay) {
    const SUP = sups || {}, P = (pay && pay.items) || {}, PP = (prevPay && prevPay.items) || {};
    const groups = new Map();
    for (const v of invoices || []) {
      if (!v || v.deleted_at || ymOf(v.invoice_date) !== ym) continue;
      const key = supplierKey(v.supplier); if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(v);
    }
    const rows = [...groups.entries()].map(([key, list]) => {
      list.sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date)) || String(a.created_at || "").localeCompare(String(b.created_at || "")));
      const balInv = [...list].reverse().find(v => toNum(v.month_balance) !== null) || null;
      const sum = list.reduce((t, v) => t + (toNum(v.grand_total) || 0), 0);
      const base = balInv ? toNum(balInv.month_balance) : sum;
      const sup = SUP[key] || null, p = P[key] || {};
      const adj = toNum(p.adj) || 0, amount = Math.round(base + adj);
      const method = sup && sup.method === "card" ? "card" : "transfer";
      const bank = sup && sup.bank && digits(sup.bank.acct) && sup.bank.code ? sup.bank : null;
      const unconfirmed = list.filter(v => v.status !== "confirmed").length;
      const prevAmt = PP[key] && PP[key].paidAt ? toNum(PP[key].paidAmt) : null;
      const issues = [];
      if (!balInv) issues.push("noBalance");
      if (unconfirmed) issues.push("unconfirmed");
      if (method === "transfer" && !bank) issues.push("noAcct");
      if (method === "transfer" && bank && sup.acctOk === false) issues.push("acctCheck");
      if (prevAmt && amount > prevAmt * 1.5 && amount - prevAmt >= 100000) issues.push("jump");
      const paid = !!p.paidAt;
      const ready = method === "transfer" && !!bank && sup.acctOk !== false && amount > 0 && !paid;
      return { key, name: (sup && sup.name) || list[list.length - 1].supplier, count: list.length, base, src: balInv ? "balance" : "sum",
        balDate: balInv ? balInv.invoice_date : null, balLabel: balInv ? String(balInv.balance_label || "") : "", balId: balInv ? balInv.id : null,
        adj, amount, method, bank, sup, issues, unconfirmed, paid, paidAt: p.paidAt || null, paidAmt: toNum(p.paidAmt), prevAmt, ready };
    }).sort((a, b) => String(a.name).localeCompare(String(b.name), "ko"));
    const send = rows.filter(r => r.ready);
    return { ym, rows, send, total: send.reduce((t, r) => t + r.amount, 0),
      paidCount: rows.filter(r => r.paid).length, paidTotal: rows.filter(r => r.paid).reduce((t, r) => t + (r.paidAmt ?? r.amount), 0),
      left: rows.filter(r => r.method === "transfer" && !r.paid && r.amount > 0) };
  }

  const fmt = v => (v === null || v === undefined || v === "") ? "" : Number(v).toLocaleString("ko-KR", { maximumFractionDigits: 2 });

  return { homography, applyH, outSize, warp, detectCorners, defaultCorners, enhance, otsu, toNum, normalize, norm, supplierKey, itemKey, prevYM, monthStats, compare, settle, digits, fmt };
});

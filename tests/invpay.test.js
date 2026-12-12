// 식자재 결제일 알림 (v61): 서버 규칙(invpay.mjs) — 언제 알림, 보낼 금액이 앱 settle()과 같은지
const assert = require('assert');
const path = require('path');
(async () => {
  const P = await import('../supabase/functions/tc-notyet-check/invpay.mjs');
  const C = require(path.join(__dirname, '..', 'public', 'invoice-core.js'));
  const kst = (ds, hm) => new Date(`${ds}T${hm}:00+09:00`).getTime();
  assert.strictEqual(P.invpayPlan(kst('2026-12-01', '08:59')), null, '9시 전엔 없음');
  assert.deepStrictEqual(P.invpayPlan(kst('2026-12-01', '09:00')), { ym:'2026-11', kind:'due' });
  assert.deepStrictEqual(P.invpayPlan(kst('2027-01-02', '10:00')), { ym:'2026-12', kind:'due' }, '해 넘김');
  assert.deepStrictEqual(P.invpayPlan(kst('2026-12-03', '09:30')), { ym:'2026-11', kind:'remind' });
  assert.strictEqual(P.invpayPlan(kst('2026-12-06', '12:00')), null, '6일부터는 없음');
  assert.strictEqual(P.nextYm('2026-12'), '2027-01');
  const inv = [
    { id:'1', supplier:'(주)행복상회', invoice_date:'2026-11-10', grand_total:100000, status:'confirmed' },
    { id:'2', supplier:'행복상회', invoice_date:'2026-11-30', grand_total:20000, month_balance:552186, status:'extracted' },
    { id:'3', supplier:'바다수산', invoice_date:'2026-11-15', grand_total:40000, status:'confirmed' },
    { id:'4', supplier:'바다수산', invoice_date:'2026-11-29', grand_total:30000, status:'confirmed' },
    { id:'5', supplier:'서린주류주식회사', invoice_date:'2026-11-29', grand_total:88000, status:'confirmed' },
    { id:'6', supplier:'청과', invoice_date:'2026-11-12', grand_total:50000, status:'confirmed', deleted_at:'x' },
    { id:'7', supplier:'청과', invoice_date:'2026-10-31', grand_total:50000, status:'confirmed' },
  ];
  const sups = { 행복상회:{ bank:{ code:'004', acct:'123-45-678', holder:'행복' } }, 바다수산:{ bank:{ code:'011', acct:'301-0000-1111', holder:'바다' }, acctOk:false }, 서린주류:{ method:'card' } };
  const pay = { items:{ 행복상회:{ adj:-2186 } } };
  const s = P.invpaySummary(inv, '2026-11', sups, pay);
  assert.deepStrictEqual(s, { n:2, total:550000 + 70000, card:1, noAcct:0, acctCheck:1, noBalance:1, paid:0 });
  // 앱과 같은 금액
  const R = C.settle(inv, '2026-11', sups, pay, null);
  assert.strictEqual(R.rows.find(r => r.key === '행복상회').amount, 550000);
  assert.strictEqual(R.rows.find(r => r.key === '바다수산').amount, 70000);
  assert.ok(R.rows.find(r => r.key === '바다수산').issues.includes('acctCheck') && R.rows.find(r => r.key === '바다수산').issues.includes('noBalance'));
  assert.strictEqual(R.send.length, 1, '계좌 확인 안 한 곳은 파일에서 빠짐'); assert.strictEqual(R.total, 550000);
  assert.strictEqual(P.supplierKey('서린주류주식회사'), C.supplierKey('서린주류주식회사'), '업체 이름 묶는 규칙이 같음');
  // 보낸 곳은 빠짐
  const s2 = P.invpaySummary(inv, '2026-11', sups, { items:{ 행복상회:{ paidAt:1 }, 바다수산:{ paidAt:1 } } });
  assert.strictEqual(s2.n, 0); assert.strictEqual(s2.paid, 2);
  const pl = P.invpayPayload('2026-11', s, 'due');
  assert.ok(pl.title.includes('11월 식자재 결제일') && pl.body.includes('2곳') && pl.body.includes('620,000원') && pl.body.includes('계좌가 바뀌어') && pl.url === '/#invpay');
  assert.ok(P.invpayPayload('2026-11', s, 'remind').title.includes('아직 2곳'));
  // 급증 경고 (지난달보다 1.5배·10만원 이상)
  const R2 = C.settle(inv, '2026-11', sups, pay, { items:{ 행복상회:{ paidAt:1, paidAmt:300000 } } });
  assert.ok(R2.rows.find(r => r.key === '행복상회').issues.includes('jump'));
  console.log('invpay ok');
})().catch(e => { console.error(e); process.exit(1); });

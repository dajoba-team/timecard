// v56: 포괄임금제(주휴수당 따로 계산 끄기) = 그래프·직원별 급여·임금대장이 ③ 월 마감(시급 × 급여 시간)과 같게
//      + 직원 계좌 · 국민은행 대량이체 파일(엑셀)
const assert = require('assert');
const fs = require('fs');
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'' };
let last = '';
global.document = { addEventListener(){}, querySelector: s => s === '#view' ? { set innerHTML(v){ last = v; } } : s === '#toasts' ? { prepend(){} } : el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
global.window = { tcStore:{ use: async () => null, invoke: async () => ({ ok:true }) } };
global.location = { hash:'' }; global.localStorage = { getItem: () => null, setItem(){} }; global.scrollTo = () => {}; global.setInterval = () => 0;
let src = fs.readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\n');
src += `
S.config = { storeName:'반포식스 본점' };
const sched = Array.from({ length:7 }, (_, i) => ({ on: i >= 1 && i <= 5, start:'09:00', end:'18:00', brk:60 }));
S.staff = [
  { id:'c', name:'알바', wage:11500, hireDate:'2026-10-01', deduct:'none', sched, active:true, order:10, bank:{ code:'004', acct:'12345678901234', holder:'' } },
  { id:'e', name:'계좌없음', wage:12000, hireDate:'2026-10-01', deduct:'biz', sched, active:true, order:20 },
];
const oct = new Map();
for (let d = 1; d <= 31; d++){ const ds = '2026-10-' + String(d).padStart(2, '0'), w = parseDate(ds).getDay();
  if (w >= 1 && w <= 5) for (const id of ['c', 'e']) oct.set(id + '_' + ds, { id: id + '_' + ds, staffId:id, date:ds, kind:'work', in: at(ds, '08:57'), out: at(ds, id === 'c' ? '18:07' : '18:00'), sched:{ start:'09:00', end:'18:00', brk:60 }, lateMin:0 }); }
S.months['2026-10'] = oct; S.months['2026-09'] = new Map(); S.monthLoaded['2026-10'] = S.monthLoaded['2026-09'] = true; S.ready.staff = true; S.ready.reports = true;
S.reports['2026-10'] = { adv:{ c:100000 } };
S.db = { doc: p => ({ set: async d => { if (p === 'config/main') S.config = d; }, update: async () => {} }), collection: () => ({ doc: () => ({}), onSnapshot: () => () => {} }) };
const ym = '2026-10', now = Date.now();
(async () => {
  // ----- 주휴수당 따로 계산 (기본 켜짐) -----
  let o = monthSummary(S.staff[0], ym, now);
  assert.ok(o.holiday > 0, '켜져 있으면 주휴수당 있음');
  assert.strictEqual(o.gross, pureOf(o) + o.holiday, '켜짐: 지급 = 시급 × 급여 시간 + 주휴');
  assert.ok(ledgerData(ym).cols.some(c => c[0] === '주휴수당'), '임금대장 주휴수당 칸');
  S.mode = 'owner'; S.unlocked = true; S.tab = 'work'; S.recSub = 'close'; S.month = ym; render(true);
  assert.ok(last.includes('data-act="holOff"'), '포괄임금제 끄기 버튼');
  // ----- 포괄임금제: 끄기 -----
  await ACT.holOff();
  assert.strictEqual(cfg().weeklyHoliday, false, '설정 저장');
  o = monthSummary(S.staff[0], ym, now);
  assert.strictEqual(o.holiday, 0, '주휴수당 없음');
  assert.strictEqual(o.gross, pureOf(o), '직원별 급여 지금까지 = ③ 시급 × 급여 시간 (1원 차이도 없이)');
  assert.strictEqual(o.base + o.otPay, Math.floor(o.paid * 11500 / 60), '기본 + 추가 = 시급 × 급여 시간');
  const series = costSeries(ym, now), tot = S.staff.reduce((t, s) => t + monthSummary(s, ym, now).gross, 0);
  assert.strictEqual(series[series.length - 1].actual, tot, '그래프 마지막 = 직원별 급여 합계');
  const L = ledgerData(ym);
  assert.ok(!L.cols.some(c => c[0] === '주휴수당'), '임금대장 주휴수당 칸 없음');
  assert.strictEqual(L.rows[0].length, L.cols.length, '칸 수 맞음');
  const gi = L.cols.findIndex(c => c[0] === '지급총액');
  assert.strictEqual(L.rows[0][gi], pureOf(o), '임금대장 지급총액 = 시급 × 급여 시간');
  assert.ok(ledgerCSV(ym).split(String.fromCharCode(13, 10))[0].indexOf('주휴') < 0, 'CSV에도 주휴 없음');
  assert.ok(ledgerDoc(ym).includes('포괄임금제'), '임금대장 안내 문구');
  render(true);
  assert.ok(!last.includes('<th class="r">주휴</th>'), '직원별 급여 표에 주휴 칸 없음');
  assert.ok(!last.includes('data-act="holOff"'), '끄기 버튼 사라짐');
  assert.ok(last.includes('주휴 포함 최저 미만'), '포괄 시급 11,500원 < 12,384원 안내');
  // ----- 급여 이체 -----
  assert.ok(last.includes('급여 이체'), '이체 표');
  assert.ok(last.includes('123*******1234'), '계좌 가려서 표시');
  assert.ok(last.includes('data-act="kbFile"'), '국민은행 파일 버튼');
  assert.ok(/계좌 없음/.test(last), '계좌 없는 직원 표시');
  const rows = kbTransferData(ym);
  assert.strictEqual(rows.length, 1, '계좌 있는 직원만');
  const [code, acct, amt, memo, mine] = rows[0];
  assert.strictEqual(code, '004'); assert.strictEqual(acct, '12345678901234');
  assert.strictEqual(amt, pureOf(o) - 100000, '이체 금액 = 남은 금액 (선지급 뺌)');
  assert.ok(memo.length <= 7 && memo.endsWith('10월급여'), '받는분 통장 표시: ' + memo);
  assert.strictEqual(mine, '알바', '내 통장 표시 = 직원 이름');
  // 엑셀 파일 모양
  const parts = xlsxParts(rows, [8, 20, 12, 14, 12]);
  const buf = Buffer.concat(parts.map(p => Buffer.from(p)));
  assert.strictEqual(buf.readUInt32LE(0), 0x04034b50, 'zip 시작');
  const eocd = buf.length - 22;
  assert.strictEqual(buf.readUInt32LE(eocd), 0x06054b50, 'zip 끝'); assert.strictEqual(buf.readUInt16LE(eocd + 10), 5, '파일 5개');
  const txt = buf.toString('utf8');
  assert.ok(txt.includes('<t>004</t>') && txt.includes('<t>12345678901234</t>') && txt.includes('<v>' + amt + '</v>'), '은행코드·계좌는 글자(앞 0 유지), 금액은 숫자');
  assert.ok(!/은행코드/.test(txt), '제목 줄 없음');
  if (process.env.XLSX_OUT) require('fs').writeFileSync(process.env.XLSX_OUT, buf);
  console.log('bank ok');
})().catch(e => { console.error(e); process.exit(1); });
`;
eval(src);

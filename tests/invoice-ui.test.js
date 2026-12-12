// v59: 식자재 명세서 메뉴 + 메뉴 순서 바꾸기 (▲▼) — 가짜 저장소로 화면·저장 확인
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'' };
const view = { innerHTML:'' }, top = { innerHTML:'' };
const fields = {};
global.document = { addEventListener(){}, querySelector: s => s === '#view' ? view : s === '#top' ? top : s === '#toasts' ? { prepend(){} } : fields[s] || el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
global.window = { addEventListener(){} };
global.history = { state:null, pushState(s){ this.state = s; } };
global.location = { hash:'' }; global.scrollTo = () => {}; global.setInterval = () => 0;
global.localStorage = { getItem: () => null, setItem(){}, removeItem(){} };
global.FileReader = class { readAsDataURL(){ this.result = 'data:image/jpeg;base64,QUJD'; this.onload(); } };
const box = { exports:{} };
new Function('module', fs.readFileSync(path.join(__dirname, '..', 'public', 'invoice-core.js'), 'utf8'))(box);
global.window.InvoiceCore = box.exports;
const W = JSON.parse(fs.readFileSync('writes.json', 'utf8'));
let src = fs.readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\n');
src += `
const sets = [], ups = [], calls = [];
const docs = {};
S.db = { doc: p => ({ get: async () => ({ exists: p in docs, data: () => docs[p] }), set: async d => { sets.push([p, d]); docs[p] = d; }, update: async () => {}, delete: async () => {} }), collection: () => ({ doc: () => ({}), onSnapshot: () => () => {} }) };
S.config = { ...W[0].data };
S.staff = W.filter(w => w.collection === 'staff').map(w => ({ id:w.doc_id, ...w.data }));
S.ready.staff = true; S.months[ymOf(todayStr())] = new Map(); S.monthLoaded[ymOf(todayStr())] = true;
const ym = ymOf(todayStr()), prev = (() => { const [y, m] = ym.split('-').map(Number), d = new Date(y, m - 2, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })();
const it = (name, spec, qty, unit_price) => ({ name, spec, unit:'', qty, unit_price, amount:qty * unit_price });
const rows = [
  { id:'a', supplier:'행복상회', invoice_date:prev + '-05', status:'confirmed', image_path:'p/a.jpg', items:[it('양파', '15kg', 2, 18000)], grand_total:36000, created_at:'1' },
  { id:'b', supplier:'행복상회', invoice_date:ym + '-02', status:'confirmed', image_path:'p/b.jpg', items:[it('양파', '15kg', 2, 20000)], grand_total:40000, created_at:'2' },
  { id:'c', supplier:'', invoice_date:null, status:'scanned', image_path:'p/c.jpg', items:[], grand_total:null, created_at:'3' },
];
window.tcStore = {
  invoices: {
    list: async (from, to) => { calls.push(['list', from, to]); return rows.map(r => ({ ...r })); },
    urls: async ps => ps.map(p => ({ path:p, signedUrl:'https://x/' + p })),
    update: async (id, u) => { ups.push([id, u]); return { ...rows.find(r => r.id === id), ...u }; },
    download: async () => ({}),
  },
  invoke: async (name, body) => { calls.push(['invoke', name, !!body.image]); return { model:'claude-opus-5-5', usage:{}, data:{
    supplier:{ name:'바다수산', biz_no:'', phone:'' }, invoice_date:ym + '-09', doc_no:'',
    items:[{ name:'고등어', spec:'', unit:'마리', qty:10, unit_price:4000, amount:40000, tax:null, note:'' }],
    supply_total:40000, tax_total:null, grand_total:40000, month_balance:'552,186', balance_label:'총 미수금', confidence:'high', warnings:[] } }; },
};
const tick = () => new Promise(r => setTimeout(r, 5));
const navOrder = () => [...top.innerHTML.matchAll(/data-act="tab" data-v="(\\w+)"/g)].map(m => m[1]);
(async () => {
  S.mode = 'owner'; S.unlocked = true;
  // ----- 메뉴: 근무·급여 다음에 식자재 명세서 -----
  ACT.tab({ v:'now' }); render(true);
  const base = navOrder();
  assert.ok(top.innerHTML.includes('식자재 명세서'), '메뉴에 식자재 명세서');
  assert.strictEqual(base[base.indexOf('work') + 1], 'invoice', '근무·급여 바로 다음');
  // ----- 메뉴 순서 바꾸기 -----
  ACT.tab({ v:'staff' }); S.editing = null; render(true);
  assert.ok(view.innerHTML.includes('id="menuOrderSec"') && !view.innerHTML.includes('data-act="moveTab"'), '직원·설정에는 안내만 (따로 목록 없음, 메뉴를 끌어서)');
  assert.ok(top.innerHTML.includes('title="끌어서 순서 바꾸기"'), '메뉴 버튼에 끌기 안내');
  await ACT.moveTab({ k:'invoice', dir:'-1' });
  let o = navOrder();
  assert.strictEqual(o.indexOf('invoice') + 1, o.indexOf('work'), '한 칸 위로 = 근무·급여 앞');
  const last = sets[sets.length - 1];
  assert.strictEqual(last[0], 'config/main', 'config/main에 저장');
  assert.deepStrictEqual(last[1].tabOrder, o, '저장된 순서 = 화면 순서');
  assert.ok(last[1].storeName !== undefined || Object.keys(last[1]).length > 1, '다른 설정은 그대로');
  await ACT.moveTab({ k:'msg', dir:'1' }); await ACT.moveTab({ k:'msg', dir:'1' });
  o = navOrder();
  assert.strictEqual(o.indexOf('msg'), base.indexOf('msg') + 2, '두 칸 아래로');
  const n = sets.length; await ACT.moveTab({ k:o[o.length - 1], dir:'1' });
  assert.strictEqual(sets.length, n, '맨 아래에서 아래로 = 그대로');
  // 끌어서 놓기 = 놓은 뒤 메뉴 순서 그대로 저장
  const drop = ['staff', ...navOrder().filter(k => k !== 'staff')];
  assert.strictEqual(await saveTabOrder(drop), true); assert.deepStrictEqual(navOrder(), drop, '끌어 놓은 순서로 메뉴'); assert.deepStrictEqual(sets[sets.length - 1][1].tabOrder, drop);
  assert.strictEqual(await saveTabOrder(drop), false, '같은 자리에 놓으면 저장 안 함');
  // 예전에 저장한 순서에 없는 새 메뉴는 기본 자리(앞 메뉴 뒤)에
  S.config = { ...S.config, tabOrder:['staff', 'now', 'work', 'msg'] };
  o = tabList().map(t => t[0]);
  assert.deepStrictEqual(o.slice(0, 4), ['staff', 'now', 'work', 'invoice'], '새 메뉴는 기본 순서의 앞 메뉴 뒤에: ' + o.join(','));
  assert.strictEqual(o.length, TABS.length, '빠진 메뉴 없음');
  S.config = { ...S.config, tabOrder:['now', 'gone', 'msg'] };
  assert.ok(!tabList().some(t => !t), '없어진 메뉴 이름은 무시');
  await ACT.tabOrderReset();
  assert.ok(!('tabOrder' in sets[sets.length - 1][1]), '처음 순서로 = tabOrder 지움');
  assert.deepStrictEqual(navOrder(), base, '처음 순서');
  // ----- 명세서 목록 -----
  ACT.tab({ v:'invoice' }); render(true); await tick(); await tick();
  assert.deepStrictEqual(calls[0], ['list', prev + '-01', (() => { const [y, m] = ym.split('-').map(Number), d = new Date(y, m, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })() + '-01'], '지난달~이번 달 불러오기');
  assert.ok(view.innerHTML.includes('거래명세서 찍기') && view.innerHTML.includes('capture="environment"'), '찍기 단추 (휴대폰 카메라)');
  assert.ok(view.innerHTML.includes('data-id="b"') && !view.innerHTML.includes('data-id="a"'), '이번 달 명세서만 (지난달 것은 목록에 없음)');
  assert.ok(view.innerHTML.includes('날짜를 넣어야 하는 명세서') && view.innerHTML.includes('data-id="c"'), '날짜 없는 사진');
  assert.ok(view.innerHTML.includes('https://x/p/b.jpg'), '사진 미리보기');
  ACT.ivSub({ v:'trend' });
  assert.ok(view.innerHTML.includes('단가가 바뀐 품목') && view.innerHTML.includes('양파') && view.innerHTML.includes('11.1%'), '식자재 변동: 양파 18,000 → 20,000 (+11.1%)');
  ACT.ivSub({ v:'list' });
  // ----- 확인 화면 → 확인 완료 -----
  ACT.ivOpen({ id:'b' });
  assert.ok(view.innerHTML.includes('data-act="ivSaveDetail"') && view.innerHTML.includes('value="양파"'), '확인 화면');
  S.inv.sheet.draft.items[0].unit_price = '21000'; S.inv.sheet.draft.items[0].amount = '42000';
  await ACT.ivSaveDetail({ confirm:'1' });
  const [id, u] = ups[ups.length - 1];
  assert.strictEqual(id, 'b'); assert.strictEqual(u.status, 'confirmed'); assert.strictEqual(u.items[0].unit_price, 21000); assert.strictEqual(u.supply_total !== undefined, true);
  assert.strictEqual(S.inv.sheet, null, '확인 완료하면 목록으로');
  // 업체·날짜 없으면 확인 완료 안 됨
  ACT.ivOpen({ id:'c' }); const before = ups.length;
  await ACT.ivSaveDetail({ confirm:'1' });
  assert.strictEqual(ups.length, before, '업체 없으면 저장 안 함');
  // ----- AI로 읽기 -----
  await ACT.ivRead({ id:'c' });
  assert.ok(calls.some(c => c[0] === 'invoke' && c[1] === 'tc-invoice-read' && c[2]), '서버 함수에 사진 보냄');
  const ai = ups[ups.length - 1][1];
  assert.strictEqual(ai.status, 'extracted'); assert.strictEqual(ai.supplier, '바다수산'); assert.strictEqual(ai.items[0].name, '고등어');
  assert.strictEqual(S.inv.sheet.kind, 'detail', '읽은 뒤 확인 화면');
  assert.strictEqual(ai.month_balance, 552186, 'AI가 읽은 월말 합계 저장'); assert.strictEqual(ai.balance_label, '총 미수금');
  assert.ok(view.innerHTML.includes('class="iv-bal"') && view.innerHTML.includes('value="552186"') && view.innerHTML.includes('value="총 미수금"'), '합계 칸에 빨간 월말 합계');
  S.inv.sheet.draft.month_balance = '600,000'; await ACT.ivSaveDetail({ confirm:'0' });
  assert.strictEqual(ups[ups.length - 1][1].month_balance, 600000, '고친 월말 합계 저장');
  ACT.ivClose(); render(true);
  assert.ok(view.innerHTML.includes('월말 합계') && view.innerHTML.includes('600,000'), '목록에도 월말 합계 (빨간 글씨)');
  ACT.ivOpen({ id:'c' });
  // 뒤로 = 확인 화면 닫기 (탭은 그대로)
  ACT.navBack(); assert.strictEqual(S.inv.sheet, null); assert.strictEqual(S.tab, 'invoice');
  // 지우기: 두 번 눌러야
  ACT.ivOpen({ id:'b' }); await ACT.ivRemove({ id:'b' });
  assert.ok(!ups.some(x => x[1].deleted_at), '한 번 누르면 확인만');
  await ACT.ivRemove({ id:'b' });
  assert.ok(ups[ups.length - 1][1].deleted_at, '두 번 누르면 deleted_at');
  assert.ok(!S.inv.rows.some(r => r.id === 'b'), '목록에서 빠짐');
  // ----- 결제 (v61): 지난달 월말 합계 → 국민은행 대량이체 -----
  S.inv.sheet = null;
  rows.push({ id:'d', supplier:'(주)행복상회', invoice_date:prev + '-28', status:'extracted', image_path:'p/d.jpg', items:[], grand_total:10000, month_balance:150000, balance_label:'총 잔액', created_at:'4' },
            { id:'e', supplier:'서린주류주식회사', invoice_date:prev + '-20', status:'confirmed', image_path:'p/e.jpg', items:[], grand_total:88000, created_at:'5' });
  S.inv.month = prev; S.inv.loadedFor = ''; S.inv.sub = 'pay'; render(true);
  for (let i = 0; i < 40 && !(S.inv.loadedFor === prev && S.inv.pay.ym === prev); i++) await tick();
  render(true);
  assert.ok(view.innerHTML.includes('행복상회') && view.innerHTML.includes('150,000원') && view.innerHTML.includes('월말 합계 (총 잔액)'), '업체별 월말 합계 (가장 늦은 명세서)');
  assert.ok(view.innerHTML.includes('계좌 넣기') && view.innerHTML.includes('계좌 없음'), '계좌 없는 곳 표시');
  let R = ivSettle(); assert.strictEqual(R.send.length, 0, '계좌 없으면 파일에 안 들어감');
  const pick = (m, b, a, h) => { fields['#ivSupMethod'] = { value:m }; fields['#ivSupBank'] = { value:b }; fields['#ivSupAcct'] = { value:a }; fields['#ivSupHolder'] = { value:h }; };
  ACT.ivSupEdit({ k:'행복상회' }); assert.ok(view.innerHTML.includes('id="ivSupAcct"'), '계좌 넣는 칸');
  pick('transfer', '004', '123-456-789012', '행복상회'); await ACT.ivSupSave({ k:'행복상회', name:'행복상회' });
  assert.strictEqual(sets[sets.length - 1][0], 'config_secret/suppliers', '거래처 계좌는 휴대폰이 못 읽는 곳에');
  R = ivSettle(); assert.strictEqual(R.send.length, 1); assert.strictEqual(R.total, 150000);
  ACT.ivSupEdit({ k:'서린주류' }); pick('card', '', '', ''); await ACT.ivSupSave({ k:'서린주류', name:'서린주류주식회사' });
  R = ivSettle(); assert.strictEqual(R.send.length, 1, '카드 결제 업체는 파일에서 빠짐');
  assert.ok(view.innerHTML.includes('카드 결제 · 송금 안 함'), '카드 결제 표시');
  const xr = ivPayRows(R);
  assert.deepStrictEqual(xr[0].slice(0, 3), ['004', '123456789012', 150000], '은행 코드 · 숫자만 계좌 · 금액');
  assert.ok(xr[0][3].length <= 7 && xr[0][3].endsWith(+prev.slice(5) + '월'), '업체 통장 표시 7자 이하');
  assert.ok(xlsxParts(xr, [8, 20, 12, 14, 12]).length > 0, '엑셀 만들기');
  // 계좌가 바뀌면 전화 확인 전까지 빠짐
  ACT.ivSupEdit({ k:'행복상회' }); pick('transfer', '088', '110-222-333444', '행복상회'); await ACT.ivSupSave({ k:'행복상회', name:'행복상회' });
  R = ivSettle(); assert.strictEqual(R.send.length, 0, '바뀐 계좌는 확인 전까지 빠짐');
  assert.ok(view.innerHTML.includes('계좌가 바뀌었어요') && view.innerHTML.includes('전화로 확인했어요'), '빨간 경고');
  await ACT.ivAcctOk({ k:'행복상회' }); R = ivSettle(); assert.strictEqual(R.send.length, 1, '확인하면 다시 들어감');
  // 조정 (반품) → 보낸 표시
  S.inv.pay.cur.items = { 행복상회:{ adj:-20000 } }; R = ivSettle(); assert.strictEqual(R.total, 130000, '조정 반영');
  await ACT.ivPayDone();
  assert.strictEqual(sets[sets.length - 1][0], 'config_secret/invpay_' + prev); assert.ok(sets[sets.length - 1][1].items.행복상회.paidAt, '보냄 기록');
  assert.strictEqual(sets[sets.length - 1][1].items.행복상회.paidAmt, 130000);
  R = ivSettle(); assert.strictEqual(R.send.length, 0, '보낸 곳은 파일에서 빠짐'); assert.strictEqual(R.paidTotal, 130000);
  S.inv.sub = 'list'; S.inv.month = ym; S.inv.loadedFor = '';
  // ----- 직원 화면에는 없음 -----
  S.mode = 'kiosk'; render(true);
  assert.ok(!top.innerHTML.includes('식자재 명세서'), '출퇴근 화면에는 메뉴 없음');
  console.log('invoice ui ok');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
`;
eval(src);

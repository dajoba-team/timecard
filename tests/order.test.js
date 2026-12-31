// v56: 직원 순서 바꾸기 (직원·설정 ▲▼) — 순서가 저장되고 다른 화면도 같은 순서
const fs = require('fs');
const assert = require('assert');
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'' };
const view = { innerHTML:'' };
global.document = { addEventListener(){}, querySelector: s => s === '#view' ? view : s === '#toasts' ? { prepend(){} } : el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
global.window = { addEventListener(){} };
global.history = { state:null, pushState(s){ this.state = s; } };
global.location = { hash:'' }; global.scrollTo = () => {}; global.setInterval = () => 0;
global.localStorage = { getItem: () => null, setItem(){}, removeItem(){} };
const W = JSON.parse(fs.readFileSync('writes.json', 'utf8'));
let src = fs.readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\n');
src += `
const ups = [];
S.db = { doc: p => ({ set: async () => {}, update: async d => { ups.push([p, d]); }, delete: async () => {} }), collection: () => ({ doc: () => ({}), onSnapshot: () => () => {} }) };
S.config = { ...W[0].data };
S.staff = W.filter(w => w.collection === 'staff').map(w => ({ id:w.doc_id, ...w.data }));
S.staff.push({ ...S.staff[0], id:'ex-4', name:'민정A', order:Date.now() - 5 }, { ...S.staff[0], id:'ex-5', name:'퇴사자', active:false, order:4 }, { ...S.staff[0], id:'ex-6', name:'민정B', order:Date.now() });
S.ready.staff = true; S.months[ymOf(todayStr())] = new Map(); S.monthLoaded[ymOf(todayStr())] = true;
const ids = () => activeStaff().map(s => s.id).join(',');
(async () => {
  S.mode = 'owner'; S.unlocked = true; ACT.tab({ v:'staff' }); S.editing = null; render(true);
  assert.ok(view.innerHTML.includes('data-act="moveStaff"'), '▲▼ 버튼');
  assert.ok(!view.innerHTML.includes('data-id="ex-5" data-dir'), '퇴사자는 버튼 없음');
  assert.ok(/data-id="ex-1" data-dir="-1" disabled/.test(view.innerHTML), '맨 위는 ▲ 못 누름');
  assert.ok(/data-id="ex-6" data-dir="1" disabled/.test(view.innerHTML), '맨 아래는 ▼ 못 누름');
  assert.strictEqual(ids(), 'ex-1,ex-2,ex-3,ex-4,ex-6');
  // 민정B를 위로 3번 → 민정A 바로 아래가 아니라 위로 계속
  await ACT.moveStaff({ id:'ex-6', dir:'-1' });
  assert.strictEqual(ids(), 'ex-1,ex-2,ex-3,ex-6,ex-4', '한 칸 위로');
  assert.ok(ups.length >= 2 && ups.every(([p, d]) => p.startsWith('staff/') && typeof d.order === 'number'), '저장');
  const saved = Object.fromEntries(ups.map(([p, d]) => [p.slice(6), d.order]));
  assert.ok(saved['ex-6'] < saved['ex-4'], '저장된 순서도 민정B가 위');
  assert.ok(saved['ex-5'] > saved['ex-4'], '퇴사자는 맨 뒤');
  ups.length = 0;
  await ACT.moveStaff({ id:'ex-6', dir:'1' });
  assert.strictEqual(ids(), 'ex-1,ex-2,ex-3,ex-4,ex-6', '다시 아래로');
  assert.strictEqual(ups.length, 2, '바뀐 두 명만 저장');
  ups.length = 0;
  await ACT.moveStaff({ id:'ex-1', dir:'-1' });
  assert.strictEqual(ups.length, 0, '맨 위에서 위로 = 그대로');
  // 근무·급여에서 이름을 끌어 놓기 (v66): 보이는 직원끼리만 자리를 바꾸고, 안 보이는 퇴사자는 제자리
  const all0 = S.staff.map(s => s.id), at5 = all0.indexOf('ex-5'); assert.strictEqual(await saveStaffOrder(ids().split(',')), false, '같은 자리에 놓으면 저장 안 함'); assert.strictEqual(ups.length, 0);
  assert.strictEqual(await saveStaffOrder(['ex-6', 'ex-1', 'ex-2', 'ex-3', 'ex-4']), true); assert.strictEqual(ids(), 'ex-6,ex-1,ex-2,ex-3,ex-4', '끌어 놓은 순서'); assert.strictEqual(S.staff.findIndex(s => s.id === 'ex-5'), at5); assert.ok(ups.length === 5 && ups.every(([p, d]) => p.startsWith('staff/') && Object.keys(d).join() === 'order'), '순서만 저장');
  assert.strictEqual(await saveStaffOrder(['ex-6', 'ex-1', 'ex-2', '없음', 'ex-4']), false, '그사이 직원이 달라졌으면 저장하지 않음');
  ACT.tab({ v:'work' }); S.sheet = S.sheet || {}; const sv = sheetView(); assert.ok(/data-id="ex-6"[\\s\\S]*data-id="ex-1"/.test(sv) && /끌어서 순서를/.test(sv), '근무·급여 이름 줄도 같은 순서');
  // 새로고침 뒤에도 같은 정렬 (order 숫자로 정렬)
  const re = [...S.staff].sort(() => Math.random() - .5).sort((a, b) => (a.order || 0) - (b.order || 0));
  assert.strictEqual(re.filter(s => s.active !== false).map(s => s.id).join(','), ids(), 'order 숫자 = 화면 순서');
  console.log('order ok');
})().catch(e => { console.error(e); process.exit(1); });
`;
eval(src);

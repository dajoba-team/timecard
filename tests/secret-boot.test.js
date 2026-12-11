// v58 시작할 때 순서: 직원 문서와 비밀 칸(staff_secret)을 둘 다 받아야 '준비 완료'
//   (비밀 칸이 늦게 오면 태블릿에서 번호 없이 들어가지는 일이 없게) · 공용 계정은 비밀 칸을 구독하지 않음
const assert = require('assert');
const fs = require('fs');
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'', addEventListener(){}, classList:{ toggle(){} } };
global.document = { addEventListener(){}, querySelector: () => el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }), body:{ classList:{ toggle(){} } } };
global.location = { hash:'#kiosk', pathname:'/' }; global.localStorage = { getItem: () => null, setItem(){}, removeItem(){} }; global.scrollTo = () => {}; global.setInterval = () => 0;
global.navigator = {};
const realSetTimeout = setTimeout;
global.setTimeout = (f, ms) => (ms >= 1000 ? 0 : realSetTimeout(f, ms));   // 오래 기다리는 예약(옮기기·사진 정리)은 이 시험에서 안 돌림
const subs = new Map();
function mkDb(){
  const ref = p => ({ id:p.split('/').pop(), path:p, set: async () => {}, update: async () => {}, delete: async () => {}, get: async () => ({ exists:false, data: () => undefined }),
    onSnapshot: (next, err) => { subs.set(p, next); return () => {}; } });
  return { doc: ref, collection: c => ({ doc: id => ref(c + '/' + id), limit: () => ({ get: async () => ({ docs:[] }) }), onSnapshot: (next) => { subs.set(c, next); return () => {}; } }) };
}
const docSnap = data => ({ exists: data != null, data: () => data, metadata:{ fromCache:false } });
const colSnap = list => ({ docs: list.map(([id, d]) => ({ id, data: () => d })), metadata:{ fromCache:false } });
async function run(role){
  subs.clear();
  global.window = { addEventListener(){}, tcStore:{ use: async n => n === 'db' ? mkDb() : null, userRole: () => role, invoke: async () => ({}), pendingCount: () => 0 } };
  let src = fs.readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\nglobalThis.B_ = { S, boot: () => boot() };\n');
  (0, eval)(src);
  await B_.boot();
  return B_.S;
}
(async () => {
  // ----- 사장님 계정(가게 태블릿) -----
  let S = await run('');
  assert.ok(subs.has('staff_secret') && subs.has('config_secret/main'), '비밀 칸 구독');
  subs.get('config/main')(docSnap({ storeName:'가게' }));
  subs.get('staff')(colSnap([['a', { name:'민지', active:true }]]));
  assert.strictEqual(S.ready.staff, false, '직원 문서만 왔을 때는 아직 준비 안 됨');
  assert.strictEqual(S.ready.config, false, '관리 번호가 아직');
  subs.get('staff_secret')(colSnap([['a', { pin:'1111' }]]));
  subs.get('config_secret/main')(docSnap({ ownerPin:'5678' }));
  assert.strictEqual(S.ready.staff, true); assert.strictEqual(S.ready.config, true);
  assert.strictEqual(S.staff[0].pin, '1111', '합쳐서 보임');
  assert.strictEqual(S.config.ownerPin, '5678');
  // 비밀 칸을 읽다가 실패해도(권한 등) 화면이 멈추지 않음
  S = await run('');
  subs.get('staff')(colSnap([['a', { name:'민지', pin:'1111' }]]));
  subs.get('staff_secret')(colSnap([]));
  assert.strictEqual(S.ready.staff, true, '옮기기 전(비밀 칸 비어 있음)에도 준비됨');
  assert.strictEqual(S.staff[0].pin, '1111', '예전 문서의 번호 그대로');
  // ----- 직원 휴대폰 공용 계정 -----
  S = await run('phone');
  assert.ok(!subs.has('staff_secret') && !subs.has('config_secret/main'), '공용 계정은 비밀 칸을 구독하지 않음');
  subs.get('config/main')(docSnap({ storeName:'가게' }));
  subs.get('staff')(colSnap([['a', { name:'민지', pin:'moved', rrn:null, bank:null }]]));
  assert.strictEqual(S.ready.staff, true, '직원 문서만으로 준비됨');
  assert.strictEqual(S.mode, 'phone');
  assert.ok(!('pin' in S.staff[0]) && !('rrn' in S.staff[0]) && !('bank' in S.staff[0]), '휴대폰에는 민감한 칸이 아예 없음');
  console.log('시작 순서 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });

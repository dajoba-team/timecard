// v58 민감한 칸 따로 두기 (앱 쪽): staff_secret / config_secret
//   - 화면은 그대로 st.pin·st.rrn·st.bank·cfg().ownerPin (읽을 때 합침)
//   - staff/{id}·config/main 에 쓰면 민감한 칸은 비밀 칸으로 (secureDb)
//   - 예전 문서는 사장님 계정 기기가 옮김 (migrateSecrets), 공용 계정(직원 휴대폰)은 옮기지 않음
//   - 직원 휴대폰 개인 번호는 서버(tc_pin_check)가 확인, 서버 함수가 아직 없으면 예전처럼
//   - 자동 백업(backup.mjs)·되살리기(lib.mjs)도 같은 목록
const assert = require('assert');
const fs = require('fs');
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'' };
let last = '';
global.document = { addEventListener(){}, querySelector: s => s === '#view' ? { set innerHTML(v){ last = v; } } : s === '#toasts' ? { prepend(){} } : el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
let role = '', rpcImpl = null;
global.window = { tcStore:{ use: async () => null, invoke: async () => ({}), userRole: () => role, rpc: (n, a) => rpcImpl(n, a) } };
global.location = { hash:'' }; global.localStorage = { getItem: () => null, setItem(){}, removeItem(){} }; global.scrollTo = () => {}; global.setInterval = () => 0;
let src = fs.readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\n');
src += `
globalThis.T_ = { S, ACT, cfg, secureDb, mergeStaff, mergeConfig, migrateSecrets, padPress, staffById, SECRET_STAFF, SECRET_CFG, setToast: f => { toast = f; } };
`;
eval(src);
const { S, cfg, staffById } = T_;   // 함수 선언(secureDb·mergeStaff·migrateSecrets·padPress …)은 eval 밖에서도 보임
T_.setToast(() => {});

// 가짜 저장소: 쓴 순서를 기록
function fakeDb(store = {}){
  const log = [];
  const ref = p => ({ id: p.split('/').pop(), path: p,
    set: async d => { log.push(['set', p, d]); store[p] = JSON.parse(JSON.stringify(d)); },
    update: async d => { log.push(['update', p, d]); if (!store[p]) throw Object.assign(new Error('not_found'), { code:'not_found' }); store[p] = { ...store[p], ...JSON.parse(JSON.stringify(d)) }; },
    delete: async () => { log.push(['delete', p]); delete store[p]; },
    get: async () => ({ exists: p in store, data: () => store[p] }),
    onSnapshot: () => () => {} });
  return { log, store, doc: ref, collection: c => ({ doc: id => ref(c + '/' + id), onSnapshot: () => () => {} }) };
}
const sched = Array.from({ length:7 }, () => ({ on:true, start:'09:00', end:'18:00', brk:60 }));

(async () => {
  // ===== 1. 읽을 때 합치기 =====
  S.staffRaw = [
    { id:'a', name:'민지', order:20, sched, active:true },                                   // 옮긴 뒤
    { id:'b', name:'예전', order:10, sched, active:true, pin:'2222', rrn:'900101-1234567' },  // 아직 안 옮김
    { id:'c', name:'빈칸', order:30, sched, active:true, pin:'moved', rrn:null, bank:null },  // 옮긴 뒤 남은 빈칸 표시
  ];
  S.secrets = new Map([['a', { pin:'1111', rrn:'010101-4234567', bank:{ code:'004', acct:'12345678901234', holder:'' } }], ['c', { pin:'3333' }]]);
  mergeStaff();
  assert.deepStrictEqual(S.staff.map(s => s.id), ['b', 'a', 'c'], '순서는 order');
  assert.strictEqual(staffById('a').pin, '1111', '비밀 칸의 번호');
  assert.strictEqual(staffById('a').bank.acct, '12345678901234', '비밀 칸의 계좌');
  assert.strictEqual(staffById('b').rrn, '900101-1234567', '안 옮긴 문서도 그대로 읽음');
  assert.strictEqual(staffById('c').pin, '3333', '빈칸 표시(moved)보다 비밀 칸');
  assert.ok(!('rrn' in staffById('c')), '둘 다 없으면 칸 없음');
  S.configRaw = { storeName:'반포식스', graceMin:5 }; S.cfgSecret = { ownerPin:'5678', masterPin:'9999' }; mergeConfig();
  assert.strictEqual(cfg().ownerPin, '5678', '관리 번호는 비밀 칸에서');
  assert.strictEqual(cfg().masterPin, '9999');
  assert.strictEqual(cfg().storeName, '반포식스');

  // ===== 2. 쓸 때 나누기 =====
  let raw = fakeDb(), db = secureDb(raw);
  await db.doc('staff/a').set({ ...staffById('a'), id:undefined, name:'민지2', pin:'4444' });
  assert.deepStrictEqual(raw.log.map(l => l[0] + ' ' + l[1]), ['set staff_secret/a', 'set staff/a'], '비밀 칸 먼저');
  assert.strictEqual(raw.store['staff_secret/a'].pin, '4444');
  assert.strictEqual(raw.store['staff_secret/a'].rrn, '010101-4234567', '안 바꾼 주민번호 그대로');
  assert.deepStrictEqual([raw.store['staff/a'].pin, raw.store['staff/a'].rrn, raw.store['staff/a'].bank], ['moved', null, null], '직원 문서에는 빈칸 표시만');
  assert.strictEqual(raw.store['staff/a'].name, '민지2');
  // 컬렉션으로 써도 같음 (db.collection('staff').doc(id))
  raw = fakeDb(); db = secureDb(raw);
  await db.collection('staff').doc('n1').set({ name:'새직원', pin:'5555', rrn:'', bank:null, wage:10320 });
  assert.deepStrictEqual(raw.store['staff_secret/n1'], { pin:'5555', rrn:'', bank:null });
  assert.deepStrictEqual(raw.store['staff/n1'], { name:'새직원', wage:10320, pin:'moved', rrn:null, bank:null });
  // 민감한 칸이 안 바뀌면 비밀 칸은 안 씀 (시급만 고치기 등)
  raw = fakeDb({ 'staff/a':{ name:'민지2' } }); db = secureDb(raw);
  await db.doc('staff/a').update({ payHist:{ wage:{ '2026-12':11000 } } });
  assert.deepStrictEqual(raw.log.map(l => l[0] + ' ' + l[1]), ['update staff/a'], '비밀 칸 그대로');
  raw.store['staff/b'] = { name:'예전', pin:'2222' };
  await db.doc('staff/b').update({ pin:'2223' });
  assert.strictEqual(raw.store['staff_secret/b'].pin, '2223', 'update로 바꾼 번호도 비밀 칸으로');
  assert.strictEqual(raw.store['staff/b'].pin, 'moved', '문서에 남은 옛 번호는 빈칸 표시로');
  // 설정: 늘 {...S.config, ...} 로 쓰는데, 관리 번호가 그대로면 비밀 칸은 안 씀
  raw = fakeDb(); db = secureDb(raw);
  await db.doc('config/main').set({ ...S.config, slack:{ on:true } });
  assert.deepStrictEqual(raw.log.map(l => l[1]), ['config/main'], '관리 번호 그대로면 설정만');
  assert.ok(raw.store['config/main'].ownerPin === null && raw.store['config/main'].masterPin === null, '설정 문서에는 번호 없음 (null — 지우면 예전 판이 0000으로 봄)');
  await db.doc('config/main').set({ ...S.config, ownerPin:'1357', masterPin:'' });
  assert.deepStrictEqual(raw.store['config_secret/main'], { ownerPin:'1357', masterPin:'' }, '바꾼 관리 번호·마스터 번호 끄기');
  // 다른 컬렉션은 그대로 통과
  raw = fakeDb(); db = secureDb(raw);
  await db.doc('msgs/m1').set({ text:'pin 1234', pin:'x' });
  assert.deepStrictEqual(raw.store['msgs/m1'], { text:'pin 1234', pin:'x' }, '다른 문서는 손대지 않음');
  // 직원 지우기(예시 데이터)는 비밀 칸도
  raw = fakeDb({ 'staff/a':{ name:'a' }, 'staff_secret/a':{ pin:'4444' } }); db = secureDb(raw);
  await db.doc('staff/a').delete();
  assert.ok(!raw.store['staff/a'] && !raw.store['staff_secret/a'], '비밀 칸도 지움');

  // ===== 3. 직원 정보 저장 화면 (saveStaff) → 나뉘어 저장 =====
  raw = fakeDb(); S.rawDb = raw; S.db = secureDb(raw);
  S.staffRaw = [{ id:'a', name:'민지', order:20, sched, active:true, wage:10320, hireDate:'2026-10-01' }]; S.secrets = new Map([['a', { pin:'1111', rrn:'010101-4234567' }]]); mergeStaff();
  S.mode = 'owner'; S.unlocked = true; S.tab = 'staff'; S.ready.staff = true; S.ready.config = true; S.editing = 'staff:a';
  const vals = { '#f-name':'민지', '#f-pin':'1111', '#f-wage':'10320', '#f-ptype':'hour', '#f-monthly':'', '#f-rrn':'', '#f-bank':'088', '#f-acct':'110-123-456789', '#f-holder':'', '#f-birth':'', '#f-pos':'홀', '#f-hire':'2026-10-01', '#f-ded':'none' };
  document.querySelector = s => s === '#view' ? { set innerHTML(v){ last = v; } } : s === '#toasts' ? { prepend(){} } : (s in vals ? { value:vals[s], checked:false } : /^#sc-on-/.test(s) ? { checked:true } : /^#sc-(start|end)-/.test(s) ? { value:'' } : /^#sc-brk-/.test(s) ? { value:'60' } : el);
  await T_.ACT.saveStaff();
  assert.deepStrictEqual(raw.store['staff_secret/a'], { pin:'1111', rrn:'010101-4234567', bank:{ code:'088', acct:'110123456789', holder:'' } }, '계좌·주민번호·번호는 비밀 칸');
  assert.ok(raw.store['staff/a'].pin === 'moved' && raw.store['staff/a'].rrn === null && raw.store['staff/a'].bank === null, '직원 문서에는 없음');
  assert.strictEqual(raw.store['staff/a'].position, '홀');

  // ===== 4. 예전 문서 옮기기 (사장님 계정 기기) =====
  raw = fakeDb({
    'staff/a':{ name:'옮김', order:1 },
    'staff/b':{ name:'예전', order:2, pin:'2222', rrn:'900101-1234567', bank:{ code:'004', acct:'1234567890', holder:'' } },
    'staff/c':{ name:'예전2', order:3, pin:'3333', rrn:'' },
    'staff/d':{ name:'예전판이 다시 씀', order:4, pin:'4445', rrn:'' },
    'config/main':{ storeName:'반포식스', ownerPin:'5678', masterPin:'' },
  });
  raw.store['staff_secret/d'] = { pin:'4444', rrn:'800101-1234567' };
  S.rawDb = raw; S.db = secureDb(raw);
  const snap = () => { S.staffRaw = Object.entries(raw.store).filter(([k]) => /^staff\//.test(k)).map(([k, v]) => ({ id:k.slice(6), ...v }));
    S.secrets = new Map(Object.entries(raw.store).filter(([k]) => /^staff_secret\//.test(k)).map(([k, v]) => [k.slice(13), v]));
    S.configRaw = raw.store['config/main']; S.cfgSecret = raw.store['config_secret/main'] || {}; mergeStaff(); mergeConfig(); };
  snap();
  const before = S.staff.map(s => [s.id, s.pin, s.rrn || '', s.bank?.acct || '']);
  raw.store['staff/e'] = { name:'옮긴 뒤 예전판 아님', order:5, pin:'moved', rrn:null, bank:null }; raw.store['staff_secret/e'] = { pin:'5555' }; snap();
  role = 'phone';
  assert.strictEqual(await migrateSecrets(), 0, '직원 휴대폰 공용 계정은 옮기지 않음');
  assert.strictEqual(raw.log.length, 0);
  role = '';
  S.ready.staff = false;
  assert.strictEqual(await migrateSecrets(), 0, '비밀 칸을 다 불러오기 전에는 옮기지 않음');
  S.ready.staff = true;
  assert.strictEqual(await migrateSecrets(), 4, '직원 3명 + 설정 (빈칸 표시만 있는 직원은 할 일 없음)');
  const order = raw.log.map(l => l[0] + ' ' + l[1]);
  assert.ok(order.indexOf('set staff_secret/b') < order.indexOf('update staff/b'), '비밀 칸을 먼저 쓰고 문서를 비움');
  assert.deepStrictEqual(raw.store['staff_secret/b'], { pin:'2222', rrn:'900101-1234567', bank:{ code:'004', acct:'1234567890', holder:'' } });
  assert.deepStrictEqual(raw.store['staff/b'], { name:'예전', order:2, pin:'moved', rrn:null, bank:null }, '직원 문서의 칸은 빈칸 표시로 (휴대폰에는 moved·null만 보임)');
  assert.deepStrictEqual(raw.store['staff_secret/d'], { pin:'4445', rrn:'800101-1234567' }, '예전 판 기기가 바꾼 번호는 반영, 빈 주민번호로 지우지는 않음');
  assert.ok(!raw.log.some(l => /^staff(_secret)?\/[ae]$/.test(l[1])), '이미 옮긴 직원은 건드리지 않음');
  assert.deepStrictEqual(raw.store['config_secret/main'], { ownerPin:'5678', masterPin:'' });
  assert.strictEqual(raw.store['config/main'].ownerPin, null);
  snap();
  assert.strictEqual(staffById('e').pin, '5555');
  assert.deepStrictEqual(S.staff.map(s => [s.id, s.pin, s.rrn || '', s.bank?.acct || '']).filter(r => !'de'.includes(r[0])), before.filter(r => r[0] !== 'd'), '옮긴 뒤에도 화면에 보이는 값은 같음');
  assert.strictEqual(cfg().ownerPin, '5678');
  raw.log.length = 0;
  assert.strictEqual(await migrateSecrets(), 0, '두 번째는 할 일 없음');
  assert.strictEqual(raw.log.length, 0);

  // ===== 5. 사장님 화면 잠금: 관리 번호를 다 불러오기 전에는 0000으로 안 열림 =====
  S.mode = 'owner'; S.unlocked = false; S.ready.config = false; S.configRaw = {}; S.cfgSecret = {}; mergeConfig(); S.lockPin = '';
  for (const d of '0000') padPress('owner', d);
  assert.strictEqual(S.unlocked, false, '불러오기 전에는 안 열림');
  assert.ok(/불러오는 중/.test(S.lockErr));
  S.ready.config = true; S.cfgSecret = { ownerPin:'5678' }; mergeConfig();
  for (const d of '5678') padPress('owner', d);
  assert.strictEqual(S.unlocked, true, '비밀 칸의 관리 번호로 열림');

  // ===== 6. 직원 휴대폰 개인 번호: 공용 계정은 서버에서 확인 =====
  S.mode = 'phone'; role = 'phone';
  S.staffRaw = [{ id:'a', name:'민지', order:1, sched, active:true, pin:'moved', rrn:null, bank:null }]; S.secrets = new Map(); mergeStaff();
  assert.ok(!('pin' in staffById('a')) && !('rrn' in staffById('a')), '휴대폰에는 번호가 없음 (빈칸 표시도 안 보임)');
  const calls = [];
  const tryPin = async (pin, r) => {
    rpcImpl = async (n, a) => { calls.push([n, a]); if (r instanceof Error) throw r; return r; };
    Object.assign(S.phone, { staffId:null, pickId:'a', pin:'', err:'', busy:false });
    for (const d of pin) padPress('phone', d);
    await new Promise(res => setImmediate(res)); await new Promise(res => setImmediate(res));
  };
  await tryPin('1111', 'ok');
  assert.deepStrictEqual(calls[0], ['tc_pin_check', { p_staff:'a', p_pin:'1111' }], '서버에 확인');
  assert.strictEqual(S.phone.staffId, 'a', '맞으면 연결');
  await tryPin('0000', 'wrong');
  assert.strictEqual(S.phone.staffId, null); assert.ok(/맞지 않아요/.test(S.phone.err));
  await tryPin('1111', 'locked');
  assert.strictEqual(S.phone.staffId, null); assert.ok(/30분 동안 잠겼어요/.test(S.phone.err), '잠김 안내');
  await tryPin('1111', Object.assign(new Error('fetch failed'), { code:'unavailable' }));
  assert.ok(/인터넷/.test(S.phone.err), '연결 문제 안내');
  // 서버 SQL(003)을 아직 안 돌렸으면: 예전처럼 직접 확인
  S.rawDb = fakeDb({ 'staff_secret/a':{ pin:'1111' } });
  await tryPin('1111', Object.assign(new Error('Could not find the function'), { code:'no_function' }));
  assert.strictEqual(S.phone.staffId, 'a', '서버 함수 없으면 비밀 칸에서 직접 확인');
  await tryPin('2222', Object.assign(new Error('x'), { code:'no_function' }));
  assert.strictEqual(S.phone.staffId, null, '틀리면 안 됨');
  // 확인하는 동안 누른 숫자는 무시
  rpcImpl = () => new Promise(() => {});
  Object.assign(S.phone, { staffId:null, pickId:'a', pin:'', err:'', busy:false });
  for (const d of '11119') padPress('phone', d);
  assert.strictEqual(S.phone.busy, true); assert.strictEqual(S.phone.pin, '1111', '확인 중에는 더 안 받음');
  // 사장님 계정으로 휴대폰 화면을 보는 경우는 기기에서 바로 (비밀 칸을 읽을 수 있음)
  role = ''; S.secrets = new Map([['a', { pin:'1111' }]]); mergeStaff(); calls.length = 0;
  Object.assign(S.phone, { staffId:null, pickId:'a', pin:'', err:'', busy:false });
  for (const d of '1111') padPress('phone', d);
  assert.strictEqual(S.phone.staffId, 'a'); assert.strictEqual(calls.length, 0);

  // ===== 7. 자동 백업·되살리기 =====
  const Bk = await import('../supabase/functions/tc-notyet-check/backup.mjs');
  const Lib = await import('../scripts/lib.mjs');
  assert.deepStrictEqual(Bk.SECRET_STAFF, T_.SECRET_STAFF, 'backup.mjs 목록 = 앱');
  assert.deepStrictEqual(Bk.SECRET_CFG, T_.SECRET_CFG);
  assert.deepStrictEqual(Lib.SECRET_STAFF, T_.SECRET_STAFF, 'lib.mjs 목록 = 앱');
  assert.deepStrictEqual(Lib.SECRET_CFG, T_.SECRET_CFG);
  const bk = Bk.buildBackup([
    { collection:'config', id:'main', data:{ storeName:'반포식스', ownerPin:null } },
    { collection:'config_secret', id:'main', data:{ ownerPin:'5678', masterPin:'9999' } },
    { collection:'staff', id:'a', data:{ name:'민지', order:1, pin:'moved', rrn:null, bank:null } },
    { collection:'staff', id:'z', data:{ name:'번호 없음', order:3, pin:'moved', rrn:null, bank:null } },
    { collection:'staff', id:'b', data:{ name:'예전', order:2, pin:'2222' } },
    { collection:'staff_secret', id:'a', data:{ pin:'1111', rrn:'010101-4234567', bank:{ code:'004', acct:'1', holder:'' } } },
  ], Date.now(), '');
  assert.deepStrictEqual(bk.staff.map(s => [s.id, s.pin, s.rrn]), [['a', '1111', '010101-4234567'], ['b', '2222', undefined], ['z', undefined, undefined]], '자동 백업 파일에 직원 번호·주민번호 포함 (빈칸 표시는 빠짐)');
  assert.strictEqual(bk.staff[0].bank.code, '004');
  assert.strictEqual(bk.config.ownerPin, '5678'); assert.strictEqual(bk.config.masterPin, '9999');
  assert.ok(!('staff_secret' in bk) && !JSON.stringify(bk.extra).includes('010101'), '비밀 칸이 따로 빠져나가지 않음');
  const back = Lib.backupToDocs({ ...bk, counts:{} });
  assert.deepStrictEqual(back.problems, []);
  const row = (c, id) => back.rows.find(r => r.collection === c && r.id === id)?.data;
  assert.deepStrictEqual(row('staff_secret', 'a'), { pin:'1111', rrn:'010101-4234567', bank:{ code:'004', acct:'1', holder:'' } }, '되살릴 때 다시 비밀 칸으로');
  assert.deepStrictEqual(row('staff', 'a'), { name:'민지', order:1, pin:'moved', rrn:null, bank:null });
  assert.deepStrictEqual(row('staff', 'z'), { name:'번호 없음', order:3 });
  assert.ok(!back.rows.some(r => r.collection === 'staff_secret' && r.id === 'z'));
  assert.deepStrictEqual(row('config_secret', 'main'), { ownerPin:'5678', masterPin:'9999' });
  assert.deepStrictEqual(row('config', 'main'), { storeName:'반포식스', ownerPin:null, masterPin:null });
  assert.strictEqual(Bk.PIN_MOVED, 'moved'); assert.strictEqual(Lib.PIN_MOVED, 'moved');

  // ===== 8. 새로고침 안 한 예전 판(v57) 태블릿: 옮긴 뒤 문서만 보면 막혀야 함 (번호 없이 통과 X, 0000으로 열림 X) =====
  const v57 = { st: { name:'민지', pin:'moved', rrn:null, bank:null }, config: { storeName:'반포식스', ownerPin:null, masterPin:null } };
  const v57after = v57.st && v57.st.pin ? 'pin' : 'action';                       // v57 ACT.pick
  assert.strictEqual(v57after, 'pin', '예전 판도 번호를 물어봄');
  assert.ok(['0000', '1111', 'moved'.slice(0, 4)].every(p => p !== String(v57.st.pin)), '어떤 4자리도 맞지 않음');
  const v57cfg = { ownerPin:'0000', masterPin:'', ...v57.config };                 // v57 cfg(): DEFAULT_CONFIG 위에 설정
  assert.notStrictEqual(String(v57cfg.ownerPin), '0000', '예전 판 사장님 화면이 0000으로 안 열림');
  assert.strictEqual(String(v57cfg.masterPin || ''), '', '예전 판 마스터 번호 꺼짐');

  console.log('민감한 칸 따로 두기 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });

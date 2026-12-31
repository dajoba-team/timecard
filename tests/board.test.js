// 첫 화면 세 칸 (v51): 근무 규정 · 공지 · 지시 사항 — 칸 켜고 끄기, 항목 켜고 끄기, 규정 더하기·고치기·지우기,
// 사장님 규정·공지·지시 탭, 태블릿은 세 칸 · 휴대폰은 규정+공지
const fs = require('fs');
const assert = require('assert');
const RealDate = Date;
let NOW = 0;
const kt = (hm, ds) => new RealDate(`${ds}T${hm}:00+09:00`).getTime();
NOW = kt('10:05', '2026-12-01');
global.Date = class extends RealDate { constructor(...a){ if (a.length) super(...a); else super(NOW); } static now(){ return NOW; } };
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'' };
const view = { innerHTML:'' }, toasts = [];
const ls = new Map();
const handlers = [];
global.document = { addEventListener(t, fn){ handlers.push([t, fn]); }, querySelector: s => s === '#view' ? view : s === '#toasts' ? { prepend: e => toasts.push(e.innerHTML) } : el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
global.window = {}; global.location = { hash:'', protocol:'https:' }; global.scrollTo = () => {}; global.setInterval = () => 0; global.setTimeout = () => 0;
global.localStorage = { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) };
let src = fs.readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\n');
src += `
const docs = {}, invokes = [];
function apply(p){
  const i = p.lastIndexOf('/'), c = p.slice(0, i), id = p.slice(i + 1), m = /^months\\/(\\d{4}-\\d{2})\\/punches$/.exec(c);
  if (m){ const map = S.months[m[1]]; if (docs[p]) map.set(id, { id, ...docs[p] }); else map.delete(id); }
  if (c === 'msgs') S.msgs = Object.entries(docs).filter(([k]) => k.startsWith('msgs/')).map(([k, d]) => ({ id:k.slice(5), ...d }));
  if (c === 'push_subs') S.pushSubs = Object.entries(docs).filter(([k]) => k.startsWith('push_subs/')).map(([k, d]) => ({ id:k.slice(10), ...d }));
  if (p === 'config/main') S.config = docs[p];
}
const mk = p => ({ set: async d => { docs[p] = JSON.parse(JSON.stringify(d)); apply(p); }, update: async d => { docs[p] = { ...docs[p], ...JSON.parse(JSON.stringify(d)) }; apply(p); }, delete: async () => { delete docs[p]; apply(p); } });
S.db = { doc: p => mk(p), collection: c => ({ doc: id => mk(c + '/' + id), onSnapshot: () => () => {} }) };
window.tcStore = { invoke: async (fn, b) => { invokes.push([fn, b]); if (fn === 'tc-translate') return { translations: b.texts.map(x => '[' + b.to + '] ' + x) }; return {}; } };
const wk = Array(7).fill({ on:true, start:'09:30', end:'18:00', brk:60 });
S.config = { graceMin:5, otUnit:10, earlyClamp:true, photo:{ on:false }, geo:{ on:false }, ot:{ on:false, since:'' }, phoneReq:{ on:false, deadline:'' }, push:{ on:false } };
S.staff = [{ id:'a', name:'프엉', position:'주방', pin:'1111' }, { id:'b', name:'하이', position:'주방', pin:'2222' }].map(s => ({ ...s, sched:wk, active:true, hireDate:'2026-01-01', wage:10320 }));
const [A, B] = S.staff;
for (const ym of ['2026-11', '2026-12']){ S.months[ym] = new Map(); S.monthLoaded[ym] = true; }
S.ready.staff = true; S.ready.tasks = true; S.ready.treads = true; S.ready.strikes = true; S.tasks = []; S.lang = 'ko';
const tick = async () => { for (let i = 0; i < 8; i++) await null; };
const msgs = () => Object.entries(docs).filter(([k]) => k.startsWith('msgs/')).map(([k, d]) => ({ id:k.slice(5), ...d })).sort((x, y) => x.at - y.at);
(async () => {
  // 종류 고르는 칸이 없는 양식(규정·공지·지시 탭)에서 글을 써도 공지는 공지, 지시는 지시 (v65)
  Object.assign(el, { querySelector: () => null, querySelectorAll: () => [] });
  for (const k of ['notice', 'task']){ S.tform = { ...freshTForm(), kind:k, fixed:k }; readTForm(); assert.strictEqual(S.tform.kind, k, '양식을 읽어도 종류가 그대로: ' + k); }
  S.tform = null; delete el.querySelector; delete el.querySelectorAll;
  readTForm = () => {};   // 화면 입력 대신 직접 채움
  const syncT = () => { S.tasks = Object.entries(docs).filter(([k]) => k.startsWith('tasks/')).map(([k, d]) => ({ id:k.slice(6), ...d })); };
  S.db.collection = c => ({ doc: id => { const m = mk(c + '/' + id); return { set: async d => { await m.set(d); syncT(); }, update: async d => { await m.update(d); syncT(); }, delete: async () => { await m.delete(); syncT(); } }; }, onSnapshot: () => () => {} });
  const kiosk = () => { S.mode = 'kiosk'; resetKiosk(); render(true); return view.innerHTML; };
  const owner = () => { S.mode = 'owner'; S.unlocked = true; S.tab = 'board'; render(true); return view.innerHTML; };
  // ----- 1. 사장님 탭 · 공지/지시 만들기 -----
  assert.ok(TABS.findIndex(t => t[0] === 'msg') === 1 && TABS.findIndex(t => t[0] === 'board') === 2, '현황 → 메시지 → 규정·공지·지시 탭');
  let h = owner();
  assert.ok(h.includes('근무 규정') && h.includes('data-act="bdRuleNew"') && h.includes('data-act="trNew" data-v="notice"') && h.includes('data-act="trNew" data-v="task"'), '세 칸 + 추가 단추');
  assert.strictEqual((h.match(/data-act="bdRuleBuilt"/g) || []).length, 4, '기본 규정 4줄 (자동)');
  S.tab = 'tasks'; ACT.trNew({ v:'notice' });
  assert.ok(S.tab === 'board' && S.tform.kind === 'notice' && S.tform.pinned && S.tform.fixed === 'notice', '공지 추가 = 고정 공지 양식, 이 탭에서 열림');
  assert.ok(view.innerHTML.includes('class="npop-card bformcard tr"') && view.innerHTML.includes('새 공지') && !view.innerHTML.includes('name="tkind"'), '종류 고르는 칸 없이 바로');
  Object.assign(S.tform, { title:'신메뉴 출시', body:'바지락 쌀국수 교육', target:{ mode:'all', ids:[] } });
  await ACT.trSave();
  ACT.trNew({ v:'task' }); assert.ok(S.tform.kind === 'task' && S.tform.fixed === 'task', '지시 추가 = 사진 보고 지시 양식');
  Object.assign(S.tform, { title:'그린홍합 손질', body:'촉수 제거 후 사진', target:{ mode:'pos', pos:'주방', ids:[] }, repeat:'daily', due:'15:00', minPhotos:2 });
  await ACT.trSave();
  const notice = S.tasks.find(t => t.title === '신메뉴 출시'), task = S.tasks.find(t => t.title === '그린홍합 손질');
  assert.ok(notice && notice.pinned && task && task.kind === 'task', '저장');
  h = owner();
  assert.ok(h.includes('📌 고정') && h.includes('주방 전체 · 매일 · 15:00까지 · 사진 2장 이상'), '목록: 고정 표시 · 지시 정보');
  console.log('사장님 탭 통과');

  // ----- 2. 태블릿: 세 칸 순서 · 휴대폰: 규정+공지 -----
  h = kiosk();
  const iR = h.indexOf('class="rulecard"'), iN = h.indexOf('class="knotice"'), iT = h.indexOf('class="ktask"');
  assert.ok(iR > 0 && iN > iR && iT > iN && iT < h.indexOf('kPick'), '태블릿: 근무 규정 → 공지 → 지시 사항 (이름 카드보다 먼저)');
  assert.ok(h.includes('✅ <b>지시 사항</b>') && h.includes('그린홍합 손질') && h.includes('주방 전체') && h.includes('15:00까지') && h.includes('사진 2장'), '지시 사항: 누가 · 언제까지 · 사진 몇 장');
  S.lang = 'vi'; h = kiosk(); assert.ok(h.includes('<b>Việc cần làm</b>') && h.includes('trước 15:00'), '베트남어 화면'); S.lang = 'ko';
  S.mode = 'phone'; S.phone.staffId = A.id; S.phone.open = null; resetKiosk(); render(true);
  assert.ok(view.innerHTML.includes('class="rulecard"') && view.innerHTML.includes('class="knotice"') && !view.innerHTML.includes('class="ktask"'), '휴대폰 첫 화면: 규정 + 공지 (지시는 오늘 할 일 탭)');
  console.log('태블릿·휴대폰 통과');

  // ----- 3. 칸 켜고 끄기 -----
  await ACT.bdTasks(); assert.strictEqual(cfg().board.tasks, false);
  h = kiosk(); assert.ok(!h.includes('class="ktask"') && h.includes('class="knotice"'), '지시 사항 칸 끄기');
  assert.strictEqual(todayTasksFor(A).length, 1, '칸을 꺼도 휴대폰 사진 보고는 그대로');
  assert.ok(owner().includes('이 칸은 꺼져 있어서'), '사장님 탭에 꺼짐 안내');
  await ACT.bdNotices(); h = kiosk(); assert.ok(!h.includes('class="knotice"') && h.includes('class="rulecard"'), '공지 칸 끄기');
  await ACT.bdRules(); h = kiosk(); assert.ok(!h.includes('class="pinboard"'), '세 칸 다 끄면 아무것도 없음');
  await ACT.bdRules(); await ACT.bdNotices(); await ACT.bdTasks();
  assert.ok(cfg().rules.on && cfg().board.notices && cfg().board.tasks, '다시 켜기');
  console.log('칸 켜고 끄기 통과');

  // ----- 4. 항목 켜고 끄기 -----
  await ACT.bdRuleBuilt({ id:'reset' }); h = kiosk();
  assert.ok(!h.includes('한 달 동안 지각이 없으면') && h.includes('1분이라도 넘으면 지각'), '기본 규정 한 줄만 끄기');
  await ACT.bdRuleBuilt({ id:'reset' }); assert.ok(kiosk().includes('한 달 동안 지각이 없으면'), '다시 켜기');
  await ACT.trToggle({ id:notice.id }); h = kiosk(); assert.ok(!h.includes('신메뉴 출시'), '공지 하나 끄기');
  assert.ok(owner().includes('class="brow off"'), '사장님 목록에 꺼짐 표시');
  await ACT.trToggle({ id:notice.id }); assert.ok(kiosk().includes('신메뉴 출시'), '다시 켜기');
  console.log('항목 켜고 끄기 통과');

  // ----- 5. 규정 더하기 · 고치기 · 지우기 (개수 제한 없음, 베트남어 자동 번역) -----
  owner(); ACT.bdRuleNew(); assert.ok(view.innerHTML.includes('id="ruleForm"') && S.editing === 'rule', '규정 양식');
  S.ruleForm.ko = ''; await ACT.bdRuleSave(); assert.ok(toasts.some(x => x.includes('규정 문구를 넣어 주세요')) && !(cfg().rules.items || []).length, '빈 문구는 저장 안 함');
  for (let i = 1; i <= 6; i++){ ACT.bdRuleNew(); Object.assign(S.ruleForm, { ko:'약속 ' + i, sub: i === 1 ? '설명 1' : '' }); await ACT.bdRuleSave(); }
  let items = cfg().rules.items;
  assert.ok(items.length === 6 && items[0].vi === '[vi] 약속 1' && items[0].subVi === '[vi] 설명 1' && items[0].on, '6개 저장 + 베트남어 번역');
  h = kiosk(); assert.ok(h.includes('약속 6') && h.includes('설명 1') && (h.match(/class="ri"/g) || []).length === 10, '태블릿에 기본 4줄 + 더한 6줄');
  S.lang = 'vi'; assert.ok(kiosk().includes('[vi] 약속 1'), '베트남어 화면은 번역'); S.lang = 'ko';
  owner(); ACT.bdRuleEdit({ id:items[1].id }); assert.strictEqual(S.ruleForm.ko, '약속 2');
  S.ruleForm.ko = '약속 둘'; await ACT.bdRuleSave();
  items = cfg().rules.items; assert.ok(items.length === 6 && items[1].ko === '약속 둘' && items[1].vi === '[vi] 약속 둘', '고치기 (새로 안 만듦)');
  await ACT.bdRuleItem({ id:items[2].id }); assert.ok(!kiosk().includes('약속 3') && cfg().rules.items[2].on === false, '더한 규정 하나 끄기');
  owner(); ACT.bdRuleDelAsk({ id:items[3].id }); assert.ok(view.innerHTML.includes('data-act="bdRuleDel"'), '지우기는 한 번 더 확인');
  await ACT.bdRuleDel({ id:items[3].id }); assert.ok(cfg().rules.items.length === 5 && !kiosk().includes('약속 4'), '지우기');
  // 번역이 안 되면 한국어만
  const inv = window.tcStore.invoke; window.tcStore.invoke = async () => { throw new Error('off'); };
  const w = console.warn; console.warn = () => {};
  owner(); ACT.bdRuleNew(); S.ruleForm.ko = '번역 없음'; await ACT.bdRuleSave(); console.warn = w; window.tcStore.invoke = inv;
  assert.ok(cfg().rules.items.at(-1).ko === '번역 없음' && !cfg().rules.items.at(-1).vi, '번역 실패해도 저장');
  S.lang = 'vi'; assert.ok(kiosk().includes('번역 없음'), '번역 없으면 한국어 그대로'); S.lang = 'ko';
  console.log('규정 더하기 통과');

  // ----- 6. 다른 설정을 저장해도 더한 규정·칸 설정이 남음 -----
  await S.db.doc('config/main').set({ ...S.config, graceMin:7 });
  assert.ok(cfg().rules.items.length === 6 && cfg().board.tasks === true, '설정 합치기');
  console.log('설정 통과');

  // ----- 7. 직원 휴대폰 알림 (v65) -----
  const kicks = () => invokes.filter(([fn, b]) => fn === 'tc-notyet-check' && b.kick).length; global.setTimeout = f => { f(); return 0; };
  assert.ok(S.tasks.every(t => t.pushAt) && cfg().rules.items.every(x => x.pushAt), '새 공지·지시·규정은 저장할 때 알림 표시');
  h = owner(); assert.ok(h.includes('휴대폰 알림을 켠 직원 0/2명') && h.includes('켜는 방법'), '누가 안 켰는지 보여 줌');
  await S.db.doc('push_subs/a_1').set({ staffId:A.id }); h = owner(); assert.ok(h.includes('1/2명') && h.includes('아직 안 켠 직원: <b>' + B.name));
  ACT.trNew({ v:'notice' }); assert.ok(view.innerHTML.includes('id="trPush" checked'), '알림 보내기는 처음부터 켜짐');
  Object.assign(S.tform, { title:'알림 공지', body:'', target:{ mode:'all', ids:[] } }); let k0 = kicks(); await ACT.trSave();
  assert.ok(kicks() === k0 + 1 && toasts.at(-1).includes('1명에게 휴대폰 알림') && toasts.at(-1).includes('안 켠 직원: ' + B.name), '저장하면 바로 서버를 부르고, 누구에게 가는지 알려 줌');
  ACT.trNew({ v:'notice' }); Object.assign(S.tform, { title:'조용한 공지', push:false }); k0 = kicks(); await ACT.trSave(); assert.ok(kicks() === k0 && !S.tasks.find(t => t.title === '조용한 공지').pushAt, '끄고 올리면 알림 없음');
  const nt = S.tasks.find(t => t.title === '알림 공지'), at0 = nt.pushAt; NOW += 60000;
  ACT.trEdit({ id:nt.id }); S.tform.title = '알림 공지 2'; S.tform.renotify = false; await ACT.trSave(); assert.strictEqual(taskById(nt.id).pushAt, at0, '다시 알리지 않고 고치면 그대로');
  ACT.trEdit({ id:nt.id }); S.tform.title = '알림 공지 3'; await ACT.trSave(); assert.ok(taskById(nt.id).pushAt === NOW && taskById(nt.id).repostAt === NOW, '다시 알리기');
  ACT.bdRuleEdit({ id:cfg().rules.items[0].id }); Object.assign(S.ruleForm, { ko:'약속 하나', push:false }); let pa = cfg().rules.items[0].pushAt; await ACT.bdRuleSave(); assert.strictEqual(cfg().rules.items[0].pushAt, pa, '규정도 알림 없이 고칠 수 있음');
  ACT.bdRuleEdit({ id:cfg().rules.items[0].id }); await ACT.bdRuleSave(); assert.ok(cfg().rules.items[0].pushAt === NOW && cfg().rules.items[0].pushEdit === true);
  const rn = ruleNews({ ...S.config, lateRule:{ since:'2026-12-01', limit:2 } }); assert.ok(rn.ko.includes('무단 지각 2회') && rn.vi.includes('2 lần') && !/</.test(rn.ko + rn.vi) && cfg().lateRule.limit === 3, '지각 규칙 숫자가 바뀌면 그 줄을 알림으로');
  assert.strictEqual(ruleNews({ ...S.config, storeName:'다른 이름' }), null, '다른 설정만 바꾸면 알림 없음'); assert.strictEqual(ruleNews({ ...S.config, lateRule:{ since:'2026-12-01', limit:2 }, rules:{ ...cfg().rules, on:false } }), null);
  // 직원이 알림을 누르면 그 글이 바로 열리고 읽음으로 남음
  S.mode = 'phone'; S.phone.staffId = A.id; resetKiosk(); S.phone.open = null; openNews('news=' + nt.id); assert.ok(S.phone.open === nt.id && view.innerHTML.includes('알림 공지 3'));
  S.phone.open = null; S.ready.tasks = false; openNews('news=' + task.id); assert.strictEqual(S.phone.open, null); S.ready.tasks = true; goNews(); assert.strictEqual(S.phone.open, task.id, '아직 못 불러왔으면 불러온 뒤에');
  S.phone.shots = [{ url:'x' }]; openNews('news=' + nt.id); assert.strictEqual(S.phone.open, task.id, '사진 찍는 중에는 화면을 안 바꿈'); S.phone.shots = []; openNews('news=rules'); assert.ok(S.phone.open === null && view.innerHTML.includes('class="rulecard"'));
  S.mode = 'owner'; openNews('news=' + nt.id); assert.strictEqual(S.phone.open, null, '사장님 화면에서는 무시');
  console.log('휴대폰 알림 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
`;
eval(src);

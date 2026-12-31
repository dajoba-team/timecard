// 이름을 누르면 안 읽은 지시·공지 팝업 (v44): 한 건씩 [읽고 확인했어요], 번호가 맞아야 읽음 저장,
// [나중에]·마스터 번호는 읽음 안 남김, 번호 없는 직원·휴대폰 출근도 팝업, 안 읽은 게 없으면 바로 번호판
const assert = require('assert');
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'' };
const view = { innerHTML:'' };
let toasts = [];
const ls = new Map();
global.document = { addEventListener(){}, querySelector: s => s === '#view' ? view : s === '#toasts' ? { prepend(){} } : el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
global.window = {}; global.location = { hash:'', host:'timecard.dajoba.kr' }; global.scrollTo = () => {}; global.setInterval = () => 0;
global.localStorage = { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) };
const W = JSON.parse(require('fs').readFileSync('writes.json', 'utf8'));
let src = require('fs').readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\n');
src += `
const cols = {};
const col = c => cols[c] = cols[c] || new Map();
const subs = {};
const emitCol = c => (subs[c] || []).forEach(f => f({ docs:[...col(c).entries()].map(([id, d]) => ({ id, data: () => JSON.parse(JSON.stringify(d)) })), metadata:{} }));
const ref = (c, id) => ({
  set: async d => { col(c).set(id, JSON.parse(JSON.stringify(d))); emitCol(c); },
  update: async d => { col(c).set(id, { ...col(c).get(id), ...JSON.parse(JSON.stringify(d)) }); emitCol(c); },
  delete: async () => { col(c).delete(id); emitCol(c); },
  onSnapshot: () => () => {},
});
S.db = { doc: p => { const i = p.lastIndexOf('/'); return ref(p.slice(0, i), p.slice(i + 1)); },
  collection: c => ({ doc: id => ref(c, id), onSnapshot: next => { (subs[c] = subs[c] || []).push(next); emitCol(c); return () => {}; } }) };
window.tcStore = { use: async () => null };
toast = (a, b) => toasts.push(a + (b ? ' / ' + b : ''));
S.config = { ...W[0].data, masterPin:'9876', photo:{ on:false }, geo:{ on:false }, phoneReq:{ on:false, deadline:'' } };
S.staff = W.filter(w => w.collection === 'staff').map(w => ({ id:w.doc_id, ...w.data }));
const [A, B, C] = S.staff;
A.phonePunch = true;
S.staff.push({ id:'np', name:'번호없음', pin:'', position:'홀', sched:A.sched, active:true, hireDate:'2026-01-01', wage:10320 });
const NP = S.staff.at(-1);
S.ready.staff = true; S.lang = 'ko';
const today = todayStr(), ym = ymOf(today);
needMonth(ym); bootTasks(S.db);
const tick = async () => { for (let i = 0; i < 6; i++) await null; };
const addNotice = async (id, title) => { await S.db.collection('tasks').doc(id).set({ kind:'notice', title, body:title + ' 본문', target:{ mode:'all', ids:[] }, active:true, createdAt:Date.now() }); };
(async () => {
  await addNotice('n1', '재료 반출 금지 안내'); await addNotice('n2', '대청소 안내');
  assert.strictEqual(unreadFor(B).length, 2, 'B는 2건 안 읽음');

  // ----- 1. 이름 누르면 팝업 → 한 건씩 확인 → 번호판 → 번호 맞으면 읽음 저장 -----
  S.mode = 'kiosk'; resetKiosk();
  ACT.kPick({ id:B.id }); render(true);
  assert.strictEqual(S.kiosk.step, 'prenotice', '번호판보다 팝업 먼저');
  assert.ok(view.innerHTML.includes('class="npop"') && view.innerHTML.includes('새 소식을 먼저 확인해 주세요') && view.innerHTML.includes('1/2') && view.innerHTML.includes('data-act="preOk"'), '팝업: 제목·1/2·확인 단추');
  const first = preNoticeList(B)[0];
  assert.ok(view.innerHTML.includes(first.title) && view.innerHTML.includes(first.title + ' 본문'), '공지 내용이 팝업에');
  ACT.preOk({ id:first.id }); render(true);
  assert.ok(S.kiosk.step === 'prenotice' && view.innerHTML.includes('2/2') && !view.innerHTML.includes(first.title + ' 본문'), '다음 공지 2/2');
  // [나중에] 누르면 읽음 안 남음
  ACT.kCancel(); await tick();
  assert.strictEqual(unreadFor(B).length, 2, '나중에 = 읽음 안 남김 (다음에 다시 뜸)');
  ACT.kPick({ id:B.id });
  while (S.kiosk.step === 'prenotice') ACT.preOk({ id:preNoticeList(B)[0].id });
  assert.strictEqual(S.kiosk.step, 'pin', '다 읽으면 번호판'); await tick();
  assert.strictEqual(unreadFor(B).length, 2, '번호 넣기 전에는 아직 저장 안 함 (다른 사람이 대신 누르는 것 막기)');
  for (const d of '0000') padPress('staff', d);
  assert.ok(S.kiosk.step === 'pin' && S.kiosk.err, '틀린 번호'); await tick(); assert.strictEqual(unreadFor(B).length, 2);
  for (const d of String(B.pin)) padPress('staff', d); await tick();
  assert.ok(S.kiosk.step === 'action' || S.kiosk.step === 'phonereq', '번호 맞으면 출퇴근 단추');
  assert.strictEqual(unreadFor(B).length, 0, '번호 맞으면 2건 모두 읽음');
  assert.strictEqual(S.treads.get('n1_' + B.id).where, 'tablet', '어디서 읽었는지');
  S.kiosk.step = 'action'; await ACT.kIn();
  assert.notStrictEqual(kNextStep(B), 'notices', '출근 뒤 공지 단계에 다시 안 나옴');
  console.log('태블릿 팝업 통과');

  // ----- 2. 안 읽은 게 없으면 바로 번호판 -----
  resetKiosk(); ACT.kPick({ id:B.id }); assert.strictEqual(S.kiosk.step, 'pin', '안 읽은 공지 없으면 바로 번호판');
  resetKiosk();

  // ----- 3. 마스터 번호로 들어가면 읽음 안 남김 → 출근 뒤 공지 단계 -----
  ACT.kPick({ id:C.id }); while (S.kiosk.step === 'prenotice') ACT.preOk({ id:preNoticeList(C)[0].id });
  for (const d of '9876') padPress('staff', d); await tick();
  assert.ok(S.kiosk.master && S.kiosk.step === 'action', '마스터 번호 통과');
  assert.strictEqual(unreadFor(C).length, 2, '사장님이 대신 들어가면 직원 읽음으로 안 남김');
  await ACT.kIn(); assert.strictEqual(kNextStep(C), 'notices', '출근 뒤 공지 단계로 다시 보여 줌');
  resetKiosk();

  // ----- 4. 번호 없는 직원: 팝업 다 읽으면 바로 저장·출퇴근 단추 -----
  ACT.kPick({ id:NP.id }); assert.strictEqual(S.kiosk.step, 'prenotice');
  while (S.kiosk.step === 'prenotice') ACT.preOk({ id:preNoticeList(NP)[0].id });
  await tick();
  assert.ok(S.kiosk.step === 'action' && unreadFor(NP).length === 0, '번호 없는 직원은 바로 읽음 저장');
  resetKiosk();

  // ----- 5. 그사이 공지가 내려가면 팝업 없이 다음 단계 -----
  await addNotice('n3', '새 공지 하나');
  ACT.kPick({ id:B.id }); assert.strictEqual(S.kiosk.step, 'prenotice');
  await S.db.collection('tasks').doc('n3').delete(); render(true);
  assert.strictEqual(S.kiosk.step, 'pin', '공지가 지워졌으면 번호판으로');
  resetKiosk();

  // ----- 6. 직원 휴대폰: [출근] 누르면 팝업 → 다 읽으면 바로 출근 도장 -----
  await addNotice('n4', '휴대폰 공지');
  S.mode = 'phone'; S.phone.staffId = A.id; resetKiosk();
  if (phoneCanPunch(A)){
    await ACT.phIn(); render(true);
    assert.ok(S.kiosk.step === 'prenotice' && S.kiosk.afterNotice === 'phonein' && view.innerHTML.includes('class="npop"'), '휴대폰 출근 전 팝업');
    assert.ok(!getPunch(A.id, today)?.in, '아직 출근 기록 안 함');
    while (S.kiosk.step === 'prenotice'){ const p = ACT.preOk({ id:preNoticeList(A)[0].id }); if (p) await p; }
    await tick();
    assert.ok(getPunch(A.id, today)?.in, '다 읽으면 바로 출근 기록');
    assert.strictEqual(unreadFor(A).length, 0, '휴대폰에서 읽음 저장'); assert.strictEqual(S.treads.get('n4_' + A.id).where, 'phone');
    console.log('휴대폰 팝업 통과');
  } else console.log('휴대폰 출근 꺼짐 — 건너뜀');
  // ----- 7. 일하는 사이 올라온 고정 공지·근무 규정 → 퇴근 도장 전에 팝업 (v67) -----
  const readAll = async st => { let n = 0; while (S.kiosk.step === 'prenotice' && n++ < 20){ const p = ACT.preOk({ id:preNoticeList(st)[0].id }); if (p) await p; } await tick(); return n; };
  const pinIn = async st => { ACT.kPick({ id:st.id }); await readAll(st); for (const d of String(st.pin)) padPress('staff', d); await tick(); S.kiosk.step = 'action'; };
  S.mode = 'kiosk'; resetKiosk(); await pinIn(B);
  assert.ok(openPunch(B) && newsFor(B).length === 0, 'B는 근무 중 · 새 소식 없음');
  await S.db.collection('tasks').doc('p1').set({ kind:'notice', title:'고정 공지', body:'고정 본문', pinned:true, target:{ mode:'all', ids:[] }, active:true, createdAt:Date.now() });
  const T1 = Date.now();
  S.config = { ...S.config, rules:{ ...(S.config.rules || {}), on:true, items:[{ id:'r1', ko:'새 약속 <하나>', vi:'Quy định mới', sub:'설명', subVi:'Giải thích', on:true, at:T1 }, { id:'r2', ko:'예전 약속', vi:'', on:true }, { id:'r3', ko:'꺼 둔 약속', on:false, at:T1 }] } };
  // [퇴근하기]를 누르는 순간 새 소식이 있으면 도장보다 팝업 먼저
  await ACT.kOut(); render(true);
  assert.ok(S.kiosk.step === 'prenotice' && S.kiosk.afterNotice === 'out' && openPunch(B), '퇴근 도장 전에 팝업 · 아직 퇴근 안 됨');
  assert.ok(view.innerHTML.includes('근무 규정이 새로 바뀌었어요') && view.innerHTML.includes('새 약속 &lt;하나&gt;') && view.innerHTML.includes('1/2') && !view.innerHTML.includes('예전 약속</b>') && !view.innerHTML.includes('꺼 둔 약속'), '바뀐 규정만 한 장으로 · 예전 규정·꺼 둔 규정은 빼고');
  ACT.kCancel(); await tick(); assert.ok(openPunch(B) && newsFor(B).length === 2, '[나중에] = 퇴근 도장도 읽음도 안 남음');
  // 이름을 누를 때도 뜨고(규정+고정 공지), 번호가 맞으면 읽음
  ACT.kPick({ id:B.id }); assert.strictEqual(S.kiosk.step, 'prenotice'); await readAll(B);
  assert.strictEqual(S.kiosk.step, 'pin'); assert.strictEqual(rulesNewFor(B).length, 1, '번호 전에는 규정도 읽음 아님');
  for (const d of String(B.pin)) padPress('staff', d); await tick();
  assert.ok(newsFor(B).length === 0 && S.treads.get('rules_' + B.id).seen === T1 && S.treads.get('p1_' + B.id), '번호가 맞으면 규정·고정 공지 읽음');
  // 도장 화면을 보는 사이 규정이 또 바뀜 → 퇴근 단추에서 팝업 → 다 읽으면 바로 퇴근 도장
  S.kiosk.step = 'action'; S.config.rules.items[1] = { ...S.config.rules.items[1], ko:'고친 약속', at:T1 + 5 };
  await ACT.kOut(); assert.strictEqual(S.kiosk.step, 'prenotice'); assert.deepStrictEqual(preNoticeList(B)[0].lines.map(x => x.ko), ['고친 약속'], '새로 바뀐 줄만');
  await readAll(B);
  if (S.kiosk.step === 'outwarn') await ACT.kOutGo();
  assert.ok(!openPunch(B) && getPunch(B.id, today).out, '다 확인하면 이어서 퇴근 도장');
  // 사장님 화면: 누가 읽었는지
  assert.ok(ruleSeenText(S.config.rules.items[1]).includes('읽음 1/') && ruleSeenText({ id:'x', ko:'옛 규정' }) === '', '규정마다 읽음 n명 · 예전 규정은 표시 없음');
  // 마스터 번호로 대신 찍을 때는 막지 않음 / 읽음도 안 남김
  resetKiosk(); ACT.kPick({ id:C.id }); await readAll(C); for (const d of '9876') padPress('staff', d); await tick();
  assert.ok(S.kiosk.master && newsFor(C).length); await ACT.kOut(); if (S.kiosk.step === 'outwarn') await ACT.kOutGo(); assert.ok(!openPunch(C), '마스터 번호는 팝업 없이 퇴근');
  // 이 기능 전에 붙여 둔 고정 공지·지각 규칙 변경·근무 규정 칸 끄기
  await S.db.collection('tasks').doc('p0').set({ kind:'notice', title:'옛 고정', pinned:true, target:{ mode:'all', ids:[] }, active:true, createdAt:NEWS_FROM - 1 });
  assert.ok(!unreadFor(B).some(t => t.id === 'p0'), '예전 고정 공지는 한꺼번에 안 뜸');
  S.config.rules.news = { at:T1 + 9, ko:'지각 기준이 바뀜', vi:'Đổi' }; assert.deepStrictEqual(rulesNewFor(B).map(x => x.ko), ['지각 기준이 바뀜']);
  S.config.rules.on = false; assert.strictEqual(newsFor(B).length, 0, '근무 규정 칸을 끄면 안 뜸'); S.config.rules.on = true;
  // 사장님 기기 시계가 더 빨라도 한 번 읽으면 끝 (팝업이 되풀이되지 않음)
  await S.db.collection('tasks').doc('p1').update({ repostAt:Date.now() + 600000 }); assert.ok(unreadFor(B).some(t => t.id === 'p1'), '고쳐서 다시 올리면 다시 확인');
  await markRead('p1', B.id); assert.ok(!unreadFor(B).some(t => t.id === 'p1'));
  // 휴대폰 퇴근도 팝업 먼저 → 이어서 퇴근
  if (phoneCanPunch(A)){
    S.mode = 'phone'; S.phone.staffId = A.id; resetKiosk();
    await ACT.phOut(); assert.ok(S.kiosk.step === 'prenotice' && S.kiosk.afterNotice === 'phoneout' && openPunch(A), '휴대폰 퇴근 전 팝업');
    await readAll(A); if (S.kiosk.step === 'outwarn') await ACT.kOutGo();
    assert.ok(!openPunch(A) && S.treads.get('rules_' + A.id).where === 'phone', '확인하면 이어서 퇴근');
  }
  console.log('퇴근 전 팝업·근무 규정 통과');
  console.log('공지 팝업 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
`;
eval(src);

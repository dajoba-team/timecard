// 오픈·점심 체크리스트 화면: 휴대폰 2대 + 사장님 화면을 같은 저장소에 연결해서 실제로 눌러 봐요 (사람은 담당 A·B·C)
require('./clock')('2026-12-15T10:00:00+09:00');   // 화요일
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, 'chk.js'), 'utf8').replace(/\nboot\(\);\s*$/, '\n'), core = fs.readFileSync(path.join(__dirname, '..', 'public', 'check-core.js'), 'utf8');
const J = x => JSON.parse(JSON.stringify(x)), ds = '2026-12-15', M = 'months/2026-12/';

// ----- 같이 쓰는 저장소 -----
const cols = {}, subs = {}, col = c => cols[c] = cols[c] || new Map(); let photos = 0, failUp = false;
const emit = c => (subs[c] || []).forEach(f => f({ docs:[...col(c).entries()].map(([id, d]) => ({ id, data:() => J(d) })), metadata:{} }));
const ref = (c, id) => ({
  set: async d => { col(c).set(id, J(d)); emit(c); }, create: async d => { if (!col(c).has(id)) col(c).set(id, J(d)); emit(c); },
  update: async d => { if (!col(c).has(id)) throw new Error('not_found'); col(c).set(id, { ...col(c).get(id), ...J(d) }); emit(c); }, delete: async () => { col(c).delete(id); emit(c); }, onSnapshot: () => () => {} });
const db = { doc: p => { const i = p.lastIndexOf('/'); return ref(p.slice(0, i), p.slice(i + 1)); }, collection: c => ({ doc: id => ref(c, id), onSnapshot: f => { (subs[c] = subs[c] || []).push(f); emit(c); return () => {}; } }) };
const sched = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, { on:true, start:'09:30', end:'21:00', brk:60 }]));
const staff = [['a', '담당A', true], ['b', '담당B', true], ['c', '담당C', false]].map(([id, name, on]) => ({ id, name, active:true, position:'홀', pin:'moved', sched: on ? sched : {} }));   // C는 오늘 쉼

function device(mode, sid){   // 화면 한 대
  const view = { innerHTML:'' }, els = {}, toasts = [], kicks = [];
  const mk = () => ({ innerHTML:'', textContent:'', value:'', checked:false, hidden:true, style:{}, dataset:{}, classList:{ add(){}, remove(){}, toggle(){} }, prepend(){}, remove(){}, click(){}, focus(){}, addEventListener(){}, querySelector:() => null, querySelectorAll:() => [] });
  const change = [], document = { addEventListener:(t, f) => { if (t === 'change') change.push(f); }, body:mk(), documentElement:mk(), querySelector:s => s === '#view' ? view : /^#cke?-|^#ck[A-Z]|^#modal/.test(s) ? (els[s] = els[s] || mk()) : mk(), querySelectorAll:() => [], createElement:mk, getElementById:() => null };
  const g = { console:{ ...console, warn(){} }, document, Date, setTimeout, clearTimeout, setInterval:() => 0, clearInterval(){}, URL:{ createObjectURL:() => 'blob:x', revokeObjectURL(){} }, location:{ hash:'', host:'x' }, navigator:{ userAgent:'' }, scrollTo(){}, localStorage:{ getItem:() => null, setItem(){}, removeItem(){} }, innerWidth:375, matchMedia:() => ({ matches:false, addEventListener(){} }), Blob, TextEncoder, crypto:globalThis.crypto, __t:toasts, __k:kicks, __db:db, __staff:J(staff) };
  g.window = g; g.globalThis = g; g.addEventListener = () => {};
  g.tcStore = { use: async n => n === 'assets' ? { upload: async (b, o) => { if (failUp) throw new Error('offline'); return { id:o.prefix + (++photos) }; } } : null, photoUrl:() => null };
  vm.createContext(g); vm.runInContext(core, g);
  vm.runInContext(src + `
    toast = (a, b) => __t.push(a + (b ? ' / ' + b : '')); slackKick = () => __k.push(1); toJpeg = async () => ({ blob:{}, url:'blob:x', old:false }); tryTranslate = async t => t.map(x => 'VI:' + x);
    S.db = __db; S.staff = __staff; S.ready.staff = S.ready.config = true; S.lang = 'ko'; needMonth('2026-12'); bootTasks(S.db); bootChecks(S.db);
    globalThis.__x = { S, ACT, CKACT, render, ckState, ckShoot, ckLeft, ckMine, navBack, ckReminder, ckWaitLists, isVi, setLang:l => { S.lang = l; } };`, g);
  const x = g.__x; x.S.mode = mode;
  if (sid) x.S.phone.staffId = sid; else { x.S.unlocked = true; x.S.tab = 'tasks'; }
  return { ...x, change, toasts, kicks, els, html:() => { x.render(true); return view.innerHTML; }, st:(id = 'opening') => x.ckState(id, ds) };
}
(async () => {
  const O = device('owner'), A = device('phone', 'a'), B = device('phone', 'b');
  // ----- 사장님: 처음 넣기 + 순번 -----
  assert.ok(/기본 할 일 73개 넣기/.test(O.html().length ? (O.S.trSub = 'check', O.html()) : ''), '처음엔 넣기 버튼');
  await O.ACT.ckSeed(); assert.strictEqual(O.S.ck.lists.map(l => l.items.length).join(), '40,20,13');
  assert.ok(/직원 3명 고르기/.test(O.html()) && /담당 없음 40/.test(O.html()), '직원을 고르기 전에는 모두 담당 없음'); assert.ok(/Bày món ăn kèm và trà nhài/.test(O.html()) && /아직 담당 직원 3명을 고르지 않았어요/.test(O.html()), '사장님 화면에도 베트남어 · 직원 고르기 안내');
  O.ACT.ckRotEdit(); assert.ok(/앞으로 6주/.test(O.html()));
  await O.ACT.ckRotSave(); assert.ok(O.S.ck.rotForm && /서로 다른 직원 3명/.test(O.toasts.at(-1)), '3명을 다 골라야 저장');
  O.S.ck.rotForm.order = ['a', 'b', 'c']; await O.ACT.ckRotSave();
  assert.deepStrictEqual(J(O.S.ck.rot.plans), [{ from:'2026-12-14', start:'2026-12-14', order:['a', 'b', 'c'], on:true }]);
  assert.strictEqual(col(M + 'check_days').size, 0, '보기만 하면 그날 사본을 만들지 않음');

  // ----- 직원: 내 할 일, 사진 보내기 -----
  let h = A.html();
  assert.ok(/내 할 일/.test(h) && /자스민 차 세팅하기/.test(h) && /0\/40/.test(h) && /이번 주 내 구역/.test(h), '내 할 일·전체 진행'); assert.ok(/Việc của tôi<span class="kosub">내 할 일/.test(h) && /Bày món ăn kèm và trà nhài[^<]*<span class="kosub">[^<]*자스민 차 세팅하기/.test(h) && !A.isVi(), '직원 화면을 한국어로 둬도 두 말이 같이, 다른 화면 언어는 그대로');
  assert.ok(/담당 없음/.test(h) && /제가 할게요/.test(h) && /BEEP|포스기 전원 ON/.test(h), '쉬는 C의 일은 담당 없음으로');
  assert.strictEqual(A.ckMine(A.st(), 'a').length, 10);
  A.setLang('vi'); h = A.html(); assert.ok(/Việc của tôi/.test(h) && /Để tôi làm/.test(h) && /Bày món ăn kèm và trà nhài/.test(h) && !/undefined|\[object/.test(h), '베트남어 화면'); A.setLang('ko');
  await A.ACT.ckDone({ ck:'opening', id:'O25' }); assert.strictEqual(col(M + 'check_items').size, 0, '사진 없이 완료 안 됨');
  await A.ckShoot('opening', 'O25', {});
  const d1 = col(M + 'check_items').get(`opening_${ds}_O25`);
  assert.ok(d1.doneBy === 'a' && d1.photo === 'c_1' && d1.doneAt && d1.round === 1 && d1.via === 'phone', '누가·언제·사진');
  assert.strictEqual(col(M + 'check_days').get(`opening_${ds}`).items.length, 40, '첫 완료 때 그날 분장 사본');
  assert.ok(/1\/40/.test(B.html()), '다른 휴대폰에도 바로 보임'); assert.strictEqual(A.kicks.length, 0, '하나 보낼 때마다 알리지 않음');
  failUp = true; await A.ckShoot('opening', 'O02', {}); failUp = false;
  assert.ok(/보내지 못했어요/.test(A.toasts.at(-1)) && /ckResend/.test(A.html()), '못 보내면 [다시 보내기]');
  await A.ACT.ckResend({ ck:'opening', id:'O02' }); assert.strictEqual(A.st().n, 2);
  await A.ACT.ckUndo({ ck:'opening', id:'O02' }); assert.strictEqual(A.st().n, 1, '되돌리기');
  await B.ACT.ckUndo({ ck:'opening', id:'O25' }); assert.strictEqual(A.st().n, 1, '남이 한 것은 못 되돌림');

  // ----- 바꾸기: 요청 → 수락 -----
  const ask = async (X, kind, to, give, take) => { X.ACT.ckForm({ ck:'opening' }); X.ACT.ckKind({ v:kind }); X.ACT.ckTo({ id:to }); give.forEach(id => X.ACT.ckPick({ v:'give', id })); take.forEach(id => X.ACT.ckPick({ v:'take', id })); const html = X.html(); await X.ACT.ckSend(); return html; };
  const last = () => [...col(M + 'check_swaps').keys()].at(-1), hold = (X, id) => X.st().holder[id];
  h = await ask(A, 'swap', 'b', ['O03'], ['O01']); assert.ok(/바꾼 뒤 예상 시간/.test(h) && /45 → <b>49</.test(h), '보내기 전 예상 시간');
  assert.ok(/일을 바꾸자고 해요/.test(B.html()) && /rdot/.test(B.html()), 'B에게 요청 카드'); assert.strictEqual(hold(B, 'O03'), 'a', '수락 전 그대로');
  await ask(A, 'give', 'b', [], []); assert.ok(/넘길 일을 골라/.test(A.toasts.at(-1))); A.ACT.ckFormClose();
  A.ACT.ckForm({ ck:'opening' }); assert.ok(/data-id="O03"[^>]*disabled/.test(A.html()), '기다리는 일은 또 요청 못 함'); assert.strictEqual(A.navBack && (A.navBack(), A.S.ck.form), null, '뒤로 = 입력 닫기');
  await B.ACT.ckAns({ ck:'opening', id:last(), v:'yes' });
  assert.deepStrictEqual([hold(A, 'O03'), hold(A, 'O01'), hold(B, 'O03'), hold(B, 'O01')], ['b', 'a', 'b', 'a'], '두 휴대폰 모두 바뀜');
  await ask(A, 'give', 'b', ['O04'], []); await B.ACT.ckAns({ ck:'opening', id:last(), v:'no' }); assert.strictEqual(hold(A, 'O04'), 'a'); assert.ok(/거절했어요/.test(A.html()), '거절');
  await ask(A, 'give', 'b', ['O04'], []); let id = last(); await A.ACT.ckCancel({ ck:'opening', id }); await B.ACT.ckAns({ ck:'opening', id, v:'yes' }); assert.strictEqual(hold(B, 'O04'), 'a', '취소한 요청은 수락 안 됨');
  await ask(A, 'give', 'b', ['O04'], []); id = last(); await A.ckShoot('opening', 'O04', {}); await B.ACT.ckAns({ ck:'opening', id, v:'yes' });
  assert.ok(/닫았어요/.test(B.toasts.at(-1)) && hold(B, 'O04') === 'a' && col(M + 'check_swaps').get(id).why === 'done', '그사이 끝난 일은 못 바꾸고 닫힘');
  // 담당 없는 일
  await B.ACT.ckClaim({ ck:'opening', id:'O10' }); assert.strictEqual(hold(A, 'O10'), 'b');
  await A.ACT.ckClaim({ ck:'opening', id:'O10' }); assert.strictEqual(hold(A, 'O10'), 'b', '먼저 가져간 사람 그대로');
  await O.ACT.ckAssign({ ck:'opening', id:'O11', v:'a' }); assert.strictEqual(hold(A, 'O11'), 'a', '사장님 배정');

  // ----- 사장님: 한눈에 보기 · 확인 · 다시 요청 -----
  h = O.html(); assert.ok(/cktile wait/.test(h) && /data-photo="c_1"/.test(h) && /2개 모두 확인했어요/.test(h) && /바꾼 내역/.test(h) && /담당 없음 18/.test(h), '받은 사진 모아 보기'); assert.ok(/<b lang="vi">[^<]*Bày món ăn kèm và trà nhài<\/b><span class="ckko">[^<]*자스민 차 세팅하기/.test(h) && /Chưa giao 18<span class="kosub">담당 없음 18/.test(h) && /쉬는 직원의 일이에요/.test(h), '사장님 화면: 베트남어 위 · 한국어 아래'); assert.ok(/체크리스트 확인/.test(O.ckReminder()));
  O.ACT.ckView({ ck:'opening', id:'O25' }); assert.ok(/확인했어요/.test(O.els['#modal'].innerHTML) && /1\/2/.test(O.els['#modal'].innerHTML) && /Bày món ăn kèm và trà nhài/.test(O.els['#modal'].innerHTML));
  O.ACT.ckNoteAsk(); O.els['#ckNote'] = { value:'다시 찍어 주세요', focus(){} }; await O.ACT.ckRedo();
  h = A.html(); assert.ok(/다시 찍어 주세요/.test(h) && A.st().n === 1, '다시 요청하면 할 일로 돌아옴');
  await A.ckShoot('opening', 'O25', {}); assert.strictEqual(col(M + 'check_items').get(`opening_${ds}_O25`).round, 2); assert.strictEqual(A.kicks.length, 1, '다시 보내면 알림');
  O.ACT.ckView({ ck:'opening', id:'O25' }); await O.ACT.ckOk(); assert.ok(O.st().ok({ id:'O25' })); assert.strictEqual(O.S.ck.view.id, 'O04', '확인하면 다음 사진으로');
  await O.ACT.ckCheck({ ck:'opening' }); assert.strictEqual(O.st().wait, 0, '모두 확인'); await A.ACT.ckUndo({ ck:'opening', id:'O25' }); assert.ok(A.st().done({ id:'O25' }), '확인한 뒤에는 되돌리지 못함');

  // ----- 둘이서 모두 끝내기 -----
  for (const i of J(A.st().day.items)) if (A.st().free(i)) await B.ACT.ckClaim({ ck:'opening', id:i.id });
  for (const [X, s] of [[A, 'a'], [B, 'b']]) for (const i of J(X.ckMine(X.st(), s))) if (!X.st().done(i)) await (i.photo ? X.ckShoot('opening', i.id, {}) : X.ACT.ckDone({ ck:'opening', id:i.id }));
  assert.strictEqual(O.st().n, 40, 'C가 쉬어도 둘이 40개 모두 완료'); assert.ok(/오픈 준비 완료/.test(A.html()) && /오픈 준비 완료/.test(O.html())); assert.ok(B.kicks.length >= 1);

  // ----- 고치기: 시작한 목록은 내일부터, 안 한 목록은 바로 -----
  await O.ACT.ckOff({ ck:'opening', id:'O07' }); assert.strictEqual(O.st().total, 40, '오늘 시작한 목록은 그대로'); assert.strictEqual(O.ckState('opening', '2026-12-16').total, 39, '내일부터 빠짐');
  await O.ACT.ckOff({ ck:'lunch', id:'L01' }); assert.strictEqual(O.st('lunch').total, 19, '아직 안 한 목록은 바로');
  O.ACT.ckItemNew({ ck:'lunch', v:'B' }); Object.assign(O.els, { '#cke-title':{ value:'새 할 일', focus(){} }, '#cke-vi':{ value:'' }, '#cke-role':{ value:'B' }, '#cke-min':{ value:'7' }, '#cke-photo':{ checked:true } });
  await O.ACT.ckItemSave(); const it = O.S.ck.lists[1].items.at(-1); assert.deepStrictEqual([it.title, it.titleVi, it.min, it.order], ['새 할 일', 'VI:새 할 일', 7, 8], '베트남어를 비우면 자동 번역');
  await O.ACT.ckMove({ ck:'lunch', id:it.id, v:'-1' }); assert.strictEqual(O.S.ck.lists[1].items.at(-1).order, 7, '순서 바꾸기');
  O.S.ck.setOpen = true; assert.ok(/할 일 고치기/.test(O.html()) && !/undefined|NaN/.test(O.html()));
  // 다음 날은 원래 배정
  assert.strictEqual(O.ckState('opening', '2026-12-16').holder.O03, 'a', '바꾼 것은 다음 날 원래대로');
  // 태블릿: 이름 → 번호 뒤 같은 화면, 뒤로 가기
  const T = device('kiosk', 'a'); T.S.kiosk = { ...T.S.kiosk, step:'action', staffId:'b', at:Date.now() }; assert.ok(/data-act="ckOpen"/.test(T.html())); T.ACT.ckOpen(); assert.ok(/체크리스트/.test(T.html()) && /점심 마감/.test(T.html())); T.navBack(); assert.strictEqual(T.S.kiosk.step, 'action');
  // ----- 직원들이 정한 분장으로 맞추기 (v63.2): 쓰던 목록 → 무엇이 바뀌는지 보고 [반영하기] · 저녁 담당 고르기 -----
  assert.ok(!/ckPlanUse/.test(O.html()), '이미 새 분장이면 안내 없음');
  const old = J(col('checklists').get('opening')); delete old.plan; old.items = old.items.filter(i => i.id !== 'O39').map(i => i.id === 'O19' ? { ...i, role:'C' } : i); col('checklists').set('opening', old); col('checklists').delete('evening'); emit('checklists');
  h = O.html(); assert.ok(/ckPlanUse/.test(h) && /바뀌는 일 <b>1개/.test(h) && /들어오는 일 <b>14개/.test(h) && /쓰레기 정리/.test(h), '무엇이 바뀌는지 먼저 보여 줌'); assert.ok(!/ckPlanUse/.test(A.html()), '직원에게는 안 보임');
  await O.ACT.ckPlanUse(); assert.strictEqual(O.S.ck.lists.map(l => l.id + l.items.length).join(), 'opening40,lunch21,evening13'); assert.ok(!/ckPlanUse/.test(O.html()) && col('checklists').get('opening').items.find(i => i.id === 'O07').off, '한 번만, 끈 일은 그대로 꺼짐');
  assert.ok(/name="ckFixed" data-ck="evening" data-k="E"/.test(O.html()) && /저녁 준비 담당/.test(O.html()), '저녁 담당 고르기');
  assert.strictEqual(A.ckMine(A.st('evening'), 'a').length, 0); assert.strictEqual(A.st('evening').day.items.filter(A.st('evening').free).length, 13, '고르기 전에는 담당 없음');
  for (const f of O.change) await f({ target:{ name:'ckFixed', dataset:{ ck:'evening', k:'E' }, value:'a' } });
  assert.strictEqual(A.ckMine(A.st('evening'), 'a').length, 13, '고른 사람이 저녁 13개'); assert.deepStrictEqual(J(O.ckState('evening', '2026-12-22').day.who), { E:'a' }, '다음 주에도 그대로'); assert.ok(/Phụ trách: Chuẩn bị ca tối/.test(A.html()) && !/undefined|구역 E/.test(A.html()));
  console.log('체크리스트 화면 통과 (휴대폰 2대·태블릿·사장님)'); process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });

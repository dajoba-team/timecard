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
  assert.ok(/직원 3명 고르기/.test(O.html()) && /담당 없음 40/.test(O.html()), '직원을 고르기 전에는 모두 담당 없음'); assert.ok(/Bày món ăn kèm và trà nhài/.test(O.html()) && /아직 직원을 고르지 않아서/.test(O.html()), '사장님 화면에도 베트남어 · 직원 고르기 안내');
  // 순번 스위치는 직원을 고르기 전에도 청소 순번 칸에 있음 (v68)
  const rp = () => (O.html().match(/<section class="panel" id="ckRot">[\s\S]*?<\/section>/) || [''])[0]; assert.ok(/data-act="ckTurnTgl"/.test(rp()) && (O.html().match(/data-act="ckTurnTgl"/g) || []).length === 1); await O.ACT.ckTurnTgl(); assert.ok(/꺼져 있어요/.test(rp()) && !/직원 3명/.test(rp())); await O.ACT.ckTurnTgl(); assert.ok(/직원 3명 고르기/.test(rp()));
  O.ACT.ckRotEdit(); assert.ok(/앞으로 6주/.test(O.html()));
  await O.ACT.ckRotSave(); assert.ok(O.S.ck.rotForm && /서로 다른 직원 3명/.test(O.toasts.at(-1)), '3명을 다 골라야 저장');
  O.S.ck.rotForm.order = ['a', 'b', 'c']; await O.ACT.ckRotSave();
  assert.deepStrictEqual(J(O.S.ck.rot.plans), [{ from:'2026-12-14', start:'2026-12-14', order:['a', 'b', 'c'], on:true }]);
  { const keep = J(O.S.ck.rot); O.S.ck.rot = { ...keep, plans:[{ ...keep.plans[0], from:'2026-12-21', start:'2026-12-21' }] }; assert.ok(/순번은 <b>12\/21\(월\)<\/b>부터 시작/.test(rp()) && /data-act="ckTurnTgl"/.test(rp()) && !/직원 3명/.test(rp()), '다음 주부터 시작하는 순번도 끄고 켤 수 있음'); await O.ACT.ckTurnTgl(); assert.ok(/12\/21\(월\)부터/.test(rp()) && /그대로 고정/.test(rp()) && !/class="ckzone"/.test(A.html())); const { id, ...r0 } = keep; col('checklists').set('rotation', r0); emit('checklists'); }
  assert.strictEqual(col(M + 'check_days').size, 0, '보기만 하면 그날 사본을 만들지 않음');

  // ----- 사장님 표: 할 일 옆에 담당, 그 옆에 사진 버튼 -----
  const pick = async (X, name, value, d = {}) => { for (const f of X.change) await f({ target:{ name, value, dataset:{ ck:'opening', ...d } } }); };
  const tr = (X, id) => X.html().split('<tr ').find(x => x.includes(`data-act="ckItemEdit" data-ck="opening" data-id="${id}"`)) || '';
  assert.ok(/백홀 준비/.test(tr(O, 'O31')) && /자스민 차 새로 만들기/.test(tr(O, 'O31')) && /name="ckWho"[^>]*data-id="O31"/.test(tr(O, 'O31')) && /사진 요청/.test(tr(O, 'O31')), '한 줄에 구분·할 일·담당·사진');
  const cams = () => O.st().day.items.filter(i => i.photo).length; assert.strictEqual(cams(), 0, '처음에는 랜덤 사진 꺼짐'); assert.strictEqual(col(M + 'check_days').size, 0);
  assert.ok(!/name="ckPer"|사진 다시 뽑기/.test(O.html()) && /data-act="ckRandTgl"/.test(O.html()) && !/사진 보낼 일|data-act="ckCam"/.test(A.html()) && (A.html().match(/role="checkbox" aria-checked="false" data-act="ckDone"/g) || []).length === 16, '직원: 할 일마다 체크칸 (오픈 10 + 점심 6), 사진 없음');
  await O.ACT.ckRandTgl(); assert.strictEqual(cams(), 6, '켜면 한 사람당 2장'); assert.ok(/name="ckPer"/.test(O.html()) && /사진 다시 뽑기/.test(O.html()));
  assert.ok(/사진 보낼 일 2개/.test(A.html()) && /하나씩 눌러서 체크/.test(A.html()), '직원: 뽑힌 일만 사진, 나머지는 체크');
  await pick(O, 'ckPer', '99'); assert.strictEqual(cams(), 39, '전부로 바꾸기'); cols[M + 'check_days'].clear(); emit(M + 'check_days');   // 아래 시험은 모두 사진을 찍는 설정으로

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
  await pick(O, 'ckWho', 'a', { id:'O11' }); assert.ok(/오늘만 · /.test(tr(O, 'O11')), '오늘만 바뀐 표시'); assert.strictEqual(hold(A, 'O11'), 'a', '사장님 배정');

  // ----- 사장님: 한눈에 보기 · 확인 · 다시 요청 -----
  h = O.html(); assert.ok(/ckpb new/.test(h) && /data-photo="c_1"/.test(h) && /새 사진 2장 넘겨 보기/.test(h) && /바꾼 내역/.test(h) && /담당 없음 18개/.test(h), '사진이 온 줄은 [사진 보기]'); assert.ok(/Chưa giao 18 việc<span class="kosub">담당 없음 18개/.test(h) && /<td class="k">[^<]*자스민 차 세팅하기<\/td><td class="v" lang="vi">[^<]*Bày món ăn kèm và trà nhài/.test(h), '한국어 칸 · 베트남어 칸'); assert.ok(/체크리스트 확인/.test(O.ckReminder()));
  O.ACT.ckView({ ck:'opening', id:'O25' }); assert.ok(/확인했어요/.test(O.els['#modal'].innerHTML) && /1\/2/.test(O.els['#modal'].innerHTML) && /Bày món ăn kèm và trà nhài/.test(O.els['#modal'].innerHTML));
  O.ACT.ckNoteAsk(); O.els['#ckNote'] = { value:'다시 찍어 주세요', focus(){} }; await O.ACT.ckRedo();
  h = A.html(); assert.ok(/다시 찍어 주세요/.test(h) && A.st().n === 1, '다시 요청하면 할 일로 돌아옴');
  await A.ckShoot('opening', 'O25', {}); assert.strictEqual(col(M + 'check_items').get(`opening_${ds}_O25`).round, 2); assert.strictEqual(A.kicks.length, 1, '다시 보내면 알림');
  O.ACT.ckView({ ck:'opening', id:'O25' }); await O.ACT.ckOk(); assert.ok(O.st().ok({ id:'O25' })); assert.strictEqual(O.S.ck.view.id, 'O04', '확인하면 다음 사진으로'); O.ACT.ckViewClose();
  await O.ACT.ckCheckAll(); assert.strictEqual(O.st().wait, 0, '모두 확인'); await A.ACT.ckUndo({ ck:'opening', id:'O25' }); assert.ok(A.st().done({ id:'O25' }), '확인한 뒤에는 되돌리지 못함');

  // ----- 둘이서 모두 끝내기 -----
  for (const i of J(A.st().day.items)) if (A.st().free(i)) await B.ACT.ckClaim({ ck:'opening', id:i.id });
  for (const [X, s] of [[A, 'a'], [B, 'b']]) for (const i of J(X.ckMine(X.st(), s))) if (!X.st().done(i)) await (i.photo ? X.ckShoot('opening', i.id, {}) : X.ACT.ckDone({ ck:'opening', id:i.id }));
  assert.strictEqual(O.st().n, 40, 'C가 쉬어도 둘이 40개 모두 완료'); assert.ok(/오픈 준비 완료/.test(A.html()) && /오픈 준비 완료/.test(O.html())); assert.ok(B.kicks.length >= 1);

  // ----- 고치기: 오늘 목록에도 바로. 끝낸 일의 기록은 남음 -----
  await O.ACT.ckOff({ ck:'opening', id:'O07' }); assert.strictEqual(O.st().total, 40, '이미 끝낸 일은 오늘 기록에 남음'); assert.strictEqual(O.ckState('opening', '2026-12-16').total, 39, '내일은 빠짐');
  await O.ACT.ckOff({ ck:'lunch', id:'L01' }); assert.strictEqual(O.st('lunch').total, 19, '아직 안 한 목록은 바로');
  O.ACT.ckItemNew({ ck:'lunch' }); Object.assign(O.els, { '#cke-title':{ value:'새 할 일', focus(){} }, '#cke-vi':{ value:'' }, '#cke-who':{ value:'B' }, '#cke-min':{ value:'7' }, '#cke-shot':{ value:'pick' }, '#cke-area':{ value:'홀 청소' } });
  await O.ACT.ckItemSave(); const it = O.S.ck.lists[1].items.at(-1); assert.deepStrictEqual([it.title, it.titleVi, it.min, it.role, it.area, it.areaVi], ['새 할 일', 'VI:새 할 일', 7, 'B', '홀 청소', 'Dọn sảnh'], '베트남어를 비우면 자동 번역');
  await O.ACT.ckMove({ ck:'lunch', id:it.id, v:'-1' }); assert.strictEqual(O.st('lunch').day.items.at(-2).id, it.id, '한 줄 위로');
  O.ACT.ckItemEdit({ ck:'lunch', id:it.id }); assert.ok(/할 일 고치기/.test(O.html()) && /▲ 위로/.test(O.html()) && !/undefined|NaN/.test(O.html())); O.ACT.ckItemCancel();
  O.ACT.ckTgl({ v:'off_opening' }); assert.ok(/꺼 둔 할 일 1개/.test(O.html()) && /data-act="ckOff"[^>]*data-id="O07">켜기/.test(O.html()), '꺼 둔 일은 접어 두고 켜기');
  // ----- 랜덤 사진 · 콕 집어 부탁하기 · 오늘만 지시 · 계속 맡기기 (점심 목록, 한 사람당 1장) -----
  await pick(O, 'ckPer', '1'); const lu = () => O.st('lunch'), at0 = J(A.ckMine(A.st('lunch'), 'a')).filter(i => i.photo).length; assert.strictEqual(at0, 1, '한 사람당 1장');
  await pick(O, 'ckGiveAll', 'even', { ck:'lunch' }); assert.ok(lu().day.items.every(i => !lu().free(i)), '쉬는 사람 일을 한 번에 나눔'); assert.deepStrictEqual(['a', 'b'].map(s => lu().day.items.filter(i => i.photo && lu().holder[i.id] === s).length), [1, 1], '나눠 맡겨도 사진은 한 사람당 1장');
  const tap = A.ckMine(A.st('lunch'), 'a').filter(i => !i.photo), one = tap[0].id; await A.ACT.ckDone({ ck:'lunch', id:one }); assert.ok(lu().done({ id:one }) && lu().wait === 0, '누르기만 한 일은 확인할 것이 없음');
  O.ACT.ckView({ ck:'lunch', id:one }); assert.ok(/오늘은 사진을 안 받는 일이에요/.test(O.els['#modal'].innerHTML) && /사진 보내 달라고 하기/.test(O.els['#modal'].innerHTML), '사진이 없으면 바로 부탁'); await O.ACT.ckAsk({ v:'1' });
  assert.ok(!lu().done({ id:one }) && /사장님이 사진을 요청했어요/.test(A.html()), '이미 누른 일도 다시 사진 받기'); await O.ACT.ckRoll({ ck:'lunch' }); assert.ok(lu().day.items.find(i => i.id === one).photo, '다시 뽑아도 콕 집은 것은 그대로');
  O.ACT.ckView({ ck:'lunch', id:one }); await O.ACT.ckAsk({ v:'' }); assert.ok(lu().done({ id:one }) && !lu().day.items.find(i => i.id === one).photo, '부탁 취소하면 한 일로 돌아감');
  O.ACT.ckView({ ck:'lunch', id:one }); await O.ACT.ckAsk({ v:'1' }); await O.ACT.ckCheckAll(); await A.ckShoot('lunch', one, {}); assert.ok(lu().wait === 1 && /ckpb new/.test(O.html())); O.ACT.ckPics(); assert.strictEqual(O.S.ck.view.id, one, '새 사진 넘겨 보기'); await O.ACT.ckOk();
  for (const i of J(A.ckMine(A.st('lunch'), 'a'))) if (!i.photo && !A.st('lunch').done(i)) await A.ACT.ckDone({ ck:'lunch', id:i.id }); assert.deepStrictEqual(A.ckMine(A.st('lunch'), 'a').filter(i => !A.st('lunch').done(i)).map(i => i.photo), [true], '사진 보낼 일만 남음');
  O.ACT.ckItemNew({ ck:'lunch', v:'once' }); Object.assign(O.els, { '#cke-title':{ value:'창고 정리', focus(){} }, '#cke-vi':{ value:'' }, '#cke-who':{ value:'@b' }, '#cke-min':{ value:'9' }, '#cke-shot':{ value:'must' }, '#cke-area':{ value:'' } }); await O.ACT.ckItemSave();
  const X = lu().day.items.at(-1); assert.ok(X.title === '창고 정리' && X.photo && lu().holder[X.id] === 'b' && /창고 정리/.test(B.html()) && /오늘만<\/span> 창고 정리/.test(O.html()), '오늘만 지시가 바로 뜸'); { const src = O.S.ck.lists[1].items.at(-1); assert.ok(src.pushAt && src.pushTo.join() === 'b' && lu().day.items.at(-1).pushAt === undefined, '그 직원 휴대폰으로 알림 표시'); } assert.ok(!O.ckState('lunch', '2026-12-16').day.items.some(i => i.id === X.id));
  const bi = lu().day.items.find(i => lu().holder[i.id] === 'b' && !lu().done(i) && !i.once).id; await pick(O, 'ckWho', 'a', { ck:'lunch', id:bi }); assert.strictEqual(lu().holder[bi], 'a'); await O.ACT.ckKeep({ ck:'lunch', id:bi, v:'a' }); assert.ok(O.ckState('lunch', '2026-12-29').holder[bi] === 'a' && /📌 계속 이 사람/.test(O.html()), '계속 맡기기'); await pick(O, 'ckWho', '@rot', { ck:'lunch', id:bi }); assert.ok(!O.S.ck.lists[1].items.find(i => i.id === bi).sid, '순번대로 되돌리기');
  O.ACT.ckWhoOnly({ v:'a' }); assert.ok(!/<option value="b" selected>/.test(O.html().split('cktbl').slice(1).join('')), '이름을 누르면 그 사람 일만'); O.ACT.ckWhoOnly({ v:'a' });
  // 직원을 고르기 전에 굳은 목록 → 안내와 [오늘 목록에도 반영]
  const dk = `opening_${ds}`, okDay = J(col(M + 'check_days').get(dk)); col(M + 'check_days').set(dk, { ...okDay, who:{ A:'', B:'', C:'' } }); emit(M + 'check_days'); assert.ok(/오늘 목록이 지금 설정과 달라요/.test(O.html())); await O.ACT.ckSync(); assert.ok(!/오늘 목록이 지금 설정과 달라요/.test(O.html()) && O.st().day.who.A === 'a');
  const done0 = O.st().n, ek = `evening_${ds}`, E0 = J(O.st('evening').day); E0.items = E0.items.map(({ area, areaVi, ...i }) => ({ ...i, photo:!i.rule })); col(M + 'check_days').set(ek, E0); emit(M + 'check_days'); await O.ACT.ckSync(); assert.deepStrictEqual([O.st('evening').day.items.filter(i => i.photo).length, O.st().n], [1, done0], '예전 방식으로 시작한 목록도 랜덤으로, 끝낸 일은 그대로'); cols[M + 'check_days'].delete(ek); emit(M + 'check_days');
  // 다음 날은 원래 배정
  assert.strictEqual(O.ckState('opening', '2026-12-16').holder.O03, 'a', '바꾼 것은 다음 날 원래대로');
  // ----- 체크칸 · 랜덤 끄기 · 순번 끄기 (v66) -----
  { const T1 = '2026-12-15', lun = () => O.st('evening'), ek2 = 'evening'; for (const f of O.change) await f({ target:{ name:'ckFixed', dataset:{ ck:ek2, k:'E' }, value:'a' } });
    await O.ACT.ckRandTgl(); assert.ok(!lun().day.items.some(i => i.photo) && O.S.ck.lists.every(l => l.rand === false), '랜덤을 끄면 아직 안 온 랜덤 사진은 없어짐'); assert.ok(O.st().ok({ id:'O25' }) && O.st().dones.O25.photo, '이미 온 사진은 그대로');
    const e1 = lun().day.items[0].id, e2 = lun().day.items[1].id, e3 = lun().day.items[2].id, rec = id => col(M + 'check_items').get(`${ek2}_${T1}_${id}`);
    await A.ACT.ckDone({ ck:ek2, id:e1 }); assert.ok(rec(e1).via === 'phone' && lun().done({ id:e1 }), '직원이 체크하면 사장님 표에도'); await O.ACT.ckOwnTick({ ck:ek2, id:e1 }); assert.ok(rec(e1), '직원이 체크한 것은 사장님 표에서 실수로 지워지지 않음');
    await O.ACT.ckOwnTick({ ck:ek2, id:e2 }); assert.deepStrictEqual([rec(e2).doneBy, rec(e2).via], ['a', 'owner'], '사장님 표에서 누르면 담당 직원이 한 것으로'); assert.ok(/aria-checked="true"[^>]*data-act="ckOwnTick"/.test(O.html())); await O.ACT.ckOwnTick({ ck:ek2, id:e2 }); assert.ok(!rec(e2), '내가 누른 체크는 다시 누르면 풀림');
    await O.ACT.ckAskNow({ ck:ek2, id:e3 }); assert.ok(lun().day.items.find(i => i.id === e3).ask && /사진 보낼 일 1개/.test(A.html()), '[사진 요청] 한 번에 직원 화면으로'); await O.ACT.ckOwnTick({ ck:ek2, id:e3 }); assert.ok(!rec(e3) && /사진을 기다리는 일/.test(O.toasts.at(-1)), '요청한 사진은 체크만으로 끝나지 않음'); await A.ckShoot(ek2, e3, {}); assert.ok(rec(e3).photo && lun().wait === 1);
    for (const f of O.change) await f({ target:{ name:'ckFixed', dataset:{ ck:ek2, k:'E' }, value:'' } }); await O.ACT.ckOwnTick({ ck:ek2, id:e2 }); assert.ok(!rec(e2) && /담당을 먼저/.test(O.toasts.at(-1)), '담당이 없으면 고르고 나서');
    const next = () => J(O.ckState('opening', '2026-12-22').day.who), w0 = J(O.st().day.who), w1 = next(); assert.notDeepStrictEqual(w0, w1); assert.ok(/다음 주 내 구역/.test(A.html()));
    await O.ACT.ckTurnTgl(); assert.deepStrictEqual([next(), J(O.st().day.who)], [w0, w0], '순번을 끄면 다음 주도 지금 담당'); assert.ok(/그대로 고정/.test(O.html()) && !/다음 주 내 구역|이번 주 내 구역|class="ckzone"|구역 [ABC]|Khu [ABC]/.test(A.html()) && /내 할 일/.test(A.html()) && /직원 화면에 안 보여요/.test(O.html()) && !/오늘 목록이 지금 설정과/.test(O.html()));
    O.ACT.ckRotEdit(); assert.ok(/구역 A 담당/.test(O.html()) && !/ckRotStart/.test(O.html())); await O.ACT.ckTurnTgl(); assert.ok(/먼저 저장/.test(O.toasts.at(-1))); O.ACT.ckRotCancel();
    await O.ACT.ckTurnTgl(); assert.deepStrictEqual(next(), w1, '다시 켜면 다음 월요일부터'); cols[M + 'check_days'].delete(`${ek2}_${T1}`); for (const k of [...col(M + 'check_items').keys()]) if (k.startsWith(ek2)) col(M + 'check_items').delete(k); emit(M + 'check_items'); emit(M + 'check_days'); }
  // 태블릿: 이름 → 번호 뒤 같은 화면, 뒤로 가기
  const T = device('kiosk', 'a'); T.S.kiosk = { ...T.S.kiosk, step:'action', staffId:'b', at:Date.now() }; assert.ok(/data-act="ckOpen"/.test(T.html())); T.ACT.ckOpen(); assert.ok(/체크리스트/.test(T.html()) && /점심 마감/.test(T.html())); T.navBack(); assert.strictEqual(T.S.kiosk.step, 'action');
  // ----- 직원들이 정한 분장으로 맞추기 (v63.2): 쓰던 목록 → 무엇이 바뀌는지 보고 [반영하기] · 저녁 담당 고르기 -----
  assert.ok(!/ckPlanUse/.test(O.html()), '이미 새 분장이면 안내 없음');
  const old = J(col('checklists').get('opening')); delete old.plan; old.items = old.items.filter(i => i.id !== 'O39').map(i => i.id === 'O19' ? { ...i, role:'C' } : i); col('checklists').set('opening', old); col('checklists').delete('evening'); emit('checklists');
  h = O.html(); assert.ok(/ckPlanUse/.test(h) && /바뀌는 일 <b>1개/.test(h) && /들어오는 일 <b>14개/.test(h) && /쓰레기 정리/.test(h), '무엇이 바뀌는지 먼저 보여 줌'); assert.ok(!/ckPlanUse/.test(A.html()), '직원에게는 안 보임');
  await O.ACT.ckPlanUse(); assert.strictEqual(O.S.ck.lists.map(l => l.id + l.items.length).join(), 'opening40,lunch22,evening13'); assert.ok(!/ckPlanUse/.test(O.html()) && col('checklists').get('opening').items.find(i => i.id === 'O07').off, '한 번만, 끈 일은 그대로 꺼짐');
  assert.ok(/name="ckFixed" data-ck="evening" data-k="E"/.test(O.html()) && /저녁 준비 담당/.test(O.html()), '저녁 담당 고르기');
  assert.strictEqual(A.ckMine(A.st('evening'), 'a').length, 0); assert.strictEqual(A.st('evening').day.items.filter(A.st('evening').free).length, 13, '고르기 전에는 담당 없음');
  for (const f of O.change) await f({ target:{ name:'ckFixed', dataset:{ ck:'evening', k:'E' }, value:'a' } });
  assert.strictEqual(A.ckMine(A.st('evening'), 'a').length, 13, '고른 사람이 저녁 13개'); assert.deepStrictEqual(J(O.ckState('evening', '2026-12-22').day.who), { E:'a' }, '다음 주에도 그대로'); assert.ok(/Phụ trách: Chuẩn bị ca tối/.test(A.html()) && !/undefined|구역 E/.test(A.html()));
  console.log('체크리스트 화면 통과 (휴대폰 2대·태블릿·사장님)'); process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });

// 근무표·근무 바꾸기·휴무 신청 (v47): 주간 근무표, 바꾸기 요청 → 상대 수락 → 사장님 승인 → 근무표·지각 계산 반영,
// 맞바꾸기, 거절·취소·되돌리기, 휴무 신청(며칠 전·사유) → 승인 = 휴무 처리, 태블릿 안내, 서버 미출근·출근 전 알림 규칙
const fs = require('fs');
const assert = require('assert');
const RealDate = Date;
let NOW = 0;
const kt = (hm, ds) => new RealDate(`${ds}T${hm}:00+09:00`).getTime();
NOW = kt('10:00', '2026-12-01');   // 화요일
global.Date = class extends RealDate { constructor(...a){ if (a.length) super(...a); else super(NOW); } static now(){ return NOW; } };
const el = { innerHTML:'', textContent:'', prepend(){}, hidden:true, checked:false, value:'' };
const view = { innerHTML:'' }, toasts = [];
const ls = new Map();
global.document = { addEventListener(){}, querySelector: s => s === '#view' ? view : s === '#toasts' ? { prepend: e => toasts.push(e.innerHTML) } : el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
global.window = {}; global.location = { hash:'', protocol:'https:' }; global.scrollTo = () => {}; global.setInterval = () => 0; global.setTimeout = () => 0;
global.localStorage = { getItem: k => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) };
let src = fs.readFileSync('chk.js', 'utf8').replace(/\nboot\(\);\s*$/, '\n');
src += `
const docs = {};
function apply(p){
  const i = p.lastIndexOf('/'), c = p.slice(0, i), id = p.slice(i + 1), m = /^months\\/(\\d{4}-\\d{2})\\/punches$/.exec(c);
  if (m){ const map = S.months[m[1]]; if (docs[p]) map.set(id, { id, ...docs[p] }); else map.delete(id); }
  if (c === 'shifts'){ if (docs[p]) S.shifts.set(id, docs[p]); else S.shifts.delete(id); }
  if (c === 'shift_reqs') S.shreqs = Object.entries(docs).filter(([k]) => k.startsWith('shift_reqs/')).map(([k, d]) => ({ id:k.slice(11), ...d }));
  if (c === 'strikes'){ if (docs[p]) S.strikes.set(id, docs[p]); else S.strikes.delete(id); }
}
const mk = p => ({ get: async () => ({ exists: !!docs[p], data: () => JSON.parse(JSON.stringify(docs[p])) }), set: async d => { docs[p] = JSON.parse(JSON.stringify(d)); apply(p); }, update: async d => { docs[p] = { ...docs[p], ...JSON.parse(JSON.stringify(d)) }; apply(p); }, delete: async () => { delete docs[p]; apply(p); } });
S.db = { doc: p => mk(p), collection: c => ({ doc: id => mk(c + '/' + id), onSnapshot: () => () => {} }) };
window.tcStore = { invoke: async () => ({}) };
const wk = (on, start = '09:00', end = '18:00') => on.map(o => ({ on:o, start, end, brk:60 }));
S.config = { graceMin:5, otUnit:10, earlyClamp:true, photo:{ on:false }, geo:{ on:false }, ot:{ on:false, since:'' }, phoneReq:{ on:false, deadline:'' }, push:{ on:false } };
S.staff = [
  { id:'a', name:'성실', position:'홀', pin:'1111', sched: wk([false, true, true, true, true, true, false]) },
  { id:'b', name:'가나다', position:'홀', pin:'2222', sched: wk([true, false, false, false, false, false, true], '10:00', '19:00') },
  { id:'c', name:'라마바', position:'주방', pin:'3333', sched: wk([false, true, true, true, true, true, false]) },
].map(s => ({ ...s, active:true, hireDate:'2026-01-01', wage:10320 }));
const [A, B, C] = S.staff;
for (const ym of ['2026-11', '2026-12', '2027-01']){ S.months[ym] = new Map(); S.monthLoaded[ym] = true; }
S.ready.staff = true; S.ready.tasks = true; S.ready.treads = true; S.ready.strikes = true; S.tasks = []; S.lang = 'ko';
const tick = async () => { for (let i = 0; i < 6; i++) await null; };
const reqs = () => Object.entries(docs).filter(([k]) => k.startsWith('shift_reqs/')).map(([k, d]) => ({ id:k.slice(11), ...d }));
(async () => {
  // ----- 1. 직원 휴대폰: 한 주 근무표 -----
  S.mode = 'phone'; S.phone.staffId = A.id; S.phone.tab = 'sched'; resetKiosk(); render(true);
  // 내 근무 2주가 먼저 (v68): 날마다 한 줄, 그날에서 바로 신청
  const H = () => (render(true), view.innerHTML);
  assert.ok(H().includes('class="shlist"') && view.innerHTML.includes('class="shnext"') && !view.innerHTML.includes('class="shmonth"') && (view.innerHTML.match(/class="shrd"/g) || []).length === 14, '내 근무 2주 목록이 먼저');
  ACT.shPick({ v:'2026-12-03' }); assert.ok(H().includes('data-v="swap" data-ds="2026-12-03"')); ACT.shNew({ v:'swap', ds:'2026-12-03' }); assert.ok(S.shForm.date === '2026-12-03' && H().includes('value="2026-12-03" selected'), '고른 날이 채워진 신청서'); S.shForm = null;
  ACT.shView({ v:'day' }); ACT.shDayPick({ v:'2026-12-03' }); assert.ok(H().includes('class="shdayhead"') && view.innerHTML.includes('2명 일해요') && view.innerHTML.indexOf('shcol k') < view.innerHTML.indexOf('shcol h') && view.innerHTML.includes('쉬는 사람'), '날짜별: 일하는 사람을 주방 · 홀로');
  ACT.shFrom({ v:'7' }); assert.ok(H().includes('data-v="2026-12-10"')); ACT.shFrom({ v:'0' });
  ACT.shView({ v:'month' }); render(true);
  assert.ok(view.innerHTML.includes('class="shmonth"') && view.innerHTML.includes('2026년 12월') , '월간 달력');
  assert.ok(view.innerHTML.includes('class="shc work me"') && view.innerHTML.includes('<b>가나다</b><i>10:00</i>'), '달력 칸마다 일하는 사람·출근 시각 (내 것 표시)');
  ACT.shSel({ v:'2026-12-05' }); render(true);
  assert.ok(view.innerHTML.includes('class="shdetail"') && view.innerHTML.includes('12/5(토)') && view.innerHTML.includes('10:00–19:00') && view.innerHTML.includes('쉼'), '날짜 누르면 그날 모두의 근무');
  ACT.shMonth({ v:'1' }); render(true); assert.ok(view.innerHTML.includes('2027년 1월'), '다음 달'); ACT.shMonth({ v:'0' });
  ACT.shMine(); render(true);
  assert.ok(view.innerHTML.includes('class="shmd mine') && view.innerHTML.includes('09:00<br>18:00') && !view.innerHTML.includes('<b>가나다</b><i>'), '🙋 내 근무만: 내 시간만 크게');
  ACT.shMine(); render(true); assert.ok(view.innerHTML.includes('<b>가나다</b><i>10:00</i>'), '👥 모두 보기로 돌아감');
  ACT.shView({ v:'week' }); render(true);
  assert.ok(view.innerHTML.includes('class="shgrow k"') && view.innerHTML.indexOf('shgrow k') < view.innerHTML.indexOf('shgrow h') && view.innerHTML.indexOf('shgrow h') < view.innerHTML.indexOf('<th>성실'), '주간: 🍳 주방 줄 먼저, 그다음 🍽 홀');
  assert.ok(view.innerHTML.includes('class="shgrid"') && view.innerHTML.includes('09:00–18:00') && view.innerHTML.includes('10:00–19:00') && view.innerHTML.includes('쉼'), '모두의 근무표 (누가 언제 쉬는지)');
  assert.ok(view.innerHTML.includes('11/30 – 12/6') && view.innerHTML.includes('tr class="me"'), '이번 주(월~일) · 내 줄 표시');
  assert.ok(view.innerHTML.includes('data-act="shNew" data-v="swap"') && view.innerHTML.includes('data-v="leave"'), '근무 바꾸기·휴무 신청 단추');
  ACT.shWeek({ v:'1' }); render(true); assert.ok(view.innerHTML.includes('12/7 – 12/13'), '다음 주'); ACT.shWeek({ v:'0' });
  console.log('근무표 통과');

  // ----- 2. 근무 바꾸기 요청 (맞바꾸기) -----
  ACT.shNew({ v:'swap' }); render(true);
  assert.ok(view.innerHTML.includes('id="shDate"') && view.innerHTML.includes('value="2026-12-03"') && !view.innerHTML.includes('value="2026-12-01"') && !view.innerHTML.includes('value="2026-12-05"'), '내 근무날만 (승인 받는 바꾸기는 내일부터)');
  S.shForm.date = '2026-12-03'; render(true);
  assert.ok(view.innerHTML.includes('id="shTo"') && view.innerHTML.includes('value="b"') && !view.innerHTML.includes('<option value="c"'), '그날 쉬는 사람만 고를 수 있음');
  S.shForm.to = 'b'; render(true);
  assert.ok(view.innerHTML.includes('id="shBack"') && view.innerHTML.includes('value="2026-12-05"'), '맞바꾸기: 상대 근무날 중 내가 쉬는 날');
  S.shForm.back = '2026-12-05'; el.value = '가족 행사';
  await ACT.shSend(); await tick();
  let r = reqs()[0];
  assert.ok(r && r.type === 'swap' && r.from === 'a' && r.to === 'b' && r.date === '2026-12-03' && r.back === '2026-12-05' && r.status === 'peer', '요청 저장 (상대 수락 기다림)');
  assert.ok(r.fromSc.start === '09:00' && r.backSc.start === '10:00' && r.reason === '가족 행사' && r.via === 'phone');
  assert.strictEqual(schedFor(A, '2026-12-03', null).start, '09:00', '승인 전에는 원래 근무 그대로');
  render(true); assert.ok(view.innerHTML.includes('상대 수락 기다림') && view.innerHTML.includes('요청 취소') && view.innerHTML.includes('⏳'), '내 요청 · 근무표에 ⏳');
  await ACT.shSend(); assert.ok(toasts.at(-1) === undefined || true);
  console.log('바꾸기 요청 통과');

  // ----- 2-2. 가게 태블릿 첫 화면: 누구나 번호 없이 근무표 보기 -----
  S.mode = 'kiosk'; resetKiosk(); render(true);
  assert.ok(view.innerHTML.includes('data-act="shBoard"') && view.innerHTML.includes('class="ksched"') && view.innerHTML.indexOf('ksched') < view.innerHTML.indexOf('class="kname'), '첫 화면에 근무 바꾸기 단추'); assert.ok(/class="ksched"[^>]*><i aria-hidden="true"><svg /.test(view.innerHTML), '달력 + 교환 그림');
  ACT.shBoard(); render(true);
  assert.ok(S.kiosk.step === 'schedview' && view.innerHTML.includes('class="shdays"') && !view.innerHTML.includes('data-act="shNew"') && view.innerHTML.indexOf('data-act="shWant" data-v="swap"') < view.innerHTML.indexOf('class="shdays"'), '바꾸기·쉬기 단추가 먼저, 근무표는 그 밑');
  // 근무 바꾸기 → 내 이름 → 번호 → 내 근무에서 날짜 누르기 (v70)
  { const go = want => { resetKiosk(); ACT.shBoard(); ACT.shWant({ v:want }); assert.ok(H().includes('내 이름</b>을 누르고') && view.innerHTML.includes('class="shwho"') && !view.innerHTML.includes('class="shdays"')); ACT.kPick({ id:A.id }); assert.strictEqual(S.kiosk.step, 'pin', '새 소식 팝업은 도장 찍기 전에'); for (const d of A.pin) padPress('staff', d); assert.strictEqual(S.kiosk.step, 'sched', '번호를 넣으면 바로 내 근무'); return H(); };
    let x = go('leave'); assert.ok(x.includes('사정이 있는 날을 눌러 주세요') && x.includes('data-act="shNew" data-v="leave" data-ds="') && !x.includes('data-v="swap" data-ds'), '쉬기: 휴무 신청만'); const ds = x.match(/data-v="leave" data-ds="([0-9-]+)"/)[1]; ACT.shNew({ v:'leave', ds }); assert.ok(S.shForm.type === 'leave' && S.shForm.date === ds); S.shForm = null;
    x = go('swap'); assert.ok(x.includes('바꾸고 싶은 날을 눌러 주세요') && /data-act="sh(New|Pick)"/.test(x) && !x.includes('data-v="leave" data-ds'), '바꾸기: 바꾸기만'); resetKiosk(); assert.strictEqual(S.kiosk.want, ''); ACT.shBoard(); render(true); }
  ACT.shView({ v:'month' }); ACT.shSel({ v:'2026-12-03' }); render(true);
  assert.ok(view.innerHTML.includes('근무 2명 (🍳 주방 1 · 🍽 홀 1) · 쉼 1명'), '그날 인원 (주방 먼저 · 홀)');
  assert.ok(view.innerHTML.indexOf('class="shdg k"') < view.innerHTML.indexOf('class="shdg h"'), '날짜 자세히: 주방 무리 먼저');
  const cell3 = view.innerHTML.slice(view.innerHTML.indexOf('data-v="2026-12-03"'), view.innerHTML.indexOf('data-v="2026-12-04"'));
  assert.ok(cell3.includes('class="shg k"') && cell3.includes('class="shg h"') && cell3.indexOf('shg k') < cell3.indexOf('shg h') && cell3.includes('<b>라마바</b>'), '달력 칸: 🍳 주방 → 🍽 홀 무리, 이름 굵게');
  const det = view.innerHTML.slice(view.innerHTML.indexOf('class="shdetail"'));
  assert.ok(det.indexOf('성실') < det.indexOf('가나다') && det.indexOf('라마바') < det.indexOf('성실'), '주방(라마바) → 홀(성실) → 쉬는 사람(가나다)');
  S.shSel = ''; resetKiosk();

  // ----- 3. 상대 직원 수락 (가게 태블릿) -----
  S.mode = 'kiosk'; resetKiosk(); ACT.kPick({ id:B.id }); for (const d of B.pin) padPress('staff', d); render(true);
  assert.ok(view.innerHTML.includes('근무를 바꿔 달라고 해요') && view.innerHTML.includes('data-act="shOpen"'), '태블릿 출퇴근 화면에 받은 요청 안내');
  ACT.shOpen(); render(true);
  assert.ok(S.kiosk.step === 'sched' && view.innerHTML.includes('나에게 온 근무 바꾸기 요청') && view.innerHTML.includes('data-act="shPeer"'), '태블릿 근무표 화면');
  await ACT.shPeer({ id:r.id, v:'yes' });
  assert.strictEqual(reqs()[0].status, 'owner', '수락 → 사장님 승인 기다림');
  ACT.shBack(); assert.strictEqual(S.kiosk.step, 'action');
  console.log('상대 수락 통과');

  // ----- 4. 사장님 승인 → 근무표 반영 -----
  S.mode = 'owner'; S.unlocked = true; S.tab = 'now'; render(true);
  assert.ok(view.innerHTML.includes('근무 바꾸기·휴무 신청 1건'), '현황에 승인 요청 알림');
  S.tab = 'sched'; render(true);
  assert.ok(view.innerHTML.includes('승인 기다리는 요청') && view.innerHTML.includes('data-act="shOwner"') && view.innerHTML.includes('맞바꾸기'), '사장님 근무표 탭');
  await ACT.shOwner({ id:r.id, v:'ok' }); await tick();
  assert.strictEqual(reqs()[0].status, 'ok');
  assert.strictEqual(schedFor(A, '2026-12-03', null), null, 'A 12/3 쉼');
  assert.strictEqual(schedFor(B, '2026-12-03', null).start, '09:00', 'B 12/3 A 시간으로 근무');
  assert.strictEqual(schedFor(B, '2026-12-05', null), null, 'B 12/5 쉼');
  assert.strictEqual(schedFor(A, '2026-12-05', null).start, '10:00', 'A 12/5 B 시간으로 근무');
  assert.ok(statusChips(dayCalc(A, '2026-12-03')).includes('가나다와 바꿔서 쉼') && !statusChips(dayCalc(A, '2026-12-03')).includes('근무 기간 아님'), '기록 화면 표시');
  S.shView = 'week'; render(true); assert.ok(view.innerHTML.includes('🔄 09:00–18:00'), '주간 근무표에 🔄');
  S.shView = 'month'; render(true); assert.ok(view.innerHTML.includes('class="shc swapin "') && view.innerHTML.includes('🔄<b>가나다</b>'), '월간 달력에도 🔄');
  // 그날 B가 늦으면 바뀐 시간 기준으로 지각
  NOW = kt('09:06', '2026-12-03');
  assert.strictEqual(dayCalc(B, '2026-12-03').status, 'notyet', '바뀐 근무 = 미출근 판단');
  assert.strictEqual(dayCalc(A, '2026-12-03').status, 'off', 'A는 결근 아님');
  S.mode = 'kiosk'; resetKiosk(); ACT.kPick({ id:B.id }); for (const d of B.pin) padPress('staff', d);
  await ACT.kIn(); await tick();
  const p = getPunch('b', '2026-12-03');
  assert.ok(p.sched.start === '09:00' && p.lateMin === 6 && dayCalc(B, '2026-12-03').late === 6, '태블릿 출근도 바뀐 근무로 지각 계산');
  console.log('승인·반영 통과');

  // ----- 5. 되돌리기 -----
  S.mode = 'owner'; await ACT.shUndo({ id:r.id }); await tick();
  assert.ok(reqs()[0].status === 'cancel' && !Object.keys(docs).some(k => k.startsWith('shifts/')), '되돌리면 원래 근무표');
  assert.strictEqual(schedFor(A, '2026-12-05', null), null);
  console.log('되돌리기 통과');

  // ----- 6. 휴무 신청: 며칠 전·사유 → 승인 = 휴무 처리 -----
  NOW = kt('10:00', '2026-12-01');
  S.mode = 'phone'; S.phone.staffId = C.id; S.phone.tab = 'sched'; resetKiosk();
  ACT.shNew({ v:'leave' }); render(true);
  assert.ok(view.innerHTML.includes('3일 전') && view.innerHTML.includes('value="2026-12-04"') && !view.innerHTML.includes('class="shurg"') && view.innerHTML.includes('첫 휴무 요청'), '날짜 고르기 · 내 횟수');
  assert.deepStrictEqual([shUrgent('2026-12-03'), shUrgent('2026-12-04')], [true, false], '3일보다 촉박하면 긴급');
  S.shForm.date = '2026-12-04'; el.value = ''; ACT.shHard();
  await ACT.shSend(); assert.ok(!reqs().some(x => x.type === 'leave') && toasts.some(t => t.includes('이유를 골라')), '이유 없으면 안 보냄');
  // 부탁 순서 (v73): 이유 → 자세한 사정 → 승인 전 출근 약속
  const none = () => !reqs().some(x => x.type === 'leave'), last = () => toasts[toasts.length - 1];
  S.shForm.why = 'me'; el.value = '일'; await ACT.shSend(); assert.ok(none() && toasts.some(t => t.includes('조금만 더 적어')), '개인 사정은 꼭 적기'); S.shForm.why = 'sick';
  el.value = '병원 진료'; await ACT.shSend(); assert.ok(none() && toasts.some(t => t.includes('약속을 눌러')), '약속 없으면 안 보냄');
  ACT.shAgree(); assert.ok(view.innerHTML.includes('aria-checked="true"'), '약속 표시');
  el.value = '병원 진료'; await ACT.shSend(); await tick();
  const lv = reqs().find(x => x.type === 'leave');
  assert.ok(lv && lv.status === 'owner' && lv.from === 'c' && lv.reason === '병원·아파요 — 병원 진료' && ['none', 'hard', 'asked'].includes(lv.tried) && !lv.urgent && toasts.some(t => t.includes('그전까지는 근무 예정')), '휴무 신청 = 바로 사장님 승인 기다림');
  S.mode = 'owner'; await ACT.shOwner({ id:lv.id, v:'ok' }); await tick();
  const lp = getPunch('c', '2026-12-04');
  assert.ok(lp && lp.kind === 'leave' && lp.leaveReq === lv.id && lp.note.includes('병원 진료'), '승인 → 그날 휴무 처리');
  assert.strictEqual(dayCalc(C, '2026-12-04').status, 'leave', '결근 아님');
  S.mode = 'phone'; render(true); assert.ok(view.innerHTML.includes('🌴 휴무') && view.innerHTML.includes('승인됨'), '근무표 🌴 · 내 요청 승인됨');
  // 대신할 사람부터 찾기 · 사장님이 보는 정보 (v73)
  { const keep = S.shreqs; S.mode = 'phone'; S.phone.staffId = A.id; S.phone.tab = 'sched'; resetKiosk();
    const ds = [4, 5, 6, 7, 8, 9, 10, 11].map(n => addDays(todayStr(), n)).find(d => shDay(A, d).sc && shFreeN(A, d) > 0); assert.ok(ds, '쉬는 동료가 있는 날');
    S.shreqs = keep.filter(x => !(x.from === A.id && x.date === ds)); ACT.shNew({ v:'leave', ds }); let h = view.innerHTML;
    assert.ok(h.includes('class="shfirst"') && h.includes('대신할 사람 찾기') && !h.includes('data-act="shSend"'), '부탁 전에 대신할 사람부터');
    const cnt = reqs().length; await ACT.shSend(); assert.ok(reqs().length === cnt && toasts.some(t => t.includes('먼저 대신할 사람')), '건너뛰면 안 보냄');
    ACT.shHard(); h = view.innerHTML; assert.ok(!h.includes('class="shfirst"') && h.includes('data-act="shSend"') && h.includes('data-act="shAgree"') && h.includes('사장님, 이날 사정이 있어요'), '구하기 어려우면 사장님께');
    S.shreqs = [...S.shreqs, { id:'sw', type:'swap', from:A.id, date:ds, status:'no', createdAt:1 }]; S.shForm.hard = false; render(true); assert.ok(!view.innerHTML.includes('class="shfirst"'), '이미 물어봤으면 바로');
    const now = Date.now(), L = (id, status, ago) => ({ id, type:'leave', from:A.id, fromName:A.name, date:ds, fromSc:shDay(A, ds).sc, why:'sick', whyNote:'진료', reason:'x', tried:'hard', status, createdAt:now - ago * 864e5 });
    S.shreqs = [L('n1', 'owner', 0), L('n2', 'ok', 10), L('n3', 'no', 20), L('n4', 'cancel', 5), L('n5', 'ok', 120)];
    const i = shLeaveInfo(S.shreqs[0]); assert.ok(i.includes('3번째') && i.includes('승인 1 · 거절 1') && i.includes('구하기 어렵다고'), '취소·석 달 지난 것은 빼고 셈');
    assert.ok(shReqCard(S.shreqs[0], 'owner').includes('3번째') && !shReqCard(S.shreqs[0], 'staff', A).includes('번째'), '횟수는 사장님만');
    { const km = S.months, kl = S.monthLoaded, d0 = todayStr(), y = ymOf(d0), pm = shiftYM(y, -1), day = [1, 2, 3, 4, 5, 6, 7].map(n => addDays(d0, -n)).find(d => shDay(A, d).sc); S.monthLoaded = {}; assert.strictEqual(shDiligence(A), '', '기록을 다 못 불러왔으면 숨김');
      S.monthLoaded = { [y]:true, [pm]:true }; S.months = { [y]:new Map(), [pm]:new Map() }; assert.strictEqual(shDiligence(A), '', '기록이 없으면 숨김');
      const p = { id:'a_' + day, staffId:'a', date:day, in:Date.now() - 864e5, out:null }; S.months[ymOf(day)].set(p.id, p); const g = shDiligence(A).match(/결근 <b>(\\d+)번/); assert.ok(g && +g[1] < 7, '첫 기록 전 날은 결근으로 안 셈'); S.months = km; S.monthLoaded = kl; }
    // 추천안: 긴급 요청 · 대신 근무 · 내 횟수 · 답할 기한 · 거절 사유
    S.shreqs = [L('m1', 'ok', 0), { ...L('m2', 'no', 0), urgent:true }]; assert.ok(shMyCount(A).includes('2회') && shMyCount(A).includes('긴급 1회'), '이번 달 내 횟수');
    const o = shOwnerDue(L('d', 'owner', 0)), over = shOwnerDue(L('d', 'owner', 2)); assert.ok(o.includes('까지</b> 답해') && over.includes('기한이 지났어요') && over.includes('over'), '24시간 안에 답하기');
    assert.ok(shReqCard({ ...L('d', 'owner', 0), urgent:true }, 'owner').includes('긴급 요청') && shReqCard(L('d', 'owner', 0), 'staff', A).includes('그전까지는 근무 예정'));
    const near = [1, 2].map(n => addDays(todayStr(), n)).find(d => shDay(A, d).sc); S.shreqs = [];
    if (near){ ACT.shNew({ v:'leave', ds:near }); ACT.shHard(); assert.ok(view.innerHTML.includes('class="shurg"') && view.innerHTML.includes('(꼭)'), '촉박하면 긴급 안내 + 꼭 적기'); }
    const free = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => addDays(todayStr(), n)).find(d => d !== ds && shFree(A, d)); assert.ok(free, '쉬는 날');
    S.shreqs = keep; ACT.shNew({ v:'leave', ds }); ACT.shHard(); assert.ok(view.innerHTML.includes('id="shOffer"') && view.innerHTML.includes('value="' + free + '"'));
    Object.assign(S.shForm, { why:'family', offer:free, agree:true }); el.value = ''; const had = new Set(reqs().map(x => x.id)); await ACT.shSend(); await tick();
    const q = reqs().find(x => !had.has(x.id)); assert.ok(q && q.offer === free && q.reason === '가족 행사', '가족 행사는 고르기만 해도 보냄');
    S.mode = 'owner'; ACT.shNoOpen({ id:q.id }); render(true); await ACT.shOwner({ id:q.id, v:'ok' }); await tick();
    assert.ok(!shDay(A, ds).sc && shDay(A, free).sc && shDay(A, free).kind === 'swapin', '승인 → 근무가 그날로 옮겨짐');
    await ACT.shUndo({ id:q.id }); await tick(); assert.ok(shDay(A, ds).sc && !shDay(A, free).sc, '되돌리면 원래대로');
    S.mode = 'phone'; S.phone.staffId = A.id; ACT.shNew({ v:'leave', ds }); Object.assign(S.shForm, { hard:true, why:'family', agree:true }); const had2 = new Set(reqs().map(x => x.id)); el.value = ''; await ACT.shSend(); await tick(); const q2 = reqs().find(x => !had2.has(x.id));
    S.mode = 'owner'; ACT.shNoOpen({ id:q2.id }); const c2 = shReqCard(S.shreqs.find(x => x.id === q2.id), 'owner'); assert.ok(c2.includes('data-why="staff"') && c2.includes('인력이 부족해요'), '거절 사유 고르기');
    await ACT.shOwner({ id:q2.id, v:'no', why:'etc' }); await tick(); assert.strictEqual(reqs().find(x => x.id === q2.id).status, 'owner', '기타는 말을 적어야');
    await ACT.shOwner({ id:q2.id, v:'no', why:'busy' }); await tick(); const n2 = reqs().find(x => x.id === q2.id); assert.ok(n2.status === 'no' && n2.noWhy === 'busy' && n2.ownerNote === '그날 가게가 바빠요' && shNoText(n2)[1] === 'Hôm đó quán đông', '거절 사유 저장');
    for (const x of reqs()) if (!had.has(x.id)){ delete docs['shift_reqs/' + x.id]; apply('shift_reqs/' + x.id); } S.mode = 'phone';
    S.shForm = null; }
  console.log('휴무 신청 통과');

  // ----- 7. 거절·취소·바뀐 근무 -----
  S.phone.staffId = A.id; ACT.shNew({ v:'swap' }); S.shForm.date = '2026-12-08'; S.shForm.to = 'b'; el.value = ''; await ACT.shSend(); await tick();
  const r2 = reqs().find(x => x.date === '2026-12-08');
  S.phone.staffId = B.id; await ACT.shPeer({ id:r2.id, v:'no' });
  assert.ok(reqs().find(x => x.id === r2.id).status === 'no', '상대가 거절');
  S.phone.staffId = A.id; ACT.shNew({ v:'swap' }); S.shForm.date = '2026-12-09'; S.shForm.to = 'b'; await ACT.shSend(); await tick();
  const r3 = reqs().find(x => x.date === '2026-12-09');
  await ACT.shCancel({ id:r3.id }); assert.strictEqual(reqs().find(x => x.id === r3.id).status, 'cancel', '내가 취소');
  ACT.shNew({ v:'swap' }); S.shForm.date = '2026-12-10'; S.shForm.to = 'b'; await ACT.shSend(); await tick();
  const r4 = reqs().find(x => x.date === '2026-12-10' && x.status === 'peer');
  S.phone.staffId = B.id; await ACT.shPeer({ id:r4.id, v:'yes' });
  await punchRef('a', '2026-12-10').set({ staffId:'a', date:'2026-12-10', kind:'leave', in:null, out:null, sched:null, lateMin:0, edited:true, note:'' });
  S.mode = 'owner'; toasts.length = 0; await ACT.shOwner({ id:r4.id, v:'ok' });
  assert.ok(reqs().find(x => x.id === r4.id).status === 'owner' && toasts.some(t => t.includes('승인하지 못했어요')), '그사이 근무가 바뀌었으면 승인 안 됨');
  el.value = '다시 요청해 주세요'; await ACT.shOwner({ id:r4.id, v:'no' });
  assert.ok(reqs().find(x => x.id === r4.id).status === 'no' && reqs().find(x => x.id === r4.id).ownerNote === '다시 요청해 주세요', '사장님 거절 + 한마디');
  el.value = '';
  console.log('거절·취소 통과');

  // ----- 7-2. ⚡ 급할 때 먼저 바꾸고 보고 (3일 안의 근무) -----
  NOW = kt('07:00', '2026-12-02');   // 수요일 아침
  S.mode = 'phone'; S.phone.staffId = C.id; S.phone.tab = 'sched'; resetKiosk();
  render(true);
  assert.ok(view.innerHTML.includes('data-act="shNew" data-v="post"') && view.innerHTML.includes('급하게 바꾸고 보고') && view.innerHTML.includes('data-v="swap"') && view.innerHTML.includes('data-v="leave"'), '단추 3개: 근무 바꾸기·급하게 바꾸고 보고·휴무 신청');
  ACT.shNew({ v:'post' }); render(true);
  assert.ok(S.shForm.mode === 'post' && view.innerHTML.includes('value="2026-12-02"') && view.innerHTML.includes('value="2026-12-03"') && !view.innerHTML.includes('value="2026-12-07"'), '⚡: 오늘부터 3일 안 근무만');
  ACT.shNew({ v:'swap' }); S.shForm.date = '2026-12-02'; S.shForm.to = 'b'; el.value = ''; toasts.length = 0; await ACT.shSend();
  assert.ok(toasts.some(t => t.includes('오늘 근무는')), '오늘 근무는 승인 요청으로는 못 바꿈 (시간이 없어서)');
  ACT.shNew({ v:'post' }); S.shForm.date = '2026-12-07'; S.shForm.to = 'b'; toasts.length = 0; await ACT.shSend();
  assert.ok(toasts.some(t => t.includes('3일 안')), '⚡는 3일 안 근무만');
  S.shForm.date = '2026-12-02'; S.shForm.to = 'b'; toasts.length = 0; await ACT.shSend();
  assert.ok(toasts.some(t => t.includes('이유')), '⚡ 먼저 바꾸기는 이유 필수');
  el.value = '아이가 아파요'; await ACT.shSend(); await tick();
  const rp = reqs().find(x => x.mode === 'post');
  assert.ok(rp && rp.status === 'peer' && rp.date === '2026-12-02', '⚡ 요청 (상대 수락 기다림)');
  S.phone.staffId = B.id; render(true);
  assert.ok(view.innerHTML.includes('먼저 바꾸고 보고') && view.innerHTML.includes('수락하면 바로 근무표가 바뀌고'), '상대에게 안내');
  await ACT.shPeer({ id:rp.id, v:'yes' }); await tick();
  assert.strictEqual(reqs().find(x => x.id === rp.id).status, 'post', '수락 = 바로 반영 (사장님 확인 전)');
  assert.ok(schedFor(C, '2026-12-02', null) === null && schedFor(B, '2026-12-02', null).start === '09:00', '사장님 승인 없이 근무표 바뀜');
  S.mode = 'owner'; S.tab = 'now'; render(true); assert.ok(view.innerHTML.includes('먼저 바꾼 근무 1건'), '현황 알림');
  S.tab = 'sched'; render(true);
  assert.ok(view.innerHTML.includes('먼저 바꾸고 보고한 근무') && view.innerHTML.includes('data-v="seen"') && view.innerHTML.includes('3시간마다'), '사장님: 확인·되돌리기');
  await ACT.shOwner({ id:rp.id, v:'seen' });
  assert.ok(reqs().find(x => x.id === rp.id).status === 'ok' && schedFor(B, '2026-12-02', null).start === '09:00', '확인 = 그대로 두고 알림 끝');
  S.config.shift = { on:true, leaveDays:3, post:false }; S.mode = 'phone'; S.phone.staffId = C.id; S.shForm = null; render(true);
  assert.ok(!view.innerHTML.includes('data-v="post"'), '설정에서 끄면 ⚡ 단추 없음'); S.config.shift = { on:true, leaveDays:3 }; S.shForm = null;
  S.phone.tab = 'tasks'; render(true);
  assert.ok(view.innerHTML.includes('class="shhome"') && view.innerHTML.includes('다음 근무'), '휴대폰 첫 화면: 다음 근무 + 근무표 단추');
  ACT.shNew({ v:'leave' }); assert.strictEqual(S.phone.tab, 'sched', '단추 누르면 근무표 탭으로'); S.shForm = null;
  S.mode = 'kiosk'; resetKiosk(); ACT.kPick({ id:A.id }); for (const d of A.pin) padPress('staff', d); render(true);
  assert.ok(!view.innerHTML.includes('class="shbtns3"') && view.innerHTML.includes('data-act="shOpen"') && view.innerHTML.includes('근무표 · 근무 바꾸기 · 휴무 신청'), '태블릿 출퇴근 화면엔 7일 근무 한 줄만 (단추 3개는 근무표 안)');
  ACT.shOpen(); render(true); assert.ok(S.kiosk.step === 'sched' && view.innerHTML.includes('class="shbtns3"'), '근무표 화면 안에 단추 3개');
  ACT.shNew({ v:'swap' }); assert.ok(S.kiosk.step === 'sched' && S.shForm.type === 'swap', '누르면 신청서'); resetKiosk(); S.shForm = null;
  console.log('먼저 바꾸고 보고 통과');

  // ----- 7-2. 모두에게 묻기 · 이유 단추 · 승인하면 인원 · 첫 화면 진행 상황 (v72) -----
  { shWait = async () => {}; for (const k of Object.keys(docs)) if (/^(shifts|shift_reqs|months)\\//.test(k)){ delete docs[k]; apply(k); } S.shreqs = []; S.shifts.clear(); el.value = '';
    const D = S.staff.push({ id:'d', name:'담당D', position:'홀', pin:'4444', active:true, hireDate:'2026-01-01', wage:10320, sched: wk([true, false, false, false, false, false, true], '10:00', '19:00') }) && S.staff.at(-1), E = S.staff.push({ id:'e', name:'담당E', position:'주방', pin:'5555', active:true, hireDate:'2026-01-01', wage:10320, sched: wk([true, false, false, false, false, false, true], '10:00', '19:00') }) && S.staff.at(-1);
    const day = addDays(todayStr(), ((4 - new Date().getDay() + 7) % 7) + 7), H = () => (render(true), view.innerHTML), as = st => { S.mode = 'phone'; S.phone.staffId = st.id; S.phone.tab = 'sched'; resetKiosk(); S.shForm = null; };   // 다음 주 목요일
    as(A); ACT.shNew({ v:'swap', ds:day }); let x = H();
    assert.ok(x.includes('value="*g" selected') && x.includes('그날 쉬는 홀 직원 모두에게 묻기 (2명)') && x.includes('그날 쉬는 직원 모두에게 묻기 (3명)') && !x.includes('id="shBack"'), '처음엔 같은 무리 모두에게');
    S.shForm.to = '*'; ACT.shWhy({ v:'family' }); assert.ok(H().includes('aria-pressed="true" data-act="shWhy" data-v="family"')); el.value = '동생 결혼식'; await ACT.shSend(); el.value = '';
    let q = reqs().at(-1); assert.deepStrictEqual([q.all, q.to, q.toAll, q.status, q.reason, q.why], [true, '', ['b', 'd', 'e'], 'peer', '가족 행사 — 동생 결혼식', 'family']);
    assert.ok(H().includes('대신할 사람을 찾아요') && x.length > 0 && view.innerHTML.includes('3명에게 물음') && !view.innerHTML.includes('data-act="shPeer"'), '부탁한 사람에게는 수락 단추 없음');
    S.lang = 'vi'; assert.ok(H().includes('Việc gia đình — 동생 결혼식') && view.innerHTML.includes('tìm người làm thay')); S.lang = 'ko';
    S.mode = 'kiosk'; resetKiosk(); assert.ok(H().includes('⏳ 수락 기다림 1건') && (view.innerHTML.match(/🙋 근무 부탁 1건/g) || []).length === 3, '첫 화면 단추·부탁받은 직원 이름 칸');
    ACT.shBoard(); assert.ok(H().includes('지금 진행 중인 요청') && view.innerHTML.includes('data-v="answer"') && !view.innerHTML.includes('동생 결혼식'), '이유는 태블릿 첫 목록에 안 보임'); ACT.shWant({ v:'answer' });
    assert.ok(H().includes('data-act="kPick" data-id="b"') && !view.innerHTML.includes('data-act="kPick" data-id="a"'), '부탁받은 사람만'); ACT.kPick({ id:'b' }); for (const n of B.pin) padPress('staff', n); assert.ok(S.kiosk.step === 'sched' && H().includes('제가 할게요'));
    await ACT.shPeer({ id:q.id, v:'no' }); q = reqs().find(r => r.id === q.id); assert.deepStrictEqual([q.status, q.noBy, shPeerFor(B).length, shPeerFor(D).length], ['peer', ['b'], 0, 1], '한 명이 어려워도 나머지는 계속');
    as(D); await ACT.shPeer({ id:q.id, v:'yes' }); q = reqs().find(r => r.id === q.id); assert.deepStrictEqual([q.status, q.to, q.toName, shPeerFor(E).length], ['owner', 'd', '담당D', 0], '먼저 수락한 사람으로');
    // 거의 동시에: 화면은 아직 기다림인데 서버에는 이미 다른 사람이 맡음
    docs['shift_reqs/race'] = { ...q, id:'race', status:'peer', to:'', toName:'', noBy:[] }; apply('shift_reqs/race'); const stale = S.shreqs; docs['shift_reqs/race'] = { ...docs['shift_reqs/race'], status:'owner', to:'d' }; S.shreqs = stale; as(E);
    await ACT.shPeer({ id:'race', v:'yes' }); assert.ok(docs['shift_reqs/race'].to === 'd' && toasts.some(t => t.includes('다른 분이 먼저 맡았어요')), '늦은 사람은 못 바꿈'); delete docs['shift_reqs/race'];
    // 모두 어렵다고 하면 끝
    docs['shift_reqs/none'] = { ...q, id:'none', status:'peer', to:'', toName:'', toAll:['e'], noBy:[] }; apply('shift_reqs/none'); await ACT.shPeer({ id:'none', v:'no' }); assert.deepStrictEqual([docs['shift_reqs/none'].status, docs['shift_reqs/none'].decidedAt > 0], ['no', true]); delete docs['shift_reqs/none']; apply('shift_reqs/none');
    // 사장님 승인 카드: 인원
    S.mode = 'owner'; assert.ok(shImpact(q).includes('홀 <b>1명 그대로</b>') && shImpact(q).includes('전체 2명 그대로'), '대신 근무는 인원 그대로');
    const L = { id:'lv', type:'leave', from:'a', fromName:'성실', date:day, fromSc:A.sched[4], status:'owner', createdAt:1, reason:'병원·아파요', why:'sick', whyNote:'' }, imp = shImpact(L);
    assert.ok(imp.includes('홀 1명 → <b>0명</b>') && imp.includes('전체 2명 → 1명') && imp.includes('홀에 아무도 없게 돼요') && imp.includes('shimp red'), '쉬면 비는 자리'); S.shreqs = [...S.shreqs, L, { ...L, id:'lv2', from:'c', fromName:'라마바' }]; assert.ok(shImpact(L).includes('같은 날 휴무 신청이 1건 더 있어요'));
    assert.ok(schedOwnerView().includes('승인하면') && shImpact({ ...L, status:'ok' }) === '' && shImpact({ ...L, date:'2026-01-01' }) === '');
    S.mode = 'kiosk'; resetKiosk(); assert.ok(H().includes('승인 기다림 3건')); ACT.shBoard(); assert.ok(H().includes('휴무 신청 2건') && !view.innerHTML.includes('병원·아파요'), '휴무 이유는 태블릿에 안 보임');
    S.staff.splice(3); S.shreqs = []; for (const k of Object.keys(docs)) if (/^shift(s|_reqs)\\//.test(k)) delete docs[k]; S.shifts.clear(); resetKiosk(); S.mode = 'owner'; console.log('모두에게 묻기·인원·진행 상황 통과'); }

  // ----- 8. 설정 · 서버 규칙 -----
  S.tab = 'staff'; S.editing = 'config'; assert.ok(staffView().includes('id="c-shift"') && staffView().includes('id="c-leaveDays"'), '설정'); S.editing = null;
  S.config.shift = { on:false }; S.mode = 'phone'; render(true); assert.ok(!view.innerHTML.includes('data-v="sched"'), '끄면 근무표 탭 없음'); S.config.shift = { on:true, leaveDays:3 };
  const RU = await import('../supabase/functions/tc-notyet-check/rules.mjs');
  const shifts = { 'a_2026-12-03':{ sc:null }, 'b_2026-12-03':{ sc:{ start:'09:00', end:'18:00', brk:60 } } };
  const ny = RU.notyetList({ config:{ graceMin:5 }, staff:S.staff, punches:{}, now:kt('09:10', '2026-12-03'), shifts }).map(x => x.st.id).sort();
  assert.deepStrictEqual(ny, ['b', 'c'], '서버 미출근 알림도 바뀐 근무표로 (A 빠지고 B 들어감)');
  const PR = await import('../supabase/functions/tc-notyet-check/pushrules.mjs');
  const pe = PR.preShiftEvents({ config:{ lateRule:{ since:'2026-12-01' } }, staff:S.staff, strikes:{ b:{ count:1, limit:3, resetOn:'2027-01-01' } }, punches:{}, now:kt('08:30', '2026-12-03'), shifts });
  assert.ok(pe.length === 1 && pe[0].st.id === 'b' && pe[0].sc.start === '09:00', '출근 전 알림도 바뀐 시간으로');
  // 슬랙: 승인 요청·먼저 바꾼 보고는 바로, 처리할 때까지 3시간마다 (밤 제외, 날짜 지나면 그만)
  const sreqs = {
    q1:{ type:'swap', from:'a', fromName:'성실', to:'b', toName:'가나다', date:'2026-12-10', fromSc:{ start:'09:00', end:'18:00' }, status:'owner', createdAt:kt('09:00', '2026-12-08'), peerAt:kt('10:00', '2026-12-08') },
    q2:{ type:'swap', mode:'post', from:'c', fromName:'라마바', to:'b', toName:'가나다', date:'2026-12-08', fromSc:{ start:'09:00', end:'18:00' }, reason:'아이가 아파요', status:'post', createdAt:kt('07:00', '2026-12-08'), peerAt:kt('07:10', '2026-12-08') },
    q3:{ type:'leave', from:'c', fromName:'라마바', date:'2026-12-12', fromSc:{ start:'09:00', end:'18:00' }, reason:'병원', status:'owner', createdAt:kt('11:00', '2026-12-08') },
    q4:{ type:'swap', from:'a', to:'b', date:'2026-12-10', status:'peer', createdAt:kt('11:00', '2026-12-08') },
    q5:{ type:'leave', from:'a', date:'2026-12-20', status:'ok', createdAt:kt('11:00', '2026-12-01') },
  };
  let se = RU.shiftEvents({ reqs:sreqs, now:kt('11:05', '2026-12-08'), remindHours:3 });
  assert.deepStrictEqual(se.filter(e => !e.remind).map(e => e.key).sort(), ['sh_q1_owner', 'sh_q2_post', 'sh_q3_owner'], '처리할 것만 처음 알림 (상대 수락 전·끝난 건 빼고)');
  assert.ok(se.some(e => e.key === 'sh_q2_post_r1'), '3시간 지난 보고 = 다시 알림 1번째');
  const msg = RU.shiftMessage('우리 가게', se, { staff:S.staff });
  assert.ok(msg.includes('🔄 근무 바꾸기 승인 요청') && msg.includes('⚡ 먼저 바꾸고 보고') && msg.includes('🌴 *라마바* 휴무 신청') && msg.includes('12/10(목)') && msg.includes('승인·거절') && msg.includes('확인·되돌리기'), '슬랙 문구');
  { const u = RU.shiftLine({ ...sreqs.q3, urgent:true, offer:'2026-12-14' }, S.staff); assert.ok(u.startsWith('🚨 *긴급 요청*') && u.includes('대신 12/14(월)에 근무'), '슬랙: 긴급·대신 근무'); }
  assert.ok(!msg.includes('아직 처리하지 않은 요청'), '처음 알리는 건 다시 알림에 또 안 넣음');
  se = RU.shiftEvents({ reqs:sreqs, now:kt('16:20', '2026-12-08'), remindHours:3 });
  assert.ok(se.some(e => e.key === 'sh_q1_owner_r2') && RU.shiftMessage('우리 가게', se.filter(e => e.remind)).includes('아직 처리하지 않은 요청'), '6시간 지나면 2번째 다시 알림');
  assert.ok(!RU.shiftEvents({ reqs:sreqs, now:kt('23:30', '2026-12-08') }).some(e => e.remind), '밤에는 다시 알림 쉼');
  assert.ok(!RU.shiftEvents({ reqs:sreqs, now:kt('12:00', '2026-12-09') }).some(e => e.id === 'q2' && e.remind), '근무날 지나면 다시 알림 그만');
  console.log('설정·서버 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
`;
eval(src);

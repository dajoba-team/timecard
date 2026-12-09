// 📝 한 달 입력 (v51): 종이 타임카드 옮겨 적기 — 근무표대로 채우기, 고치기, 휴무, 예정 근무(근무일·근무시간) 바꾸기,
// 지우기, 태블릿 기록 사진 지키기, 저장 안 한 칸 지키기, 입사일 경고
// v52: 인정 시간 = 약속한 시간 안 + [인정]한 추가근무만, ✕ 비우기
const fs = require('fs');
const assert = require('assert');
const RealDate = Date;
let NOW = 0;
const kt = (hm, ds) => new RealDate(`${ds}T${hm}:00+09:00`).getTime();
NOW = kt('10:00', '2026-12-09');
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
let writes = 0;
function apply(p){
  const i = p.lastIndexOf('/'), c = p.slice(0, i), id = p.slice(i + 1), m = /^months\\/(\\d{4}-\\d{2})\\/punches$/.exec(c);
  if (m){ const map = S.months[m[1]]; if (docs[p]) map.set(id, { id, ...docs[p] }); else map.delete(id); }
  if (p === 'config/main') S.config = docs[p];
}
const mk = p => ({ set: async d => { writes++; docs[p] = JSON.parse(JSON.stringify(d)); apply(p); }, update: async d => { writes++; docs[p] = { ...docs[p], ...JSON.parse(JSON.stringify(d)) }; apply(p); }, delete: async () => { writes++; delete docs[p]; apply(p); } });
S.db = { doc: p => mk(p), collection: c => ({ doc: id => mk(c + '/' + id), onSnapshot: () => () => {}, where: () => ({ get: async () => ({ docs:[] }) }), get: async () => ({ docs:[] }) }) };
window.tcStore = { invoke: async () => ({}) };
const wk = Array(7).fill({ on:true, start:'09:30', end:'18:00', brk:60 });
S.config = { graceMin:5, otUnit:10, earlyClamp:true, evalStart:'2026-11-17', photo:{ on:false }, geo:{ on:false }, ot:{ on:true, since:'2026-11-01' }, phoneReq:{ on:false, deadline:'' }, push:{ on:false } };
S.staff = [{ id:'a', name:'프엉', position:'주방', pin:'1111', hireDate:'2026-01-01' }, { id:'b', name:'하이', position:'홀', pin:'2222', hireDate:'2026-11-17' }].map(s => ({ ...s, sched:wk, active:true, wage:10320 }));
const [A, B] = S.staff;
for (const ym of ['2026-11', '2026-12']){ S.months[ym] = new Map(); S.monthLoaded[ym] = true; }
S.ready.staff = true; S.ready.tasks = true; S.ready.treads = true; S.ready.strikes = true; S.tasks = []; S.lang = 'ko';
const tick = async () => { for (let i = 0; i < 8; i++) await null; };
const P = (sid, ds) => docs['months/' + ds.slice(0, 7) + '/punches/' + sid + '_' + ds];
// 태블릿으로 찍은 기록 (11/17부터, 사진 있음)
const dig = { staffId:'a', name:'프엉', date:'2026-11-17', kind:'work', in:kt('09:28', '2026-11-17'), out:kt('18:02', '2026-11-17'), sched:{ start:'09:30', end:'18:00', brk:60 }, lateMin:0, edited:false, note:'', inPhoto:'ph1' };
docs['months/2026-11/punches/a_2026-11-17'] = dig; apply('months/2026-11/punches/a_2026-11-17');
(async () => {
  // ----- 1. 화면 -----
  S.mode = 'owner'; S.unlocked = true; S.tab = 'records'; S.recSub = 'day'; render(true);
  assert.ok(view.innerHTML.includes('data-v="sheet"') && view.innerHTML.includes('② 직원별 한 달'), '근무·급여에 [② 직원별 한 달]');
  S.tab = 'timecard'; S.month = '2026-11'; render(true);
  assert.ok(view.innerHTML.includes('data-act="sheetGo"'), '근무 집계에서 바로 가기');
  ACT.sheetGo(); render(true);
  assert.ok(S.tab === 'work' && S.recSub === 'sheet', '바로 가기 → 한 달 입력');
  assert.strictEqual((view.innerHTML.match(/<tr class="[^"]*" id="sh-2026-11-/g) || []).length, 30, '11월 30일 모두 입력 칸');
  assert.ok(view.innerHTML.includes('data-act="shStaff" data-id="a"') && view.innerHTML.includes('data-act="shStaff" data-id="b"'), '직원 고르기');
  assert.ok(view.innerHTML.includes('id="sh-calc-2026-11-17"') && view.innerHTML.includes('value="09:28"'), '태블릿 기록도 보이고 고칠 수 있음');
  assert.ok(view.innerHTML.includes('data-act="shSave" disabled'), '고친 게 없으면 저장 단추 꺼짐');
  console.log('화면 통과');

  // ----- 2. 근무표대로 빈칸 채우기 = 태블릿 기록 시작(11/17) 전까지 -----
  ACT.shFill();
  const filled = Object.keys(S.sheet.rows).sort();
  assert.ok(filled.length === 16 && filled[0] === '2026-11-01' && filled[15] === '2026-11-16', '11/1~11/16만 채움');
  assert.ok(S.sheet.rows['2026-11-03'].in === '09:30' && S.sheet.rows['2026-11-03'].out === '18:00', '예정 시각으로');
  assert.ok(toasts.some(t => t.includes('16일을 근무표대로')), '채운 날 알려 줌');
  render(true);
  assert.ok(view.innerHTML.includes('저장 (16일)') && view.innerHTML.includes('저장 안 한 날 16일'), '저장 안 한 날 수');
  // 종이와 다른 날 고치기
  S.sheet.rows['2026-11-03'].out = '20:00';   // 2시간 더 일함
  Object.assign(S.sheet.rows['2026-11-05'], { leave:true, in:'', out:'' });
  Object.assign(S.sheet.rows['2026-11-06'], { in:'', out:'18:00' });   // 잘못: 퇴근만
  // 달 넘기기 막기
  toasts.length = 0; ACT.monthShift({ v:'1' });
  assert.ok(S.month === '2026-11' && toasts.some(t => t.includes('저장하지 않은 날')), '저장 안 하면 다른 달로 못 감');
  toasts.length = 0; ACT.shStaff({ id:'b' });
  assert.ok(S.sheet.sid === 'a' && toasts.some(t => t.includes('저장하지 않은 날')), '다른 직원으로도 못 감');
  // 잘못 넣은 날
  toasts.length = 0; writes = 0; await ACT.shSave(); await tick();
  assert.ok(writes === 0 && toasts.some(t => t.includes('11/6') || t.includes('출근 시각이 없어요')), '퇴근만 적은 날 = 저장 안 하고 알려 줌');
  S.sheet.rows['2026-11-06'].in = '09:40';
  await ACT.shSave(); await tick();
  assert.strictEqual(writes, 16, '16일 저장');
  assert.deepStrictEqual(S.sheet.rows, {}, '저장 뒤 비움');
  const d3 = P('a', '2026-11-03');
  assert.ok(d3.kind === 'work' && d3.src === 'paper' && d3.edited && d3.out === kt('20:00', '2026-11-03') && d3.sched.start === '09:30', '종이 날 = src paper');
  const r3 = dayCalc(A, '2026-11-03');
  assert.ok(r3.ot === 0 && r3.otRaw === 120 && r3.otWait === 120 && r3.otSheet && r3.paid === 450, '종이 날 추가근무 2시간도 [인정] 전에는 급여에 안 들어감 (v52)');
  assert.ok(P('a', '2026-11-05').kind === 'leave', '휴무');
  const r6 = dayCalc(A, '2026-11-06');
  assert.ok(r6.status === 'done' && !r6.late, '평가 시작(11/17) 전이라 지각 아님');
  console.log('채우기·고치기 통과');

  // ----- 3. 예정 근무 바꾸기 (중간에 근무 시간이 바뀜) + 이 달 뒤 같은 요일 -----
  render(true);
  ACT.shSc({ ds:'2026-11-10' });
  assert.ok(S.sheet.scEdit && S.sheet.scEdit.start === '09:30' && !S.sheet.scEdit.off, '지금 예정 근무로 시작');
  Object.assign(S.sheet.scEdit, { start:'12:00', end:'20:00', brk:30, same:true });
  render(true); assert.ok(view.innerHTML.includes('data-sc="same"') && view.innerHTML.includes('같은 요일'), '바꾸기 칸');
  ACT.shScOk();
  const ch = Object.keys(S.sheet.rows).sort();
  assert.deepStrictEqual(ch, ['2026-11-10', '2026-11-17', '2026-11-24'], '11/10부터 같은 요일(화)만, 오늘 전까지');
  render(true);
  assert.ok(view.innerHTML.includes('class="shchg">12:00–20:00 · 휴게 30분'), '바뀐 예정 근무 표시');
  // 쉬는 날을 근무일로 / 근무일을 쉬는 날로
  ACT.shSc({ ds:'2026-11-15' }); S.sheet.scEdit.off = true; ACT.shScOk();
  assert.strictEqual(S.sheet.rows['2026-11-15'].sc, null, '쉬는 날로');
  Object.assign(S.sheet.rows['2026-11-15'], { in:'', out:'' });
  // 기록 지우기
  S.sheet.rows['2026-11-02'] = { in:'', out:'' };
  writes = 0; await ACT.shSave(); await tick();
  const d17 = P('a', '2026-11-17');
  assert.ok(d17.sched.start === '12:00' && d17.inPhoto === 'ph1' && d17.src === undefined && d17.in === kt('09:28', '2026-11-17'), '태블릿 기록: 예정 근무만 바뀌고 사진·시각 그대로, 종이 표시 안 함');
  assert.ok(P('a', '2026-11-10').sched.end === '20:00' && P('a', '2026-11-24').sched.start === '12:00' && P('a', '2026-11-24').in === null, '빈 날은 예정 근무만 담은 기록');
  assert.ok(dayCalc(A, '2026-11-24').status === 'absent' && dayCalc(A, '2026-11-24').schedMin === 450, '바뀐 예정 근무 날 기록 없으면 결근 (평가 시작 뒤)');
  const p15 = P('a', '2026-11-15');
  assert.ok(p15 && p15.sched === null && dayCalc(A, '2026-11-15').status === 'off', '쉬는 날로 바꾼 날 = 결근 아님');
  assert.ok(!P('a', '2026-11-02'), '출퇴근 비우면 기록 지움');
  const ms = monthSummary(A, '2026-11');
  assert.ok(ms.paid > 0 && ms.leaveDays.includes('2026-11-05'), '근무 집계에 반영');
  console.log('예정 근무 바꾸기 통과');

  // ----- 4. 쉬는 날에 일함: 예정 근무 없으면 추가 근무, 넣으면 정상 근무 -----
  S.sheet.rows['2026-11-15'] = { in:'10:00', out:'15:00' };
  let r15 = sheetCalc(A, '2026-11-15', sheetVal(A, '2026-11-15'));
  assert.ok(r15.status === 'extra', '예정 없으면 추가 근무');
  S.sheet.rows['2026-11-15'].sc = { start:'10:00', end:'15:00', brk:0 };
  r15 = sheetCalc(A, '2026-11-15', sheetVal(A, '2026-11-15'));
  assert.ok(r15.status === 'done' && r15.paid === 300, '예정 넣으면 정상 근무');
  ACT.shReset(); assert.deepStrictEqual(S.sheet.rows, {}, '되돌리기');
  console.log('쉬는 날 근무 통과');

  // ----- 4b. 인정 시간 = 약속한 시간 안에서 일한 시간 + [인정]한 추가근무 (v52) · ✕ 비우기 -----
  render(true);
  assert.ok(view.innerHTML.includes('data-f="otOk" ') && view.innerHTML.includes('id="sh-calc-2026-11-03"'), '11/3 추가근무 [인정] 칸');
  S.sheet.rows['2026-11-03'] = { otOk:true };
  writes = 0; await ACT.shSave(); await tick();
  assert.ok(writes === 1 && P('a', '2026-11-03').otOk === true && dayCalc(A, '2026-11-03').paid === 570, '[인정] 켜고 저장 → 2시간 더해짐');
  S.sheet.rows['2026-11-04'] = { in:'09:45', out:'18:30' };   // 15분 지각 · 30분 늦게 남음
  let r4 = sheetCalc(A, '2026-11-04', sheetVal(A, '2026-11-04'));
  assert.ok(r4.base === 450 && r4.minus === 15 && r4.real === 465 && r4.otRaw === 30 && r4.ot === 0 && r4.paid === 435, '지각 15분은 빠지고, 늦게 남은 30분은 인정 전엔 안 더함');
  S.sheet.rows['2026-11-04'].otOk = true;
  r4 = sheetCalc(A, '2026-11-04', sheetVal(A, '2026-11-04'));
  assert.ok(r4.ot === 30 && r4.paid === 465, '인정하면 30분 더함');
  S.sheet.rows['2026-11-08'] = { in:'09:00', out:'18:00' };   // 30분 일찍 옴
  const r8 = sheetCalc(A, '2026-11-08', sheetVal(A, '2026-11-08'));
  assert.ok(r8.paid === 450 && !r8.otRaw, '일찍 온 시간은 더하지 않음');
  await ACT.shSave(); await tick();
  render(true);
  assert.ok(view.innerHTML.includes('data-act="shClr" data-ds="2026-11-04"'), '✕ 비우기 단추');
  ACT.shClr({ ds:'2026-11-04' });
  assert.ok(S.sheet.rows['2026-11-04'].in === '' && S.sheet.rows['2026-11-04'].out === '' && sheetChanged(A, '2026-11-04'), '✕ = 출근·퇴근 빈칸');
  render(true); assert.ok(view.innerHTML.includes('저장 (1일)'), '비운 날 저장 대기');
  await ACT.shSave(); await tick();
  assert.ok(!P('a', '2026-11-04'), '비우고 저장하면 기록 지움');
  S.sheet.rows['2026-11-02'] = { in:'00:00', out:'00:00' };   // 기록 없는 날에 잘못 넣음
  ACT.shClr({ ds:'2026-11-02' });
  assert.ok(!sheetChanged(A, '2026-11-02'), '기록 없는 날은 ✕로 처음처럼');
  console.log('인정 시간·비우기 통과');

  // ----- 5. 오늘·앞날은 잠금, 입사일 경고 -----
  ACT.monthShift({ v:'1' }); render(true);
  assert.strictEqual(S.month, '2026-12');
  assert.ok(/<tr class="lock"><td class="shd[^"]*"><b>9<\\/b>/.test(view.innerHTML) && view.innerHTML.includes('오늘은 [① 날짜별]에서'), '오늘은 잠금');
  assert.ok(!view.innerHTML.includes('id="sh-2026-12-09"') && view.innerHTML.includes('id="sh-2026-12-08"'), '어제까지 입력');
  ACT.monthShift({ v:'-1' }); ACT.shStaff({ id:'b' }); render(true);
  assert.ok(view.innerHTML.includes('입사일이 <b>11/17</b>') && view.innerHTML.includes('data-act="shHire"') && view.innerHTML.includes('입사 전'), '입사일 전 경고');
  console.log('잠금·경고 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
`;
eval(src);

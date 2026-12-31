// 오픈·점심 체크리스트 계산 (public/check-core.js): 할 일 개수, 청소 순번, 바꾸기. 사람은 담당 A·B·C로만 적어요 (공개 저장소)
const assert = require('assert'), fs = require('fs'), path = require('path');
const C = require('../public/check-core.js');
const same = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
assert.strictEqual(same('public/check-core.js'), same('supabase/functions/tc-notyet-check/check-core.js'), '화면과 슬랙 서버가 같은 계산 파일 (고치면 둘 다 복사)');

const [O, L, E] = C.seed().map(l => ({ ...l, rand:true })), K = ['A', 'B', 'C'], P = { A:'담당A', B:'담당B', C:'담당C' };
const sorted = a => [...a].sort();
// ----- 할 일 73개 (v63.2: 직원들이 정한 분장) -----
const cnt = l => K.map(k => l.items.filter(i => i.role === k).length);
assert.deepStrictEqual([O.items.length, ...cnt(O)], [40, 10, 10, 20], '오픈 40개 (10/10/20)');
assert.deepStrictEqual([L.items.length, ...cnt(L)], [20, 6, 7, 7], '점심 20개 (6/7/7)');
assert.deepStrictEqual(sorted(O.items.map(i => i.id)), Array.from({ length:40 }, (_, i) => 'O' + String(i + 1).padStart(2, '0')), '오픈 O01~O40 빠짐·겹침 없음');
assert.deepStrictEqual(sorted(L.items.map(i => i.id)), Array.from({ length:20 }, (_, i) => 'L' + String(i + 1).padStart(2, '0')), '점심 L01~L20 빠짐·겹침 없음');
assert.deepStrictEqual([E.items.length, E.roles.length, E.roles[0].fixed], [13, 1, true], '저녁 13개는 한 사람이');
for (const i of [...O.items, ...L.items, ...E.items]) assert.ok(i.title && i.titleVi && i.min > 0 && i.order > 0, i.id + ' 한국어·베트남어·예상 분');
assert.deepStrictEqual(O.items.filter(i => i.season).map(i => i.id).sort(), ['O07', 'O08', 'O32'], '계절 할 일');
assert.ok(O.items.find(i => i.id === 'O15').rule && O.items.find(i => i.id === 'O15').photo === false, 'O15는 읽고 확인 (사진 없음)');

// ----- 청소 순번 -----
const rot = C.addPlan(null, { from:'2026-12-14', start:'2026-12-14', order:[P.A, P.B, P.C], on:true }), who = ds => K.map(k => C.whoOn(rot, ds, K)[k].slice(-1)).join('');
assert.deepStrictEqual(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04'].map(who), ['ABC', 'CAB', 'BCA', 'ABC'], '3주에 한 바퀴, 4주째 = 1주째 (해 넘김 포함)');
for (const p of Object.values(P)) assert.deepStrictEqual(sorted([0, 7, 14].map(n => C.zoneOf(rot, C.addDays('2026-12-14', n), K, p))), K, '3주 동안 세 구역을 꼭 한 번씩');
assert.ok(who('2026-12-20') === 'ABC' && who('2026-12-21') === 'CAB', '일요일까지 그대로, 월요일에 바뀜');
assert.strictEqual(C.kstDay(Date.parse('2026-12-20T15:00:00Z')), '2026-12-21', '한국시간 자정 기준');
assert.strictEqual(C.kstDay(Date.parse('2026-12-20T14:59:59Z')), '2026-12-20');
assert.deepStrictEqual(Object.values(C.whoOn(rot, '2026-12-07', K)), ['', '', ''], '시작 전에는 배정 없음');
const r2 = C.addPlan(rot, { from:'2026-12-28', start:'2026-12-28', order:[P.B, P.C, P.A], on:true });
assert.deepStrictEqual(['2026-12-21', '2026-12-28'].map(d => K.map(k => C.whoOn(r2, d, K)[k].slice(-1)).join('')), ['CAB', 'BCA'], '중간에 순서를 바꿔도 지난 주는 그대로');
const r3 = C.addPlan(rot, { from:'2026-12-28', start:'2026-12-14', order:[P.A, P.B, P.C], on:false });
assert.deepStrictEqual(['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map(d => K.map(k => C.whoOn(r3, d, K)[k].slice(-1)).join('')), ['CAB', 'ABC', 'ABC', 'ABC'], '끄면 1주차 배정으로 고정, 지난 주는 그대로');

// ----- 바꾸기 -----
const ds = '2026-12-15', at = h => Date.parse(`${ds}T${h}:00+09:00`), day = C.makeDay(O, rot, ds);
const sum = h => Object.values(P).reduce((t, p) => t + C.minsOf(day, h, p), 0), total = day.items.reduce((t, i) => t + i.min, 0);
const run = (swaps, dones = {}) => { const r = C.replay(day, swaps, dones); assert.deepStrictEqual(sorted(Object.keys(r.holder)), sorted(day.items.map(i => i.id)), '일이 사라지거나 늘지 않음'); assert.strictEqual(sum(r.holder), total, '예상 시간 합 그대로'); return r; };
const sw = (id, o) => ({ id, checkId:'opening', date:ds, kind:'swap', from:P.A, to:P.B, give:['O25'], take:['O01'], createdAt:at('10:00'), ...o }), done = (p, h, o) => ({ doneBy:p, doneAt:at(h), round:1, ...o });
assert.strictEqual(run([sw('1')]).holder.O25, P.A, '수락 전에는 그대로');
assert.strictEqual(run([sw('1', { noAt:at('10:01') })]).holder.O25, P.A, '거절');
assert.strictEqual(run([sw('1', { cancelAt:at('10:01') })]).holder.O25, P.A, '취소');
let r = run([sw('1', { okAt:at('10:01') })]); assert.deepStrictEqual([r.holder.O25, r.holder.O01], [P.B, P.A], '수락하면 맞바뀜');
assert.strictEqual(C.statusOf({ cancelAt:5, okAt:6 }), 'cancel', '취소가 먼저면 늦은 수락은 무효'); assert.strictEqual(C.statusOf({ cancelAt:7, okAt:6 }), 'ok', '수락이 먼저면 늦은 취소는 무효');
// 거의 동시에 수락된 두 요청 (같은 일 O25): 하나만 적용, 어느 순서로 도착해도 같은 답
const two = [sw('1', { okAt:at('10:01') }), sw('2', { to:P.C, take:['O06'], okAt:at('10:01') + 1 })];
for (const list of [two, [...two].reverse()]){ r = run(list); assert.deepStrictEqual(r.applied, ['1']); assert.strictEqual(r.skipped['2'], 'moved'); assert.strictEqual(r.holder.O06, P.C, '두 번째는 통째로 적용 안 됨'); }
// 이미 끝난 일
assert.strictEqual(C.whyNot(sw('1'), C.replay(day, [], {}).holder, { O01:done(P.B, '09:50') }), 'done', '끝난 일은 못 바꿈');
assert.strictEqual(run([sw('1', { okAt:at('10:05') })], { O01:done(P.B, '10:03') }).skipped['1'], 'done', '수락 전에 끝났으면 무효');
assert.strictEqual(run([sw('1', { okAt:at('10:05') })], { O01:done(P.A, '10:09') }).applied.length, 1, '바꾼 뒤 받은 사람이 끝낸 것은 그대로');
// 통째로·부탁·담당 없는 일
const of = (p, h) => day.items.filter(i => h[i.id] === p).map(i => i.id), h0 = C.replay(day, [], {}).holder;
r = run([sw('1', { kind:'all', give:of(P.A, h0), take:of(P.B, h0), okAt:at('10:01') })]); assert.deepStrictEqual([of(P.A, r.holder).length, of(P.B, r.holder).length], [10, 10], '통째로 바꾸기');
r = run([sw('1', { kind:'give', take:[], okAt:at('10:01') })]); assert.strictEqual(of(P.B, r.holder).length, 11, '부탁하기');
assert.deepStrictEqual(C.preview(day, h0, sw('1')), { from:[45, 47], to:[47, 45] }, '바꾼 뒤 예상 시간');
// 1명이 쉬면 나머지 2명이 나눠 가져가서 모두 끝낼 수 있음
r = run(of(P.C, h0).map((id, n) => ({ id:'c' + n, checkId:'opening', date:ds, kind:'claim', from:P.C, to:n % 2 ? P.A : P.B, give:[id], take:[], createdAt:at('10:00'), okAt:at('10:00') + n })));
assert.strictEqual(of(P.C, r.holder).length, 0, '쉬는 사람 몫을 두 사람이 모두 가져감');
// 다음 날은 원래대로 · 날짜 지난 뒤 수락은 무효
assert.deepStrictEqual(C.replay(C.makeDay(O, rot, '2026-12-16'), [sw('1', { okAt:at('10:01') })], {}).holder, h0, '다음 날은 원래 배정');
assert.strictEqual(run([sw('1', { okAt:Date.parse('2026-12-16T00:01:00+09:00') })]).skipped['1'], 'late');
// 끈 할 일은 목록·개수에서 빠짐
assert.strictEqual(C.makeDay({ ...O, items:O.items.map(i => i.season ? { ...i, off:true } : i) }, rot, ds).items.length, 37);
// 다시 요청·확인은 몇 번째 보낸 것인지로
assert.ok(C.isRedo(done(P.A, '10:00', { redoRound:1 })) && !C.isRedo(done(P.A, '10:00', { round:2, redoRound:1 })), '다시 보내면 다시 완료');
assert.ok(C.isOk(done(P.A, '10:00'), { checkedAt:at('10:30') }) && !C.isOk(done(P.A, '10:40'), { checkedAt:at('10:30') }), '모두 확인 뒤에 온 사진은 확인 전');
// ----- 한 사람이 맡는 목록(저녁): 순번과 상관없이 고른 사람 그대로 -----
const ev = { ...E, roles:[{ ...E.roles[0], sid:P.C }] };
for (const d of ['2026-12-14', '2026-12-21', '2026-12-28']) assert.deepStrictEqual(C.makeDay(ev, rot, d).who, { E:P.C }, '저녁 담당은 월요일에 바뀌지 않음');
assert.deepStrictEqual(C.makeDay(E, rot, ds).who, { E:'' }, '아직 안 골랐으면 담당 없음'); assert.strictEqual(C.zoneOf(rot, ds, K, P.B), 'B');
// ----- 쓰던 목록(v63)을 새 분장으로 맞추기: 빠지는 일 없이, 사장님이 고친 것은 그대로 -----
const v63 = l => { const { plan, ...x } = JSON.parse(JSON.stringify(l)); return { ...x, roles:x.roles.map(r => ({ ...r, label:'옛 이름' })) }; };
const oldO = v63(O), oldL = v63(L); oldO.items = oldO.items.filter(i => !['O39', 'O40'].includes(i.id)).map(i => ({ ...i, role:'A' })); oldL.items = oldL.items.filter(i => i.id !== 'L20');
Object.assign(oldO.items.find(i => i.id === 'O28'), { title:'반찬 (단무지, 양배추, 양파절임, 고수) 준비하기', titleVi:'x' }); Object.assign(oldO.items.find(i => i.id === 'O11'), { title:'내가 고친 글', min:9, photo:false, off:true }); oldO.items.push({ id:'X1', role:'B', order:1, title:'직접 넣은 일', min:4 });
const before = JSON.stringify([oldO, oldL]), u = C.upgrade([oldO, oldL]), [nO, nL, nE] = u.lists;
assert.strictEqual(JSON.stringify([oldO, oldL]), before, '원래 목록은 건드리지 않음');
assert.deepStrictEqual(u.added.map(i => i.id).filter(x => x[0] !== 'E').sort(), ['L20', 'O39', 'O40'], '새로 들어오는 일'); assert.deepStrictEqual([nE.id, u.own.length, u.moved.length], ['evening', 1, 29]);
assert.deepStrictEqual(sorted(nO.items.map(i => i.id)), sorted([...O.items.map(i => i.id), 'X1']), '지워지는 일 없음'); assert.strictEqual(nL.items.length, 20);
for (const w of O.items){ const i = nO.items.find(x => x.id === w.id); assert.deepStrictEqual([i.role, i.order], [w.role, w.order], w.id + ' 담당 구역'); }
const o11 = nO.items.find(i => i.id === 'O11'); assert.deepStrictEqual([o11.title, o11.min, o11.photo, o11.off, o11.role], ['내가 고친 글', 9, false, true, 'C'], '사장님이 고친 것은 그대로'); assert.ok(/숙주 씻기/.test(nO.items.find(i => i.id === 'O28').title)); assert.strictEqual(nO.items.find(i => i.id === 'X1').role, 'B');
assert.strictEqual(C.upgrade(u.lists), null, '한 번 맞추면 다시 묻지 않음'); assert.strictEqual(C.upgrade(C.seed()), null);
// ----- 랜덤 사진 (v64) -----
const picked = d => d.items.filter(i => i.photo).map(i => i.id), byWho = (d, h) => { const n = {}; for (const i of d.items) if (i.photo) n[h[i.id]] = (n[h[i.id]] || 0) + 1; return n; };
assert.deepStrictEqual(byWho(day, h0), { [P.A]:2, [P.B]:2, [P.C]:2 }, '처음 설정: 한 사람당 2장'); assert.deepStrictEqual(picked(C.makeDay(O, rot, ds)), picked(day), '어느 휴대폰에서 봐도 같은 일이 뽑힘');
const month = Array.from({ length:60 }, (_, n) => picked(C.makeDay(O, rot, C.addDays(ds, n)))); assert.ok(new Set(month.map(String)).size > 55 && new Set(month.flat()).size >= 38, '날마다 달라지고, 두 달이면 거의 모든 일이 한 번은 뽑힘'); assert.ok(!month.flat().includes('O15'), '읽는 규칙은 안 뽑음');
assert.strictEqual(picked(C.makeDay({ ...O, per:0 }, rot, ds)).length, 0); assert.strictEqual(picked(C.makeDay({ ...O, per:99 }, rot, ds)).length, 39, '전부 (규칙 하나 빼고)');
const setI = (l, id, x) => ({ ...l, items:l.items.map(i => i.id === id ? { ...i, ...x } : i) }), must = setI(setI({ ...O, per:0 }, 'O01', { must:true }), 'O02', { photo:false });
assert.deepStrictEqual(picked(C.makeDay(must, rot, ds)), ['O01'], '매일 꼭 받기는 랜덤과 따로'); assert.ok(!picked(C.makeDay({ ...must, per:99 }, rot, ds)).includes('O02'), '안 받기로 한 일은 전부여도 안 받음');
// 다시 뽑기: 보낸 사진·콕 집어 부탁한 사진은 그대로, 사람마다 2장 그대로
const p0 = picked(day), sentId = p0.find(id => h0[id] === P.A), askId = day.items.find(i => h0[i.id] === P.B && !i.photo).id, dayA = { ...day, items:day.items.map(i => i.id === askId ? { ...i, photo:true, ask:true } : i) }, dn = { [sentId]:done(P.A, '10:00', { photo:'c_1' }) };
for (let n = 0; n < 20; n++){ const items = C.reroll(dayA, O, h0, dn, 'x' + n), w = byWho({ items }, h0); assert.ok(items.find(i => i.id === sentId).photo && items.find(i => i.id === askId).photo); assert.deepStrictEqual(w, { [P.A]:2, [P.B]:3, [P.C]:2 }, '다시 뽑아도 사람마다 그대로'); assert.ok(!items.some(i => i.photo && p0.includes(i.id) && i.id !== sentId), '지금과 다른 일로'); }
// ----- 랜덤 뽑기 · 청소 순번 끄기 (v66) -----
{ const F = { ...O, rand:false }, d0 = C.makeDay(F, rot, ds); assert.deepStrictEqual([picked(d0).length, C.perOf(C.seed()[0]), C.perOf({ per:3 }), C.perOf({ rand:true, per:3 })], [0, 0, 0, 3], '처음에는 랜덤 꺼짐 (전에 고른 장수가 있어도)');
  assert.deepStrictEqual(picked(C.makeDay(setI(F, 'O01', { must:true }), rot, ds)), ['O01'], '꺼도 매일 꼭 받는 일은 받음');
  const off = C.syncDay(dayA, F, rot, dn); assert.deepStrictEqual(sorted(picked(off)), sorted([sentId, askId]), '끄면 이미 온 사진과 요청한 것만 남음'); assert.strictEqual(C.syncDay({ ...dayA, ...off }, F, rot, dn), null, '한 번 맞추면 끝');
  assert.deepStrictEqual(sorted(picked({ items:C.reroll(dayA, F, h0, dn, 'x') })), sorted([sentId, askId]));
  const wk = (r, d) => { const w = C.whoOn(r, d, K); return K.map(k => w[k]).join(); }, now = '2026-12-23', past = '2026-12-16', nxt = '2026-12-30', far = '2027-01-13';   // 2주차 수요일에 끔
  const stop = C.setTurn(rot, now, false); assert.deepStrictEqual([past, now, nxt, far].map(d => wk(stop, d)), [wk(rot, past), wk(rot, now), wk(rot, now), wk(rot, now)], '끄면 지금 담당 그대로 고정, 지난 주 표는 그대로'); assert.notStrictEqual(wk(rot, past), wk(rot, now));
  const go = C.setTurn(stop, nxt, true); assert.strictEqual(wk(go, nxt), wk(rot, now), '다시 켜도 이번 주는 그대로'); assert.strictEqual(wk(go, '2027-01-04'), wk(rot, nxt), '다음 월요일부터 한 구역씩'); assert.strictEqual(wk(go, past), wk(rot, past));
  const plan2 = C.addPlan(rot, { from:'2026-12-28', start:'2026-12-14', order:[P.C, P.B, P.A], on:true }), s2 = C.setTurn(plan2, now, false); assert.deepStrictEqual([wk(s2, now), wk(s2, nxt), wk(s2, far)], [wk(plan2, now), wk(plan2, nxt), wk(plan2, nxt)], '예약해 둔 새 순번은 그대로 시작하고 고정'); 
  // 다음 주부터 시작하는 배정만 있을 때·아직 고르지 않았을 때도 끄고 켤 수 있음 (v68)
  const fut = { plans:[{ from:'2027-01-04', start:'2026-12-28', order:[P.A, P.B, P.C], on:true }] }, fo = C.setTurn(fut, nxt, false), fb = C.setTurn(fo, nxt, true);
  assert.deepStrictEqual([C.turnOn(fut, nxt), C.turnOn(fo, nxt), C.turnOn(fb, nxt), wk(fo, nxt)], [true, false, true, ',,']); assert.deepStrictEqual([wk(fo, '2027-01-04'), wk(fo, far), wk(fb, '2027-01-04'), wk(fb, far)], [wk(fut, '2027-01-04'), wk(fut, '2027-01-04'), wk(fut, '2027-01-04'), wk(fut, far)], '끄면 시작하는 주 배정으로 고정, 다시 켜면 원래 순번');
  assert.deepStrictEqual([C.turnOn(null, now), C.turnOn(C.setTurn(null, now, false), now), C.turnOn(C.setTurn(C.setTurn(null, now, false), now, true), now)], [true, false, true]); }
// ----- 표 순서 · 구분 · 계속 맡긴 사람 · 오늘만 -----
assert.deepStrictEqual(day.items.slice(0, 5).map(i => i.id), ['O31', 'O28', 'O29', 'O30', 'O40'], '직원들이 만든 엑셀의 줄 순서'); assert.deepStrictEqual(day.items.slice(-3).map(i => i.id), ['O36', 'O38', 'O37'], '화장실은 맨 나중');
for (const l of [O, L, E]) for (const i of C.makeDay(l, rot, ds).items) assert.ok(i.area && i.areaVi, i.id + ' 구분');
const pin = C.makeDay(setI(O, 'O01', { sid:P.C }), rot, ds), pin2 = C.makeDay(setI(O, 'O01', { sid:P.C }), rot, '2026-12-22'); for (const d of [pin, pin2]) assert.strictEqual(C.replay(d, [], {}).holder.O01, P.C, '계속 맡긴 일은 순번이 돌아도 그대로');
const onceL = { ...O, items:[...O.items, { id:'X9', role:'A', title:'오늘만', min:3, must:true, once:ds, no:41 }] }; assert.ok(C.makeDay(onceL, rot, ds).items.some(i => i.id === 'X9' && i.photo) && !C.makeDay(onceL, rot, '2026-12-16').items.some(i => i.id === 'X9'), '오늘만 지시는 그날만');
// ----- 이미 시작한 오늘 목록에 반영 -----
assert.strictEqual(C.syncDay(day, O, rot, {}), null, '달라진 것이 없으면 그대로'); const empty = C.makeDay(O, null, ds), fix = C.syncDay(empty, O, rot, {}); assert.deepStrictEqual(C.replay({ ...empty, ...fix }, [], {}).holder, h0, '직원을 고르기 전에 굳은 목록도 담당이 채워짐');
const cut = C.syncDay(day, setI(setI(O, 'O01', { off:true }), 'O02', { off:true }), rot, { O01:done(P.B, '09:50') }); assert.ok(cut.items.some(i => i.id === 'O01') && !cut.items.some(i => i.id === 'O02'), '이미 끝낸 일은 꺼도 오늘 기록에 남음'); assert.deepStrictEqual(picked({ items:cut.items }), p0.filter(x => x !== 'O02'), '부탁해 둔 사진은 그대로');
// 사장님이 정한 담당은 그사이 담당이 달라졌어도 적용
r = run([{ id:'o1', checkId:'opening', date:ds, kind:'owner', from:'', to:P.C, give:['O25', 'O01'], take:[], createdAt:at('10:00'), okAt:at('10:00') }]); assert.deepStrictEqual([r.holder.O25, r.holder.O01], [P.C, P.C]);
const share = C.shareOut(day.items.filter(i => h0[i.id] === P.C), [P.A, P.B], { [P.A]:45, [P.B]:47 }), add = q => day.items.filter(i => share[i.id] === q).reduce((t, i) => t + i.min, 0); assert.ok(Math.abs(45 + add(P.A) - 47 - add(P.B)) <= 2, '골고루 나누기: 예상 시간이 비슷하게');
console.log('체크리스트 계산 통과 (40·20·13개, 순번, 바꾸기, 새 분장, 랜덤 사진, 오늘 반영)');

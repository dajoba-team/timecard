// 오픈·점심 체크리스트 계산 (public/check-core.js): 할 일 개수, 청소 순번, 바꾸기. 사람은 담당 A·B·C로만 적어요 (공개 저장소)
const assert = require('assert'), fs = require('fs'), path = require('path');
const C = require('../public/check-core.js');
const same = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
assert.strictEqual(same('public/check-core.js'), same('supabase/functions/tc-notyet-check/check-core.js'), '화면과 슬랙 서버가 같은 계산 파일 (고치면 둘 다 복사)');

const [O, L] = C.seed(), K = ['A', 'B', 'C'], P = { A:'담당A', B:'담당B', C:'담당C' };
const sorted = a => [...a].sort();
// ----- 할 일 57개 -----
const cnt = l => K.map(k => l.items.filter(i => i.role === k).length);
assert.deepStrictEqual([O.items.length, ...cnt(O)], [38, 9, 10, 19], '오픈 38개 (9/10/19)');
assert.deepStrictEqual([L.items.length, ...cnt(L)], [19, 5, 7, 7], '점심 19개 (5/7/7)');
assert.deepStrictEqual(sorted(O.items.map(i => i.id)), Array.from({ length:38 }, (_, i) => 'O' + String(i + 1).padStart(2, '0')), '오픈 O01~O38 빠짐·겹침 없음');
assert.deepStrictEqual(sorted(L.items.map(i => i.id)), Array.from({ length:19 }, (_, i) => 'L' + String(i + 1).padStart(2, '0')), '점심 L01~L19 빠짐·겹침 없음');
for (const i of [...O.items, ...L.items]) assert.ok(i.title && i.titleVi && i.min > 0 && i.order > 0, i.id + ' 한국어·베트남어·예상 분');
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
const sw = (id, o) => ({ id, checkId:'opening', date:ds, kind:'swap', from:P.A, to:P.B, give:['O31'], take:['O01'], createdAt:at('10:00'), ...o }), done = (p, h, o) => ({ doneBy:p, doneAt:at(h), round:1, ...o });
assert.strictEqual(run([sw('1')]).holder.O31, P.A, '수락 전에는 그대로');
assert.strictEqual(run([sw('1', { noAt:at('10:01') })]).holder.O31, P.A, '거절');
assert.strictEqual(run([sw('1', { cancelAt:at('10:01') })]).holder.O31, P.A, '취소');
let r = run([sw('1', { okAt:at('10:01') })]); assert.deepStrictEqual([r.holder.O31, r.holder.O01], [P.B, P.A], '수락하면 맞바뀜');
assert.strictEqual(C.statusOf({ cancelAt:5, okAt:6 }), 'cancel', '취소가 먼저면 늦은 수락은 무효'); assert.strictEqual(C.statusOf({ cancelAt:7, okAt:6 }), 'ok', '수락이 먼저면 늦은 취소는 무효');
// 거의 동시에 수락된 두 요청 (같은 일 O31): 하나만 적용, 어느 순서로 도착해도 같은 답
const two = [sw('1', { okAt:at('10:01') }), sw('2', { to:P.C, take:['O06'], okAt:at('10:01') + 1 })];
for (const list of [two, [...two].reverse()]){ r = run(list); assert.deepStrictEqual(r.applied, ['1']); assert.strictEqual(r.skipped['2'], 'moved'); assert.strictEqual(r.holder.O06, P.C, '두 번째는 통째로 적용 안 됨'); }
// 이미 끝난 일
assert.strictEqual(C.whyNot(sw('1'), C.replay(day, [], {}).holder, { O01:done(P.B, '09:50') }), 'done', '끝난 일은 못 바꿈');
assert.strictEqual(run([sw('1', { okAt:at('10:05') })], { O01:done(P.B, '10:03') }).skipped['1'], 'done', '수락 전에 끝났으면 무효');
assert.strictEqual(run([sw('1', { okAt:at('10:05') })], { O01:done(P.A, '10:09') }).applied.length, 1, '바꾼 뒤 받은 사람이 끝낸 것은 그대로');
// 통째로·부탁·담당 없는 일
const of = (p, h) => day.items.filter(i => h[i.id] === p).map(i => i.id), h0 = C.replay(day, [], {}).holder;
r = run([sw('1', { kind:'all', give:of(P.A, h0), take:of(P.B, h0), okAt:at('10:01') })]); assert.deepStrictEqual([of(P.A, r.holder).length, of(P.B, r.holder).length], [10, 9], '통째로 바꾸기');
r = run([sw('1', { kind:'give', take:[], okAt:at('10:01') })]); assert.strictEqual(of(P.B, r.holder).length, 11, '부탁하기');
assert.deepStrictEqual(C.preview(day, h0, sw('1')), { from:[44, 47], to:[46, 43] }, '바꾼 뒤 예상 시간');
// 1명이 쉬면 나머지 2명이 나눠 가져가서 모두 끝낼 수 있음
r = run(of(P.C, h0).map((id, n) => ({ id:'c' + n, checkId:'opening', date:ds, kind:'claim', from:P.C, to:n % 2 ? P.A : P.B, give:[id], take:[], createdAt:at('10:00'), okAt:at('10:00') + n })));
assert.strictEqual(of(P.C, r.holder).length, 0, '쉬는 사람 몫을 두 사람이 모두 가져감');
// 다음 날은 원래대로 · 날짜 지난 뒤 수락은 무효
assert.deepStrictEqual(C.replay(C.makeDay(O, rot, '2026-12-16'), [sw('1', { okAt:at('10:01') })], {}).holder, h0, '다음 날은 원래 배정');
assert.strictEqual(run([sw('1', { okAt:Date.parse('2026-12-16T00:01:00+09:00') })]).skipped['1'], 'late');
// 끈 할 일은 목록·개수에서 빠짐
assert.strictEqual(C.makeDay({ ...O, items:O.items.map(i => i.season ? { ...i, off:true } : i) }, rot, ds).items.length, 35);
// 다시 요청·확인은 몇 번째 보낸 것인지로
assert.ok(C.isRedo(done(P.A, '10:00', { redoRound:1 })) && !C.isRedo(done(P.A, '10:00', { round:2, redoRound:1 })), '다시 보내면 다시 완료');
assert.ok(C.isOk(done(P.A, '10:00'), { checkedAt:at('10:30') }) && !C.isOk(done(P.A, '10:40'), { checkedAt:at('10:30') }), '모두 확인 뒤에 온 사진은 확인 전');
console.log('체크리스트 계산 통과 (38·19개, 순번, 바꾸기)');

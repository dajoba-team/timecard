// 직원 메시지 다시 알림 (v50): 사장님이 안 읽으면 정한 간격·횟수(또는 읽을 때까지) 사장님 휴대폰을 다시 울림, 알림 누르면 그 대화창
// 서버 규칙(msgRepeatEvents) · 설정 화면 · #chat= 링크로 대화 열기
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
  // ----- 1. 서버 규칙 -----
  const R = await import('../supabase/functions/tc-notyet-check/rules.mjs');
  const M = (o) => ({ sid:'a', from:'staff', text:'Em xin nghỉ', tr:'쉬어도 될까요', lang:'vi', kind:'msg', ...o });
  const run = (msgs, o = {}) => R.msgRepeatEvents({ msgs, now:NOW, rep:{ n:-1, every:10, night:true, ...(o.rep || {}) }, sent:o.sent || {}, ...(o.now ? { now:o.now } : {}) });
  assert.deepStrictEqual(R.repCfg({}), { n:-1, every:10, night:true }, '기본: 읽을 때까지 · 10분마다 · 밤엔 쉼');
  let ev = run({ m1:M({ at:NOW - 11 * 60000 }) });
  assert.ok(ev.length === 1 && ev[0].k === 1 && ev[0].key === 'pmr_m1_1' && ev[0].ym === '2026-12', '안 읽고 10분 지나면 1번째 다시 알림');
  let p = R.msgRepeatPayload(ev[0], S.staff);
  assert.ok(p.title.includes('프엉') && p.title.includes('안 읽음') && p.body.startsWith('쉬어도 될까요') && p.body.includes('읽을 때까지') && p.strong && p.tag === 'tc-msg-a' && p.url === '/#chat=a', '알림 내용: 이름·번역·강하게·같은 tag(다시 울림)·누르면 대화창');
  assert.strictEqual(run({ m1:M({ at:NOW - 5 * 60000 }) }).length, 0, '아직 간격 안 됨');
  assert.strictEqual(run({ m1:M({ at:NOW - 9.2 * 60000 }) }).length, 1, '예약 실행이 조금 일러도(1분 여유) 건너뛰지 않음');
  assert.strictEqual(run({ m1:M({ at:NOW - 30 * 60000, readAt:NOW - 60000 }) }).length, 0, '사장님이 읽으면 멈춤');
  assert.strictEqual(run({ m1:M({ at:NOW - 30 * 60000, from:'owner' }) }).length, 0, '사장님이 보낸 글은 아님');
  assert.strictEqual(run({ m1:M({ at:NOW - 30 * 60000 }) }, { rep:{ n:0 } }).length, 0, '끄기');
  assert.strictEqual(run({ m1:M({ at:NOW - 30 * 60000 }) }, { rep:{ n:3 }, sent:{ m1:{ count:3, last:NOW - 20 * 60000 } } }).length, 0, '3번 다 울렸으면 멈춤');
  ev = run({ m1:M({ at:NOW - 30 * 60000 }) }, { rep:{ n:3 }, sent:{ m1:{ count:2, last:NOW - 10 * 60000 } } });
  assert.ok(ev.length === 1 && ev[0].k === 3 && R.msgRepeatPayload(ev[0], S.staff).body.includes('다시 알림 3/3'), '정한 횟수의 마지막');
  assert.strictEqual(run({ m1:M({ at:NOW - 30 * 60000 }) }, { sent:{ m1:{ count:2, last:NOW - 4 * 60000 } } }).length, 0, '마지막 다시 알림부터 간격');
  ev = run({ m1:M({ at:NOW - 40 * 60000 }), m2:M({ at:NOW - 25 * 60000, text:'Em ốm', tr:'아파요' }), m3:M({ sid:'b', at:NOW - 15 * 60000 }) });
  assert.ok(ev.length === 2 && ev.find(e => e.sid === 'a').list.length === 2 && ev.find(e => e.sid === 'a').first.id === 'm1', '직원마다 한 묶음 (첫 안 읽은 글 기준)');
  p = R.msgRepeatPayload(ev.find(e => e.sid === 'a'), S.staff); assert.ok(p.title.includes('2건') && p.body.startsWith('아파요'), '묶음: 건수 + 가장 최근 글');
  assert.strictEqual(run({ m1:M({ at:NOW - 40 * 60000 }), m2:M({ at:NOW - 3 * 60000 }) }).length, 0, '새 글이 방금 왔으면(그 알림이 울렸으니) 간격부터 다시');
  const night = kt('23:10', '2026-12-01');
  assert.strictEqual(R.msgRepeatEvents({ msgs:{ m1:M({ at:night - 30 * 60000 }) }, now:night, rep:{ n:-1, every:10, night:true } }).length, 0, '밤 10시~아침 8시 쉼');
  assert.strictEqual(R.msgRepeatEvents({ msgs:{ m1:M({ at:night - 30 * 60000 }) }, now:night, rep:{ n:-1, every:10, night:false } }).length, 1, '밤에 쉬기 끄면 밤에도');
  assert.strictEqual(run({ m1:M({ at:NOW - 13 * 3600000 }) }).length, 0, '읽을 때까지도 12시간 지나면 멈춤');
  ev = R.msgRepeatEvents({ msgs:{ m1:M({ at:kt('23:58', '2026-11-30') }) }, now:kt('08:05', '2026-12-01'), rep:{ n:-1, every:10, night:true } });
  assert.ok(ev.length === 1 && ev[0].ym === '2026-11', '표시는 첫 글의 달에 (달이 바뀌어도 횟수 이어짐)');
  assert.ok(R.msgPayloadOwner(M({ at:NOW }), S.staff).url === '/#chat=a', '첫 알림도 누르면 그 대화창');
  console.log('서버 규칙 통과');

  // ----- 2. 설정 화면 -----
  S.mode = 'owner'; S.unlocked = true; S.tab = 'now'; S.ntfOpen = true;
  S.config = { ...S.config, opush:{ on:true, ev:{ msg:true } } };
  assert.deepStrictEqual(cfg().opush.rep, { n:-1, every:10, night:true }, '앱 기본값 = 서버 기본값');
  render(true);
  assert.ok(view.innerHTML.includes('name="opushRepN"') && view.innerHTML.includes('<option value="-1" selected>읽을 때까지</option>') && view.innerHTML.includes('<option value="10" selected>10분마다</option>') && view.innerHTML.includes('name="opushRepNight" checked'), '설정 칸: 횟수·간격·밤에 쉬기');
  const change = async (name, value, checked) => { for (const [t, fn] of handlers) if (t === 'change') await fn({ target:{ name, value:String(value), checked, id:'' } }); await tick(); };
  await change('opushRepN', 5);
  assert.strictEqual(cfg().opush.rep.n, 5, '횟수 5번');
  await change('opushRepEvery', 30); await change('opushRepNight', '', false);
  assert.deepStrictEqual(cfg().opush.rep, { n:5, every:30, night:false }, '간격 30분 · 밤에도');
  assert.ok(cfg().opush.on === true && cfg().opush.ev.msg === true, '다른 알림 설정은 그대로');
  render(true); assert.ok(view.innerHTML.includes('30분마다 최대 5번'), '설명 문구');
  await change('opushRepN', 0); render(true);
  assert.ok(!view.innerHTML.includes('name="opushRepEvery"') && view.innerHTML.includes('처음 한 번만'), '끄기면 간격 칸 숨김');
  S.config = { ...S.config, opush:{ on:true, ev:{ msg:false } } }; render(true);
  assert.ok(!view.innerHTML.includes('name="opushRepN"'), '직원 메시지 알림을 끄면 다시 알림 칸도 숨김');
  console.log('설정 통과');

  // ----- 3. 알림 누르면(#chat=a) 사장님 기기에서 그 대화창 + 읽음 -----
  await S.db.doc('msgs/x1').set(M({ at:NOW - 20 * 60000 }));
  S.mode = 'kiosk'; S.chatSid = null; store.del('ownerDevice');
  openChatFromLink('chat=a');
  assert.ok(S.chatSid === null && S.mode === 'kiosk', '사장님 기기가 아니면 무시 (직원 휴대폰·태블릿)');
  store.set('ownerDevice', '1');
  openChatFromLink('chat=a'); await tick();
  assert.ok(S.mode === 'owner' && S.unlocked && S.chatSid === 'a' && docs['msgs/x1'].readAt, '사장님 기기: 대화창 열고 읽음 → 다시 알림 멈춤');
  console.log('링크 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
`;
eval(src);

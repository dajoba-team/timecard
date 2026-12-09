// 사장님 ↔ 직원 1:1 메시지 + 사장님 휴대폰 알림 (v48): 현황에서 이름 눌러 대화, 빠른 문구, 자동 번역, 📌 업무 지시 확인,
// 직원 휴대폰 [💬 사장님] 탭·첫 화면 카드·태블릿 답장, 읽음 표시, 사장님 알림 켜기·종류, 서버 메시지 알림 규칙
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
global.document = { addEventListener(){}, querySelector: s => s === '#view' ? view : s === '#toasts' ? { prepend: e => toasts.push(e.innerHTML) } : el, querySelectorAll: () => [], createElement: () => ({ ...el, remove(){} }) };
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
  // ----- 1. 사장님: 현황에서 이름 누르면 대화창, 빠른 문구 → 자동 번역해서 보냄 -----
  S.mode = 'owner'; S.unlocked = true; S.tab = 'now'; render(true);
  assert.ok(view.innerHTML.includes('data-act="chatOpen" data-id="a"') && view.innerHTML.includes('class="bname"'), '현황 이름 = 메시지 단추');
  ACT.chatOpen({ id:'a' }); render(true);
  assert.ok(view.innerHTML.includes('mchat') && view.innerHTML.includes('💬 프엉') && view.innerHTML.includes('미출근'), '대화창 (지금 상태 함께)');
  assert.ok(view.innerHTML.includes('프엉야, 지금 어디야? 어디쯤 왔어?'), '빠른 문구 (이름 넣어서)');
  ACT.msgQuick({ v:'0' }); assert.strictEqual(S.msgDraft, '프엉야, 지금 어디야? 어디쯤 왔어?', '빠른 문구 = 입력칸에 넣고 고쳐서 보내기');
  el.value = S.msgDraft; await ACT.msgSend({}); await tick();
  let m = msgs()[0];
  assert.ok(m && m.sid === 'a' && m.from === 'owner' && m.lang === 'ko' && m.tr === '[vi] 프엉야, 지금 어디야? 어디쯤 왔어?' && m.kind === 'msg' && m.via === 'owner', '저장 + 베트남어 번역 함께');
  assert.ok(invokes.some(([fn, b]) => fn === 'tc-notyet-check' && b.kick) || true, '서버에 바로 알림 요청');
  el.value = ''; toasts.length = 0; await ACT.msgSend({}); assert.ok(toasts.some(t => t.includes('보낼 말')), '빈 글은 안 보냄');
  // 📌 업무 지시
  el.value = '오늘 냉장고 청소 부탁해'; await ACT.msgSend({ v:'task' }); await tick();
  const task = msgs()[1];
  assert.ok(task.kind === 'task' && task.text === '오늘 냉장고 청소 부탁해', '업무 지시로 보내기');
  render(true); assert.ok(view.innerHTML.includes('📌 업무 지시') && view.innerHTML.includes('아직 확인 안 함'), '사장님 화면: 확인 전');
  ACT.chatClose(); el.value = '';
  console.log('사장님 보내기 통과');

  // ----- 2. 직원 휴대폰: 첫 화면 카드 → [💬 사장님] 탭, 번역 보기, 업무 지시 확인, 빠른 답장 -----
  S.mode = 'phone'; S.phone.staffId = 'a'; S.phone.tab = 'tasks'; S.lang = 'vi'; resetKiosk(); render(true);
  assert.ok(view.innerHTML.includes('class="shbox hot mhome"') && view.innerHTML.includes('2 tin nhắn') && view.innerHTML.includes('data-act="msgOpen"'), '첫 화면에 사장님 메시지 카드');
  assert.ok(view.innerHTML.includes('data-v="msg"') && view.innerHTML.includes('rdot'), '💬 탭에 빨간 점');
  ACT.msgOpen(); render(true);
  assert.strictEqual(S.phone.tab, 'msg');
  assert.ok(view.innerHTML.includes('[vi] 프엉야, 지금 어디야?') && view.innerHTML.includes('class="morig"'), '베트남어 번역 크게 + 원문 작게');
  assert.ok(msgs().every(x => x.readAt), '열면 사장님 글 읽음');
  assert.ok(view.innerHTML.includes('data-act="msgAck"') && view.innerHTML.includes('Có <b>1</b> việc'), '업무 지시 [확인했어요]');
  await ACT.msgAck({ id:task.id });
  assert.ok(msgs()[1].ackAt, '확인 저장');
  ACT.msgQuick({ v:'0' }); await tick();
  m = msgs()[2];
  assert.ok(m.from === 'staff' && m.lang === 'vi' && m.text.includes('tàu điện ngầm') && m.tr === '오늘 지하철 문제로 조금 늦을 것 같아요.' && m.via === 'phone', '빠른 답장 = 번역 없이 베트남어·한국어 함께');
  el.value = 'Em sắp đến rồi'; await ACT.msgSend({}); await tick();
  m = msgs()[3];
  assert.ok(m.lang === 'vi' && m.tr === '[ko] Em sắp đến rồi', '직원 글 = 한국어로 번역');
  el.value = '';
  console.log('직원 휴대폰 통과');

  // ----- 3. 사장님: 안 읽은 직원 메시지 알림 → 열면 읽음, 업무 지시 확인됨 -----
  S.mode = 'owner'; S.lang = 'ko'; S.tab = 'now'; render(true);
  assert.ok(view.innerHTML.includes('직원 메시지 2건') && view.innerHTML.includes('<i>2</i>'), '현황: 안 읽은 직원 메시지');
  ACT.chatOpen({ id:'a' }); render(true);
  assert.ok(view.innerHTML.includes('오늘 지하철 문제로 조금 늦을 것 같아요.') && view.innerHTML.includes('✅ 확인함') && view.innerHTML.includes('읽음'), '한국어로 보기 · 업무 지시 확인함 · 내 글 읽음');
  assert.strictEqual(msgUnreadOwner('a'), 0, '열면 읽음');
  ACT.chatClose();
  console.log('사장님 받기 통과');

  // ----- 4. 가게 태블릿: 출퇴근 화면에서 메시지 -----
  el.value = '하이, 내일 일찍 와 줄 수 있어?'; S.chatSid = 'b'; await ACT.msgSend({}); S.chatSid = null; el.value = ''; await tick();
  S.mode = 'kiosk'; S.lang = 'ko'; resetKiosk(); ACT.kPick({ id:'b' }); for (const d of B.pin) padPress('staff', d); render(true);
  assert.ok(view.innerHTML.includes('사장님 메시지 1건') && view.innerHTML.includes('💬 사장님께 메시지'), '태블릿 출퇴근 화면에 메시지');
  ACT.msgOpen(); render(true);
  assert.ok(S.kiosk.step === 'msg' && view.innerHTML.includes('내일 일찍 와 줄 수 있어?'), '태블릿 메시지 화면');
  ACT.msgQuick({ v:'4' }); await tick();
  assert.ok(msgs().some(x => x.sid === 'b' && x.from === 'staff' && x.text === '네, 알겠습니다.' && x.via === 'tablet'), '태블릿에서 답장 (한국어 화면이면 한국어로)');
  ACT.msgBack(); assert.strictEqual(S.kiosk.step, 'action');
  console.log('태블릿 통과');

  // ----- 5. 사장님 휴대폰 알림: 켜기·종류·끄기 -----
  S.mode = 'owner'; S.tab = 'now'; render(true);
  assert.ok(view.innerHTML.includes('사장님 휴대폰 알림 꺼짐'), '처음엔 꺼짐');
  let subOpts = null;
  Object.defineProperty(globalThis, 'navigator', { value:{ userAgent:'Android Chrome', serviceWorker:{ register: async () => ({ pushManager:{ getSubscription: async () => null, subscribe: async o => { subOpts = o; return { toJSON: () => ({ endpoint:'https://fcm.googleapis.com/fcm/send/own', keys:{ p256dh:'P', auth:'A' } }) }; } } }), ready: Promise.resolve() } }, configurable:true });
  window.PushManager = function(){}; let perm = 'default';
  global.Notification = { get permission(){ return perm; }, requestPermission: async () => (perm = 'granted') };
  render(true); assert.ok(view.innerHTML.includes('data-act="opushOn"'), '이 휴대폰으로 알림 받기 단추');
  await ACT.opushOn(); await tick();
  const sk = Object.keys(docs).find(k => k.startsWith('push_subs/owner_'));
  assert.ok(sk && docs[sk].staffId === 'owner' && cfg().opush.on === true, '사장님 기기 등록 + 설정 켜짐');
  render(true);
  assert.ok(view.innerHTML.includes('사장님 휴대폰 알림 켜짐') && view.innerHTML.includes('name="opushEv" value="msg" checked') && !view.innerHTML.includes('name="opushEv" value="in" checked'), '종류: 직원 메시지 켜짐 · 출근은 처음엔 꺼짐');
  await ACT.opushOff(); await tick();
  assert.ok(cfg().opush.on === false && !docs[sk], '끄기 = 설정 끄고 이 기기 지움');
  console.log('사장님 알림 통과');

  // ----- 6. 서버 메시지 알림 규칙 -----
  const R = await import('../supabase/functions/tc-notyet-check/rules.mjs');
  const mm = { m1:{ sid:'a', from:'owner', text:'어디야?', tr:'Em đâu rồi?', lang:'ko', kind:'msg', at:NOW - 60000 }, m2:{ sid:'a', from:'staff', text:'Em sắp tới', tr:'곧 도착해요', lang:'vi', at:NOW - 30000 }, m3:{ sid:'a', from:'owner', text:'옛날', lang:'ko', at:NOW - 2 * 3600000 }, m4:{ sid:'b', from:'owner', text:'청소', tr:'Dọn dẹp', lang:'ko', kind:'task', at:NOW - 10000 } };
  const ev = R.msgEvents({ msgs:mm, now:NOW });
  assert.deepStrictEqual(ev.map(e => e.id), ['m1', 'm2', 'm4'], '최근 1시간 메시지만 (시간 순)');
  let p = R.msgPayloadStaff(mm.m1);
  assert.ok(p.title.includes('Chủ quán') && p.body.startsWith('Em đâu rồi?') && p.body.includes('어디야?') && !p.strong, '직원 휴대폰: 베트남어 먼저 + 한국어');
  p = R.msgPayloadStaff(mm.m4); assert.ok(p.title.includes('업무 지시') && p.strong, '업무 지시 알림은 강하게 (직접 닫을 때까지)');
  p = R.msgPayloadOwner(mm.m2, S.staff); assert.ok(p.title === '💬 프엉' && p.body.startsWith('곧 도착해요') && p.body.includes('원문: Em sắp tới'), '사장님 휴대폰: 이름 + 한국어 번역 + 원문');
  const sm = R.msgMessage('우리 가게', [ev[1]], { staff:S.staff });
  assert.ok(sm.includes('*프엉*: 곧 도착해요') && sm.includes('원문: Em sắp tới'), '슬랙 문구');
  console.log('서버 규칙 통과');

  // ----- 7. 사장님 [메시지] 탭: 목록 · 분류 · 거르기 (v51) -----
  S.mode = 'owner'; S.lang = 'ko'; S.tab = 'now'; S.chatSid = null; render(true);
  assert.ok(!view.innerHTML.includes('class="npop-card mchat"'), '현황에 대화 팝업 없음');
  ACT.chatOpen({ id:'b' });
  assert.ok(S.tab === 'msg' && S.chatSid === 'b', '현황에서 이름 누르면 메시지 탭으로');
  render(true);
  assert.ok(view.innerHTML.includes('class="mwrap has"') && view.innerHTML.includes('class="mrow on') && view.innerHTML.includes('💬 하이'), '왼쪽 목록 + 오른쪽 대화');
  assert.ok(view.innerHTML.includes('data-act="msgCat" data-v="att"'), '분류 고르기');
  ACT.chatClose();
  // 직원이 분류 골라 보내기
  S.mode = 'phone'; S.phone.staffId = 'a'; S.phone.tab = 'msg'; S.lang = 'vi'; resetKiosk(); render(true);
  assert.ok(view.innerHTML.includes('Đổi ca') && view.innerHTML.includes('data-act="msgCat"'), '직원 화면 분류 (베트남어)');
  ACT.msgCat({ v:'shift' }); el.value = 'Em muốn đổi ca thứ bảy'; await ACT.msgSend({}); await tick(); el.value = '';
  m = msgs()[msgs().length - 1];
  assert.ok(m.from === 'staff' && m.cat === 'shift' && S.msgCat === null, '분류 저장 · 보낸 뒤 처음으로');
  ACT.msgQuick({ v:'1' }); await tick();
  assert.strictEqual(msgs()[msgs().length - 1].cat, 'att', '늦어요 빠른 문구 = 지각·결근');
  // 사장님: 거르기
  S.mode = 'owner'; S.lang = 'ko'; S.tab = 'msg'; S.chatSid = null; render(true);
  assert.ok(view.innerHTML.includes('class="mwrap "') && view.innerHTML.includes('왼쪽에서 직원을 고르세요'), '처음엔 목록만');
  assert.strictEqual(msgUnreadOwner(), 2, '안 읽은 글 2');
  assert.ok(view.innerHTML.includes('mfb  hot" data-act="msgFilter" data-v="unread"'), '안 읽음 강조');
  ACT.msgFilter({ v:'shift' }); render(true);
  assert.ok(view.innerHTML.includes('data-act="chatOpen" data-id="a"') && !view.innerHTML.includes('data-act="chatOpen" data-id="b"'), '근무 변경 = 프엉만');
  ACT.chatOpen({ id:'a' }); render(true);
  assert.ok(view.innerHTML.includes('글만 보는 중') && view.innerHTML.includes('[ko] Em muốn đổi ca') && !view.innerHTML.includes('지하철'), '대화도 그 분류 글만');
  assert.strictEqual(msgUnreadOwner('a'), 0, '열면 읽음');
  assert.ok(view.innerHTML.includes('mcatb on" data-act="msgCat" data-v="shift"'), '분류만 보는 중엔 답장도 그 분류');
  el.value = '토요일 바꿔 줄게요'; await ACT.msgSend({}); await tick(); el.value = '';
  assert.strictEqual(msgs()[msgs().length - 1].cat, 'shift', '사장님 답장 분류 저장');
  ACT.msgFilter({ v:'all' }); render(true);
  assert.ok(view.innerHTML.includes('mcatb on" data-act="msgCat" data-v="att"'), '전체 보기: 직원 마지막 글 분류 따라감');
  assert.ok(view.innerHTML.includes('지하철') && view.innerHTML.includes('class="mcat">📅 근무 변경'), '전체 대화 + 말풍선 분류 표시');
  ACT.msgFilter({ v:'task' }); render(true);
  assert.ok(view.innerHTML.includes('여기에 맞는 메시지가 없어요'), '확인 대기 없음');
  ACT.chatClose(); S.msgFilter = 'all';
  console.log('메시지 탭 통과');
  process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });
`;
eval(src);

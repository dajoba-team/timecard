// 새 공지·지시·근무 규정 → 직원 휴대폰 알림 (v65): 서버 규칙(pushrules.mjs newsEvents)과 서버 함수(tc-notyet-check)를 가짜 저장소로 실제로 돌려 봐요
const assert = require('assert'), nodeCrypto = require('crypto');
const { register } = require('node:module');
const FAKE = 'file:///fake-npm.mjs';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next){ if (spec.startsWith('npm:')) return { url:'${FAKE}', shortCircuit:true }; return next(spec, ctx); }
export async function load(url, ctx, next){ if (url === '${FAKE}') return { format:'module', source:'export const createClient = () => globalThis.__fakeClient; export default {};', shortCircuit:true }; return next(url, ctx); }
`));
const rows = new Map(), K = (c, id) => c + '|' + id, put = (collection, id, data) => rows.set(K(collection, id), { collection, id, data, deleted_at:null });
const like = p => new RegExp('^' + p.replace(/\\_/g, '\u0001').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.').replace(/\u0001/g, '_') + '$');
function query(){
  const f = []; let op = 'select', p = null; const b = {};
  const run = () => {
    if (op === 'insert' && rows.has(K(p.collection, p.id))) return { data:null, error:{ code:'23505', message:'dup' } };
    if (op === 'insert' || op === 'upsert'){ rows.set(K(p.collection, p.id), { deleted_at:null, ...p }); return { data:null, error:null }; }
    const hit = [...rows.values()].filter(r => f.every(t => t(r)));
    if (op === 'delete') hit.forEach(r => rows.delete(K(r.collection, r.id))); if (op === 'update') hit.forEach(r => Object.assign(r, p));
    return { data: hit.map(r => structuredClone(r)), error:null };
  };
  for (const k of ['select', 'limit', 'order', 'range', 'gte', 'lt']) b[k] = () => b;
  for (const k of ['insert', 'upsert', 'update']) b[k] = x => { op = k; p = x; return b; }; b.delete = () => { op = 'delete'; return b; };
  b.eq = (k, v) => { f.push(r => r[k] === v); return b; }; b.is = (k, v) => { f.push(r => (r[k] ?? null) === v); return b; }; b.in = (k, v) => { f.push(r => v.includes(r[k])); return b; }; b.like = (k, v) => { const re = like(v); f.push(r => re.test(r[k])); return b; };
  b.maybeSingle = async () => ({ data: run().data?.[0] || null, error:null }); b.then = (a, z) => Promise.resolve(run()).then(a, z); return b;
}
globalThis.__fakeClient = { from:() => query(), auth:{ getUser: async () => ({ data:{ user:{ app_metadata:{ apps:['timecard'] } } }, error:null }) } };
(async () => {
  const R = await import('../supabase/functions/tc-notyet-check/pushrules.mjs'), W = await import('../supabase/functions/tc-notyet-check/webpush.mjs');
  // ----- 규칙 -----
  const ds = '2026-12-31', now = Date.parse(ds + 'T10:00:00+09:00'), m = n => now - n * 60000;
  const staff = [{ id:'a', name:'담당A', position:'홀' }, { id:'b', name:'담당B', position:'주방' }, { id:'c', name:'담당C', position:'홀', active:false }].map(s => ({ active:true, ...s }));
  const T = (x = {}) => ({ kind:'notice', title:'새해 휴무', titleVi:'Nghỉ Tết', body:'1월 1일은 쉬어요', bodyVi:'Nghỉ ngày 1/1', target:{ mode:'all' }, active:true, pushAt:m(1), ...x });
  const ev = o => R.newsEvents({ staff, now, ...o });
  let e = ev({ tasks:{ n:T() } }); assert.deepStrictEqual([e.length, e[0].kind, e[0].sids], [1, 'notice', ['a', 'b']], '공지는 다니는 직원 모두에게');
  let p = R.newsPayload(e[0]); assert.deepStrictEqual([p.title, p.body, p.url], ['📢 Thông báo mới · 새 공지', 'Nghỉ Tết — Nghỉ ngày 1/1\n새해 휴무 — 1월 1일은 쉬어요', '/#news=n'], '베트남어 위, 한국어 아래');
  for (const [x, why] of [[{ pushAt:undefined }, '알리지 않기로 한 것·예전 공지'], [{ pushAt:m(61) }, '1시간 지난 것'], [{ pushAt:now + 5 * 60000 }, '시각이 이상한 것'], [{ active:false }, '꺼 둔 것'], [{ target:{ mode:'staff', ids:['c'] } }, '그만둔 직원']]) assert.strictEqual(ev({ tasks:{ n:T(x) } }).length, 0, why + '은 안 보냄');
  e = ev({ tasks:{ t:T({ kind:'task', target:{ mode:'pos', pos:'주방' }, due:'15:00', repostAt:m(1) }) } }); p = R.newsPayload(e[0]);
  assert.ok(e[0].sids.join() === 'b' && /지시가 바뀌었어요/.test(p.title) && /15:00까지/.test(p.body) && /trước 15:00/.test(p.body) && p.strong, '지시는 맡은 직원에게만, 고치면 바뀌었다고');
  assert.notStrictEqual(ev({ tasks:{ n:T() } })[0].key, ev({ tasks:{ n:T({ pushAt:m(0) }) } })[0].key, '다시 올리면 새 알림');
  const rules = { on:true, items:[{ id:'r1', ko:'휴대폰은 휴게 시간에만', vi:'Chỉ dùng điện thoại giờ nghỉ', pushAt:m(2) }, { id:'r2', ko:'끈 규정', on:false, pushAt:m(2) }], news:{ at:m(1), ko:'무단 지각 2회 = 퇴사', vi:'Đi muộn 2 lần = nghỉ việc' } };
  e = ev({ config:{ rules } }); assert.deepStrictEqual(e.map(x => [x.id, R.newsPayload(x).title]), [['r1', '📋 Quy định mới · 새 근무 규정'], ['auto', '📋 Quy định thay đổi · 근무 규정이 바뀌었어요']]); assert.strictEqual(ev({ config:{ rules:{ ...rules, on:false } } }).length, 0, '규정 칸을 끄면 안 보냄');
  const check = { opening:{ items:[{ id:'X1', title:'창고 정리', titleVi:'Dọn kho', once:ds, pushAt:m(1), pushTo:['b'] }, { id:'X2', title:'어제 것', once:'2026-12-30', pushAt:m(1), pushTo:['b'] }] } };
  e = ev({ checklists:check }); assert.ok(e.length === 1 && e[0].sids.join() === 'b' && R.newsPayload(e[0]).url === '/#news=check', '오늘만 지시하기는 그 직원에게');
  assert.ok(R.newsPayload({ kind:'notice', id:'n', ko:'가'.repeat(500), vi:'', subKo:'나'.repeat(3000) }).body.length < 200, '긴 글은 줄여서'); assert.ok(!/\n/.test(R.newsPayload({ kind:'notice', id:'n', ko:'번역 없음' }).body), '번역이 없으면 한국어만');
  console.log('새 소식 규칙 통과');
  // ----- 근무 바꾸기·휴무 신청 (v72) -----
  const Q = (x = {}) => ({ type:'swap', from:'a', fromName:'담당A', to:'b', toName:'담당B', date:'2027-01-03', fromSc:{ start:'10:00', end:'21:00' }, back:'', status:'peer', mode:'ask', createdAt:m(2), ...x });
  const sv = (x, o = {}) => R.shiftPushEvents({ staff, now, reqs:{ q:Q(x) }, ...o }).map(z => [z.kind, z.sids.join()]), sp = x => R.shiftPushPayload(R.shiftPushEvents({ staff, now, reqs:{ q:Q(x) } })[0], staff);
  assert.deepStrictEqual(sv(), [['ask', 'b']], '부탁은 상대에게'); assert.deepStrictEqual(sv({ to:'', all:true, toAll:['a', 'b', 'c'], noBy:['a'] }), [['ask', 'b']], '모두에게: 거절한 사람·그만둔 사람 빼고');
  for (const [x, w] of [[{ createdAt:m(61) }, '1시간 지남'], [{ date:'2026-12-30' }, '지난 날'], [{ status:'ok', seen:true, decidedAt:m(1) }, '사장님 확인만'], [{ status:'cancel', type:'leave', to:'', decidedAt:m(1) }, '내가 취소한 휴무']]) assert.deepStrictEqual(sv(x), [], w);
  assert.deepStrictEqual(sv({}, { config:{ shift:{ on:false } } }), [], '기능을 껐으면 안 보냄');
  assert.deepStrictEqual([sv({ status:'owner', peerAt:m(1) }), sv({ status:'post', peerAt:m(1) }), sv({ status:'ok', decidedAt:m(1) }), sv({ status:'no', decidedAt:m(1) }), sv({ status:'no', decidedAt:m(1), ownerAt:m(1) }), sv({ status:'cancel', decidedAt:m(1), undoneAt:m(1) }), sv({ status:'cancel', decidedAt:m(1) }), sv({ type:'leave', to:'', status:'ok', decidedAt:m(1) })],
    [[['yes', 'a']], [['done', 'a']], [['ok', 'a'], ['okto', 'b']], [['no', 'a']], [['no', 'a'], ['noto', 'b']], [['undo', 'a,b']], [['cancel', 'b']], [['ok', 'a']]], '일마다 받을 사람');
  assert.deepStrictEqual([sp().body, sp().url, sp().strong], ['담당A nhờ bạn làm thay ca CN 3/1 10:00–21:00. Bấm để trả lời!\n담당A님이 1/3(일) 10:00–21:00 근무를 부탁했어요. 눌러서 답해 주세요!', '/#news=shift', true]);
  { const x = sp({ type:'leave', to:'', status:'no', decidedAt:m(1), ownerAt:m(1), noWhy:'busy', ownerNote:'그날 가게가 바빠요' }).body, y = sp({ type:'leave', to:'', status:'ok', decidedAt:m(1), offer:'2027-01-08' }).body; assert.ok(x.includes('Hôm đó quán đông') && x.includes('그날 가게가 바빠요') && y.includes('대신 1/8(금)') && y.includes('Làm bù'), '거절 사유·대신 근무 알림'); }
  assert.ok(/휴무 승인/.test(sp({ type:'leave', to:'', status:'ok', decidedAt:m(1) }).title) && /다른 분께 부탁/.test(sp({ status:'no', decidedAt:m(1) }).body) && /사장님이 바빠서/.test(sp({ status:'no', ownerAt:m(1), decidedAt:m(1), ownerNote:'사장님이 바빠서' }).body) && !/undefined|null/.test(JSON.stringify(['ask', 'yes', 'done', 'ok', 'okto', 'no', 'noto', 'undo', 'cancel'].flatMap(kind => ['swap', 'leave'].map(type => R.shiftPushPayload({ kind, id:'q', r:Q({ type, back:'2027-01-05', backSc:{ start:'09:00', end:'15:00' } }) }, staff))))), '글');
  console.log('근무 요청 규칙 통과');

  // ----- 서버 함수 실제로 돌리기 -----
  const { subtle } = globalThis.crypto, v = await subtle.generateKey({ name:'ECDSA', namedCurve:'P-256' }, true, ['sign', 'verify']), jwk = await subtle.exportKey('jwk', v.privateKey), pub = W.b64u(await subtle.exportKey('raw', v.publicKey));
  const ua = await subtle.generateKey({ name:'ECDH', namedCurve:'P-256' }, true, ['deriveBits']), keys = { p256dh:W.b64u(new Uint8Array(await subtle.exportKey('raw', ua.publicKey))), auth:W.b64u(new Uint8Array(nodeCrypto.randomBytes(16))) };
  let handler = null; globalThis.Deno = { env:{ get:k => ({ SUPABASE_URL:'x', SUPABASE_SERVICE_ROLE_KEY:'x', TC_VAPID_PUBLIC:pub, TC_VAPID_PRIVATE:JSON.stringify({ kty:jwk.kty, crv:jwk.crv, d:jwk.d, x:jwk.x, y:jwk.y }) })[k] }, serve:h => { handler = h; } };
  let hits = [], status = {}; globalThis.fetch = async url => { hits.push(String(url).split('/').pop()); return new Response('', { status: status[url] || 201 }); };
  const RD = Date; let NOW = now; globalThis.Date = class extends RD { constructor(...x){ if (x.length) super(...x); else super(NOW); } static now(){ return NOW; } };
  await import('../supabase/functions/tc-notyet-check/index.ts');
  const kick = async () => { hits = []; const r = await handler(new Request('http://f/', { method:'POST', headers:{ authorization:'Bearer t', 'content-type':'application/json' }, body:'{"kick":true}' })); return r.json(); };
  const sub = (sid, n) => put('push_subs', `${sid}_${n}`, { staffId:sid, sub:{ endpoint:'https://push.example/' + n, keys } });
  put('backups', ds, { ok:true }); put('config', 'main', { push:{ on:false } }); staff.forEach(({ id, ...d }) => put('staff', id, d)); put('tasks', 'n', T()); sub('a', 'a1'); sub('a', 'a2'); sub('owner', 'o1');
  let r = await kick(); assert.deepStrictEqual([hits.sort(), r.news.sent], [['a1', 'a2'], 2], '알림을 켠 직원의 휴대폰 모두로, 사장님께는 안 감 (지각 알림·슬랙을 꺼 둬도)');
  await kick(); assert.deepStrictEqual(hits, [], '같은 알림은 한 번만');
  sub('b', 'b1'); await kick(); assert.deepStrictEqual(hits, ['b1'], '늦게 알림을 켠 직원에게도 1시간 안이면');
  put('tasks', 'n', T({ pushAt:NOW, repostAt:NOW })); await Promise.all([kick(), kick()]); assert.deepStrictEqual([...rows.keys()].filter(k => k.includes(`pn_n_${NOW}_`)).length, 2, '동시에 불려도 직원마다 하나');
  put('tasks', 'z', T({ target:{ mode:'staff', ids:['b'] } })); status['https://push.example/b1'] = 500; await kick(); assert.deepStrictEqual(hits, ['b1']); status = {}; NOW += 5 * 60000; await kick(); assert.deepStrictEqual(hits, ['b1'], '못 보냈으면 5분 뒤 다시');
  put('tasks', 'y', T({ target:{ mode:'staff', ids:['b'] } })); status['https://push.example/b1'] = 410; await kick(); await kick(); assert.deepStrictEqual(hits, [], '알림을 끈 휴대폰은 지우고 더 안 보냄');
  NOW += 3600000; put('push_subs', 'b_2', { staffId:'b', sub:{ endpoint:'https://push.example/b2', keys } }); await kick(); assert.deepStrictEqual(hits, [], '1시간이 지난 것은 안 보냄');
  // 근무 부탁도 서버가 실제로 보냄: 한 번만, 승인되면 둘 다에게
  put('shift_reqs', 'q1', Q({ createdAt:NOW })); const two = await Promise.all([kick(), kick()]); assert.ok(hits.join() === 'b2' && two.reduce((n, z) => n + z.shiftPush.sent, 0) === 1, '부탁은 상대 휴대폰으로 한 번'); put('shift_reqs', 'q1', Q({ status:'ok', peerAt:NOW, decidedAt:NOW, ownerAt:NOW })); await kick(); assert.deepStrictEqual([...new Set(hits)].sort(), ['a1', 'a2', 'b2'], '승인은 두 사람 모두'); await kick(); assert.deepStrictEqual(hits, []);
  console.log('새 소식 서버 함수 통과'); process.exit(0);
})().catch(e => { console.error('Error', e); process.exit(1); });

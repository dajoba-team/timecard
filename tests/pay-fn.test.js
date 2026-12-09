// 매월 1일 세무사 급여 내역 (v53): 서버 판단 규칙(pay.mjs) — 언제 '준비됨' 알림, 언제 Gmail 자동 보내기, 메일 내용
const assert = require('assert');
(async () => {
  const P = await import('../supabase/functions/tc-notyet-check/pay.mjs');
  const kst = (ds, hm) => new Date(`${ds}T${hm}:00+09:00`).getTime();
  const config = { storeName:'다잡아', tax:{ email:'tax@example.com', auto:true, hour:18 } };
  const snap = { subject:'[다잡아] 26년 11월 급여내역', text:'안녕하세요. 26년 11월 급여내역 보내드립니다.', csv:'﻿번호,구분\r\n1,미가입', file:'급여내역_2026-11.csv', n:3, total:4567890, otWait:2 };

  assert.strictEqual(P.prevYm('2026-12'), '2026-11'); assert.strictEqual(P.prevYm('2027-01'), '2026-12');
  // 12월 1일 오전 8시: 아직 아무것도
  let p = P.payPlan({ config, rep:{ snap }, now: kst('2026-12-01', '08:30') });
  assert.ok(p.ym === '2026-11' && !p.ready && !p.mail, '9시 전엔 없음');
  // 9시: 준비됨 알림만, 메일은 18시
  p = P.payPlan({ config, rep:{ snap }, now: kst('2026-12-01', '09:05') });
  assert.ok(p.ready && !p.mail, '9시 = 준비 알림');
  p = P.payPlan({ config, rep:{ snap }, now: kst('2026-12-01', '18:00') });
  assert.ok(p.ready && p.mail, '18시 = 자동 메일');
  // 보낼 내용(snap)이 없으면 메일 안 보냄 (태블릿이 꺼져 있었음) → 앱이 만들면 그다음 실행에
  p = P.payPlan({ config, rep:{}, now: kst('2026-12-01', '19:00') });
  assert.ok(p.ready && !p.mail, '내용 없으면 보내지 않음');
  // 이미 보낸 달 · 자동 끔 · 주소 없음 · 11일 이후
  assert.ok(!P.payPlan({ config, rep:{ snap, sentAt:1 }, now: kst('2026-12-01', '19:00') }).mail, '이미 보냄');
  assert.ok(!P.payPlan({ config:{ tax:{ ...config.tax, auto:false } }, rep:{ snap }, now: kst('2026-12-01', '19:00') }).mail, '자동 끔');
  assert.ok(!P.payPlan({ config:{ tax:{ ...config.tax, email:'잘못된주소' } }, rep:{ snap }, now: kst('2026-12-01', '19:00') }).mail, '주소 없음');
  assert.ok(P.payPlan({ config, rep:{ snap }, now: kst('2026-12-03', '08:00') }).mail, '1일에 못 보냈으면 2일 이후 아무 때나');
  p = P.payPlan({ config, rep:{ snap }, now: kst('2026-12-11', '10:00') });
  assert.ok(!p.ready && !p.mail, '11일부터는 안 함');
  // 알림 문구
  const r = P.readyPayload('2026-11', { snap }, config);
  assert.ok(r.title === '📮 11월 급여 내역이 준비됐어요' && r.body.includes('3명 · 세전 합계 4,567,890원') && r.body.includes('확인 안 한 추가근무 2건') && r.body.includes('18시에 세무사에게') && r.url === '/#work=tax', '준비 알림 내용');
  assert.ok(P.readyPayload('2026-11', {}, { tax:{ auto:false } }).body.includes('열어서 확인하고 보내'), '자동 끈 경우');
  // 메일
  const m = P.buildMail({ snap }, config, 'boss@gmail.com');
  assert.ok(m.from === 'boss@gmail.com' && m.to === 'tax@example.com' && m.subject === snap.subject && m.text === snap.text && m.attachments[0].filename === ' 급여내역_2026-11.csv'.trim() && m.attachments[0].content.startsWith('﻿'), '메일 내용 + 엑셀 첨부');
  assert.throws(() => P.buildMail({}, config, 'x'), /아직 없어요/);
  assert.deepStrictEqual(P.mailAddrs('a@b.com, 잘못; c@d.kr'), ['a@b.com', 'c@d.kr']);
  console.log('급여 내역 서버 규칙 통과');
})().catch(e => { console.error(e); process.exit(1); });

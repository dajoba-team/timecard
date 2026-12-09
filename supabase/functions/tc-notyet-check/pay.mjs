// 매월 1일 세무사 전달 급여 내역 (v53) — 판단 규칙만 (보내기는 index.ts, Gmail은 mail.mjs)
//   - 보낼 내용은 앱(태블릿·사장님 화면)이 reports/{지난달}.snap 에 미리 만들어 둠 { subject, text, csv, file, n, total, otWait, at }
//     (급여 계산이 앱에 있어서 서버는 계산하지 않고 그대로 보냄 · 앱이 매월 1~10일 10분마다 바뀐 게 있으면 새로 씀)
//   - 1일 오전 9시 이후: 사장님 휴대폰에 '지난달 급여 내역이 준비됐어요' 한 번 (config.opush.ev.pay)
//   - config.tax.auto + 세무사 메일 + snap 이 있으면: 1일 config.tax.hour(기본 18)시 이후 한 번 Gmail로 보냄 (1~10일 사이, 아직 안 보낸 달)
//   - tests/pay-fn.test.js 가 확인
import { kstDate } from "./rules.mjs";
import { kstHour } from "./backup.mjs";

export const PAY_READY_HOUR = 9, PAY_LAST_DAY = 10;
export const prevYm = ym => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); };
export const mailAddrs = s => String(s || "").split(/[,;\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
export const taxCfg = config => ({ email: "", auto: false, hour: 18, ...((config && config.tax) || {}) });
const won = n => Math.round(+n || 0).toLocaleString("ko-KR");

export function payPlan({ config, rep, now }) {
  const ds = kstDate(now), day = +ds.slice(8, 10), h = kstHour(now), ym = prevYm(ds.slice(0, 7)), t = taxCfg(config), r = rep || {};
  if (day > PAY_LAST_DAY || r.sentAt) return { ym, ready: false, mail: false };
  const hour = Math.min(23, Math.max(0, Math.round(+t.hour || 18)));
  return {
    ym, hour,
    ready: h >= PAY_READY_HOUR || day > 1,
    mail: !!t.auto && mailAddrs(t.email).length > 0 && !!(r.snap && r.snap.text) && (day > 1 || h >= hour),
  };
}
export function readyPayload(ym, rep, config) {
  const t = taxCfg(config), s = (rep && rep.snap) || null, m = +ym.slice(5, 7);
  const auto = t.auto && mailAddrs(t.email).length;
  const lines = [];
  if (s) lines.push(`${s.n}명 · 세전 합계 ${won(s.total)}원`);
  if (s && s.otWait) lines.push(`⚠️ 확인 안 한 추가근무 ${s.otWait}건 — 보내기 전에 확인해 주세요`);
  lines.push(auto ? (s ? `오늘 ${t.hour}시에 세무사에게 Gmail로 자동으로 보내요` : "가게 태블릿이나 앱을 열면 보낼 내용이 준비돼요") : "열어서 확인하고 보내 주세요");
  return { title: `📮 ${m}월 급여 내역이 준비됐어요`, body: lines.join("\n"), tag: "tc-pay", url: "/#work=tax" };
}
export const sentPayload = (ym, to) => ({ title: `📮 ${+ym.slice(5, 7)}월 급여 내역을 세무사에게 보냈어요`, body: `받는 곳: ${to}`, tag: "tc-pay", url: "/#work=tax" });
export const failPayload = (ym, err) => ({ title: `⚠️ ${+ym.slice(5, 7)}월 급여 내역을 보내지 못했어요`, body: `${String(err).slice(0, 120)}\n앱 → 근무·급여 → ④ 세무사 전달에서 다시 보내 주세요`, tag: "tc-pay", url: "/#work=tax" });
// Gmail로 보낼 메일 (첨부: 엑셀용 CSV, 한글 깨지지 않게 BOM 포함된 그대로)
export function buildMail(rep, config, from) {
  const s = rep.snap, to = mailAddrs(taxCfg(config).email);
  if (!s || !s.text) throw new Error("보낼 급여 내역이 아직 없어요 (앱에서 ④ 세무사 전달 화면을 한 번 열어 주세요)");
  if (!to.length) throw new Error("세무사 메일 주소가 없어요");
  return { from, to: to.join(", "), subject: s.subject || "급여내역", text: s.text, attachments: s.csv ? [{ filename: s.file || "급여내역.csv", content: s.csv, contentType: "text/csv; charset=utf-8" }] : [] };
}

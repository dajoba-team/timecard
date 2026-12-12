// 식자재 결제일 알림 (v61) — 판단 규칙만 (보내기는 index.ts)
//   - 1~2일 오전 9시 이후 한 번: '오늘은 N월 식자재 결제일이에요' (지난달 명세서 기준)
//   - 3~5일 오전 9시 이후 한 번: 아직 안 보낸 곳이 있으면 다시
//   - 사장님 휴대폰 알림이 켜져 있고 config.opush.ev.invpay 가 꺼져 있지 않을 때만
//   - 보낼 금액 규칙은 앱 public/invoice-core.js 의 settle() 과 같아요 (tests/invpay.test.js 가 같은지 확인)
import { kstDate } from "./rules.mjs";
import { kstHour } from "./backup.mjs";

export const INVPAY_HOUR = 9;
const won = n => Math.round(+n || 0).toLocaleString("ko-KR");
const prevYm = ym => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
export const nextYm = ym => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };
const toNum = v => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[,\s원₩]/g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
};
const norm = s => String(s || "").toLowerCase().replace(/[\s()\[\]{}·,.\-_/*]/g, "");
export const supplierKey = s => norm(String(s || "").replace(/\(\s*[주유]\s*\)|㈜|㈲|주식회사|유한회사|농업회사법인|영농조합법인/g, ""));
const digits = s => String(s || "").replace(/\D/g, "");

export function invpayPlan(now) {
  const ds = kstDate(now), day = +ds.slice(8, 10);
  if (kstHour(now) < INVPAY_HOUR) return null;
  const ym = prevYm(ds.slice(0, 7));
  if (day <= 2) return { ym, kind: "due" };
  if (day <= 5) return { ym, kind: "remind" };
  return null;
}
// invoices: tc_invoices 행들 (지난달 거래일자), sups: config_secret/suppliers.list, pay: config_secret/invpay_{달}
export function invpaySummary(invoices, ym, sups, pay) {
  const S = sups || {}, P = (pay && pay.items) || {}, g = new Map();
  for (const v of invoices || []) {
    if (!v || v.deleted_at || String(v.invoice_date || "").slice(0, 7) !== ym) continue;
    const k = supplierKey(v.supplier); if (!k) continue;
    if (!g.has(k)) g.set(k, []); g.get(k).push(v);
  }
  const out = { n: 0, total: 0, card: 0, noAcct: 0, acctCheck: 0, noBalance: 0, paid: 0 };
  for (const [k, list] of g) {
    list.sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date)) || String(a.created_at || "").localeCompare(String(b.created_at || "")));
    const bal = [...list].reverse().find(v => toNum(v.month_balance) !== null);
    const amount = Math.round((bal ? toNum(bal.month_balance) : list.reduce((t, v) => t + (toNum(v.grand_total) || 0), 0)) + (toNum(P[k] && P[k].adj) || 0));
    const sup = S[k] || null;
    if (sup && sup.method === "card") { out.card++; continue; }
    if (P[k] && P[k].paidAt) { out.paid++; continue; }
    if (amount <= 0) continue;
    out.n++; out.total += amount;
    if (!bal) out.noBalance++;
    if (!(sup && sup.bank && digits(sup.bank.acct) && sup.bank.code)) out.noAcct++;
    else if (sup.acctOk === false) out.acctCheck++;
  }
  return out;
}
export function invpayPayload(ym, s, kind) {
  const m = +ym.slice(5, 7), lines = [`보낼 곳 ${s.n}곳 · 합계 ${won(s.total)}원`];
  if (s.noAcct) lines.push(`⚠️ 계좌 없는 곳 ${s.noAcct}곳`);
  if (s.acctCheck) lines.push(`⚠️ 계좌가 바뀌어 확인할 곳 ${s.acctCheck}곳`);
  if (s.noBalance) lines.push(`월말 합계 없는 곳 ${s.noBalance}곳 (명세서 합계로 계산)`);
  lines.push("앱 → 식자재 명세서 → 결제에서 이체 파일을 받으세요");
  return { title: kind === "due" ? `💸 오늘은 ${m}월 식자재 결제일이에요` : `💸 ${m}월 식자재 결제가 아직 ${s.n}곳 남았어요`, body: lines.join("\n"), tag: "tc-invpay", url: "/#invpay" };
}

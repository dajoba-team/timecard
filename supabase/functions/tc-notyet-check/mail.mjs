// Gmail 보내기 (v53) — 사장님 Gmail '앱 비밀번호'로 smtp.gmail.com:465 (SSL)
//   secret: TC_GMAIL_USER (보내는 Gmail 주소), TC_GMAIL_APP_PASS (Google 계정 → 보안 → 앱 비밀번호 16자리)
//   Supabase Edge Function은 25·587번 포트를 막아서 465번(SSL)을 써요
import nodemailer from "npm:nodemailer@6.9.16";

export const gmailCreds = () => {
  const user = Deno.env.get("TC_GMAIL_USER") || "", pass = (Deno.env.get("TC_GMAIL_APP_PASS") || "").replace(/\s+/g, "");
  return user && pass ? { user, pass } : null;
};
export async function sendGmail(msg) {
  const c = gmailCreds();
  if (!c) throw new Error("Gmail 앱 비밀번호(TC_GMAIL_USER·TC_GMAIL_APP_PASS)가 아직 설정되지 않았어요");
  const tr = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: c.user, pass: c.pass } });
  try { await tr.sendMail({ ...msg, from: msg.from || c.user }); }
  catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/535|Username and Password not accepted|Invalid login/i.test(m)) throw new Error("Gmail이 로그인을 거절했어요 — 앱 비밀번호를 다시 확인해 주세요");
    throw new Error("Gmail로 보내지 못했어요: " + m.slice(0, 120));
  }
}

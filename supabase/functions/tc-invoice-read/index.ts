// 거래명세서 읽기 (Supabase Edge Function: tc-invoice-read)
//
// 타임카드 사장님 화면 '식자재 명세서' 메뉴가 스캔한 이미지(JPEG base64)를 보내면 Claude가 공급자·날짜·품목·합계를 JSON으로 읽어 돌려줘요.
// DB에는 아무것도 쓰지 않아요 (저장은 로그인한 화면이 직접). 이미지도 서버에 남기지 않아요.
//
// 요청 (POST JSON, 타임카드 권한(app_metadata.apps 에 "timecard") 있는 사장님 토큰 필요 · 직원 휴대폰 공용 계정은 거절)
//   { check: true }                         → AI 키가 들어 있는지만 확인 { ok, hasKey }
//   { image: "<base64>", mediaType: "image/jpeg" } → { ok, data, model, usage }
//
// 비밀 값: ANTHROPIC_API_KEY — 자동 번역(tc-translate)과 같은 키를 같이 써요 (따로 넣을 필요 없음).
//   아직 없으면 대표님이 직접: npx.cmd supabase@2.58.5 secrets set ANTHROPIC_API_KEY=<키> --project-ref mtnuwdcxjxpnrpggbfwc (채팅·메일로 보내지 않기)
// 배포: npx.cmd supabase@2.58.5 functions deploy tc-invoice-read --no-verify-jwt --use-api --project-ref mtnuwdcxjxpnrpggbfwc
//   (로그인 확인은 아래에서 직접 해요. DB 정책 tc_invoice_ok()와 같은 조건)
import Anthropic from "npm:@anthropic-ai/sdk@1.17.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const MODEL = "claude-opus-5-5";
const MAX_B64 = 8_000_000;   // 약 6MB 이미지
const TYPES = ["image/jpeg", "image/png", "image/webp"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

const num = { anyOf: [{ type: "number" }, { type: "null" }] };
export const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["supplier", "invoice_date", "doc_no", "items", "supply_total", "tax_total", "grand_total", "month_balance", "balance_label", "confidence", "warnings"],
  properties: {
    supplier: {
      type: "object", additionalProperties: false, required: ["name", "biz_no", "phone"],
      properties: { name: { type: "string" }, biz_no: { type: "string" }, phone: { type: "string" } },
    },
    invoice_date: { type: "string", description: "YYYY-MM-DD, 모르면 빈 문자열" },
    doc_no: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["name", "spec", "unit", "qty", "unit_price", "amount", "tax", "note"],
        properties: {
          name: { type: "string" }, spec: { type: "string" }, unit: { type: "string" },
          qty: num, unit_price: num, amount: num, tax: num, note: { type: "string" },
        },
      },
    },
    supply_total: num, tax_total: num, grand_total: num,
    month_balance: num,
    balance_label: { type: "string" },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    warnings: { type: "array", items: { type: "string" } },
  },
};

export const SYSTEM = `You read Korean supplier invoices (거래명세서 / 거래명세표) photographed by a restaurant owner, and return their contents as JSON matching the given schema.

The restaurant (반포식스 서울시청점) is the buyer (공급받는자). The supplier (공급자) is the food or goods vendor that issued the invoice. Put the supplier's company name, business registration number (사업자등록번호, digits and hyphens as printed) and phone in "supplier"; never put the buyer there. Use "" for anything not printed.

Line items: one entry per product row, top to bottom, exactly as printed. Skip rows that are blank, subtotals (소계), totals (합계/총계), carried-over balances (전잔액/이월/미수금) or deposits (입금). Keep the product name (품목/품명) and the specification (규격, such as 1kg, 10개입, 박스) in separate fields, and the unit (단위, such as kg, EA, 박스, 봉) in "unit".

Numbers: plain numbers without commas or currency signs. Quantities may have decimals (for example 2.5 kg). Copy unit price (단가), amount (금액/공급가액) and per-line tax (세액) as printed; use null for an empty cell or a column the invoice does not have. Do not calculate values that are not printed. If a value is crossed out and corrected by hand, use the corrected value and add a warning. If a cell is unreadable, use null and add a warning naming the row.

invoice_date: the transaction date (거래일자, 일자, 작성일) as YYYY-MM-DD. If the year is not printed, take it from elsewhere on the document; if it still cannot be determined, return "" and add a warning.

Totals: supply_total = 공급가액 합계, tax_total = 세액 합계, grand_total = 합계금액/총액 for this invoice only (not an outstanding balance). Use null if not printed.

Month-end balance: the owner photographs mainly the last invoice of each month, and the most important number on it is the cumulative amount the restaurant owes the supplier, usually printed near the bottom with a label such as 총합계, 총 잔액, 잔액, 현잔액, 총 미수금, 미수금, 채권 잔액, 외상 잔액, 당월 누계 or 월 합계 (often 전잔액 + this invoice − 입금). Put that amount in month_balance and its label exactly as printed in balance_label. If several such amounts are printed, choose the final amount still owed after everything (the last balance), and add a warning listing the other labelled amounts with their values. Copy it as printed; do not calculate it. If no such amount is printed, use null and "". Never put this balance in grand_total.

If the photo shows two copies side by side (공급자 보관용 and 공급받는자 보관용), read only one copy. If it is not an invoice, or is too blurry to read, return empty items, confidence "low" and a warning saying so.

warnings: short notes in Korean for the owner, such as rows you were unsure about. confidence: how sure you are that every row and total is correct.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST로 보내 주세요" }, 405);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "로그인이 필요해요" }, 401);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const { data: who, error: authErr } = await sb.auth.getUser(token);
  const user = who?.user;
  // DB 정책 tc_invoice_ok()와 같은 조건: 타임카드 권한(apps에 "timecard") 있고, 직원 휴대폰 공용 계정이 아님
  const apps = Array.isArray(user?.app_metadata?.apps) ? user!.app_metadata.apps : [];
  if (authErr || !user || !apps.includes("timecard") || user.app_metadata?.tc_role === "phone") return json({ error: "이 계정으로는 쓸 수 없어요 (사장님 계정만)" }, 403);

  let body: { check?: boolean; image?: string; mediaType?: string } = {};
  try { body = await req.json(); } catch { return json({ error: "요청 형식이 잘못됐어요" }, 400); }

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (body.check) return json({ ok: true, hasKey: !!apiKey });
  if (!apiKey) return json({ error: "AI 키가 아직 없어요. ANTHROPIC_API_KEY 를 넣어 주세요 (자동 번역과 같은 키).", code: "no_key" }, 503);

  const image = String(body.image || "").replace(/^data:[^,]+,/, "");
  const mediaType = TYPES.includes(String(body.mediaType)) ? String(body.mediaType) as "image/jpeg" | "image/png" | "image/webp" : "image/jpeg";
  if (!image) return json({ error: "사진이 없어요" }, 400);
  if (image.length > MAX_B64) return json({ error: "사진이 너무 커요 (6MB 이하)" }, 413);

  const client = new Anthropic({ apiKey });
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",   // 안전 검사로 거절되면 Anthropic이 권하는 다른 모델로 한 번 더
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          { type: "text", text: "이 거래명세서를 읽어 주세요." },
        ],
      }],
    });
    if (res.stop_reason === "refusal") return json({ error: "AI가 이 사진을 읽지 않았어요. 다시 찍어 주세요.", code: "refusal" }, 422);
    if (res.stop_reason === "max_tokens") return json({ error: "품목이 너무 많아 끝까지 못 읽었어요. 사진을 나눠 찍어 주세요.", code: "too_long" }, 422);
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    let data: unknown;
    try { data = JSON.parse(text); } catch { return json({ error: "AI 답을 읽지 못했어요. 다시 시도해 주세요.", code: "bad_json" }, 502); }
    return json({ ok: true, data, model: res.model, usage: res.usage });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "AI 키가 맞지 않아요. Supabase Secrets 의 ANTHROPIC_API_KEY 를 확인해 주세요.", code: "bad_key" }, 502);
    if (e instanceof Anthropic.PermissionDeniedError) return json({ error: "AI 계정에 권한이 없어요 (결제 수단·잔액 확인).", code: "denied" }, 502);
    if (e instanceof Anthropic.RateLimitError) return json({ error: "AI가 잠시 바빠요. 1분 뒤 다시 눌러 주세요.", code: "rate" }, 429);
    if (e instanceof Anthropic.BadRequestError) return json({ error: "AI가 이 요청을 받지 않았어요: " + e.message, code: "bad_request" }, 400);
    if (e instanceof Anthropic.APIError) return json({ error: `AI 서버 오류 (${e.status}). 잠시 뒤 다시 시도해 주세요.`, code: "api" }, 502);
    return json({ error: "AI에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.", code: "network" }, 502);
  }
});

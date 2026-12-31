// 직원 휴대폰 알림 규칙 (v46, Edge Function과 시험이 함께 씀. Deno·Node 모두 돌아가는 순수 JS)
//
// 앱이 직원마다 strikes/{직원} 문서에 무단 지각 횟수를 적어 둠 (public/index.html lateStrikes와 같은 계산):
//   { staffId, name, count, limit, lates:[날짜], lastLate, resetOn, ack }
// 서버는 그 문서를 보고 두 가지 알림을 보냄 (같은 알림은 months/{YYYY-MM}/alerts 표시로 한 번만)
//   1. 지각 경고: 오늘 지각이 기록되면 바로 — 1회(한 번 더 하면 2회) = 약한 경고, 한 번 더 하면 퇴사 기준 = 강한 경고
//   2. 출근 전 알림: 지각이 1회 이상 쌓인 직원에게 정해진 출근 시각 N분 전 (기본 60분)
// 지각이 없는 직원에게는 아무것도 안 보냄. resetOn이 지났으면(한 달 지각 없음) 0회로 봄

import { kstDate, kstAt, schedFor, assignees } from "./rules.mjs";

export const PUSH_DEFAULT = { on: true, pre: true, before: 60 };
const LATE_DEFAULT = { since: "2026-12-01", limit: 3 };   // 앱 DEFAULT_CONFIG.lateRule과 같게
export const pushCfg = config => ({ ...PUSH_DEFAULT, ...((config && config.push) || {}) });
const lateCfg = config => ({ ...LATE_DEFAULT, ...((config && config.lateRule) || {}) });
export const ruleLive = (config, ds) => { const s = lateCfg(config).since; return !!s && ds >= s; };
export const liveCount = (sk, ds) => !sk || !(+sk.count > 0) || (sk.resetOn && sk.resetOn <= ds) ? 0 : +sk.count;
// 1회(한 번 더 해도 기준 아래) = 약한 경고, 한 번 더 하면 기준 = 강한 경고, 기준 이상 = 기준 도달
export const warnLevel = (count, limit) => count < 1 ? null : count >= limit ? "over" : count + 1 >= limit ? "strong" : "weak";

const md = ds => { const [, m, d] = String(ds).split("-").map(Number); return { ko: `${m}월 ${d}일`, vi: `${d}/${m}` }; };

// 1. 지각 경고: 오늘 기록된 지각 (lastLate = 오늘). key에 횟수가 들어가서 하루 두 번 지각해도 각각 한 번씩
export function warnPushEvents({ config = {}, strikes = {}, staff = [], now }) {
  const ds = kstDate(now), P = pushCfg(config);
  if (!P.on || !ruleLive(config, ds)) return [];
  const byId = new Map(staff.map(s => [s.id, s]));
  const out = [];
  for (const [id, sk] of Object.entries(strikes)) {
    const st = byId.get(sk.staffId || id) || { id, name: sk.name || "직원" };
    if (st.active === false || sk.lastLate !== ds) continue;
    const count = liveCount(sk, ds), level = warnLevel(count, +sk.limit || lateCfg(config).limit);
    if (level) out.push({ kind: "warn", st, sk, count, level, key: `pw_${st.id}_${count}_${ds}` });
  }
  return out;
}

// 2. 출근 전 알림: 지각 1회 이상 + 오늘 근무 + 아직 출근 안 함 + 출근 before분 전 ~ 출근 시각
export function preShiftEvents({ config = {}, strikes = {}, staff = [], punches = {}, now, shifts = {} }) {
  const ds = kstDate(now), P = pushCfg(config);
  if (!P.on || !P.pre || !ruleLive(config, ds)) return [];
  const before = Math.max(5, +P.before || 60) * 60000;
  const out = [];
  for (const st of staff) {
    if (st.active === false) continue;
    const sk = strikes[st.id], count = liveCount(sk, ds);
    if (!count) continue;
    const p = punches[st.id + "_" + ds], sc = schedFor(st, ds, p, shifts);   // 근무 바꾸기 반영 (v47)
    if (!sc || (p && (p.kind === "leave" || p.in))) continue;
    const sStart = kstAt(ds, sc.start);
    if (now >= sStart - before && now < sStart) out.push({ kind: "pre", st, sk, sc, count, level: warnLevel(count, +sk.limit || lateCfg(config).limit), key: `pp_${st.id}_${ds}` });
  }
  return out;
}

// 알림 내용 (베트남어 먼저, 한국어 함께 — 직원 대부분 베트남 사람)
export function pushPayload(ev, config = {}) {
  const limit = +ev.sk?.limit || lateCfg(config).limit, n = ev.count, r = ev.sk?.resetOn ? md(ev.sk.resetOn) : null;
  const reset = r ? { ko: ` ${r.ko}까지 지각이 없으면 0회로 돌아가요.`, vi: ` Không đi muộn đến ${r.vi} thì về 0 lần.` } : { ko: "", vi: "" };
  if (ev.kind === "pre") {
    const t = ev.sc.start;
    const line = ev.level === "weak"
      ? { vi: `Đi muộn ${n}/${limit} lần. Hãy đến sớm 5 phút để chuẩn bị!`, ko: `지각 ${n}/${limit}회 — 5분 일찍 와서 준비해 주세요!` }
      : { vi: `🚨 Đi muộn ${n}/${limit} lần — thêm 1 lần nữa là cho nghỉ việc!`, ko: `🚨 지각 ${n}/${limit}회 — 한 번 더 하면 퇴사 기준이에요!` };
    if (ev.level === "over") { line.vi = `🚨 Đi muộn ${n}/${limit} lần — đã đến mức cho nghỉ việc.`; line.ko = `🚨 지각 ${n}/${limit}회 — 퇴사 기준에 닿았어요.`; }
    return { title: `⏰ Hôm nay vào ca ${t} · 오늘 ${t} 출근`, body: `${line.vi}\n${line.ko}`, strong: ev.level !== "weak", tag: "tc-pre", url: "/" };
  }
  if (ev.level === "weak") return {
    title: `⚠️ Chú ý đi muộn (${n} lần) · 지각 주의 (${n}회)`,
    body: `Bạn đã đi muộn ${n} lần. Thêm 1 lần nữa là ${n + 1} lần — hãy chú ý!${reset.vi}\n지각이 ${n}회 기록됐어요. 한 번 더 하면 ${n + 1}회예요 — 주의해 주세요!${reset.ko}`,
    strong: false, tag: "tc-warn", url: "/",
  };
  if (ev.level === "strong") return {
    title: `🚨 Cảnh báo đi muộn (${n} lần) · 지각 경고 (${n}회)`,
    body: `Bạn đã đi muộn ${n} lần. Thêm 1 lần nữa là ${limit} lần = cho nghỉ việc!${reset.vi}\n지각이 ${n}회예요. 한 번 더 하면 ${limit}회 = 퇴사 기준이에요!${reset.ko}`,
    strong: true, tag: "tc-warn", url: "/",
  };
  return {
    title: `🚨 Đi muộn ${n} lần · 무단 지각 ${n}회`,
    body: `Đã đến mức cho nghỉ việc theo quy định. Hãy nói chuyện với chủ quán.\n규정상 퇴사 처리 기준에 닿았어요. 사장님과 꼭 이야기해 주세요.`,
    strong: true, tag: "tc-warn", url: "/",
  };
}

// ===== 새 공지 · 지시 · 근무 규정 (v65) =====
// 사장님 화면이 저장할 때 남긴 pushAt(알리기로 한 시각)만 봄 → 예전 것이나 '알리지 않고 고침'은 안 보냄. 최근 1시간 것만, 같은 알림은 직원마다 한 번
//   tasks/{id}.pushAt (고쳐서 다시 올리면 새 시각) · config.rules.items[].pushAt · config.rules.news { at, ko, vi } (지각 규칙 숫자를 바꿈)
//   checklists/{목록}.items[] { once, pushAt, pushTo:[직원] } (📣 오늘만 지시하기)
export const NEWS_WINDOW = 60 * 60000;
export function newsEvents({ config = {}, tasks = {}, checklists = {}, staff = [], now }) {
  const ds = kstDate(now), out = [], live = staff.filter(s => s.active !== false).map(s => s.id), on = new Set(live);
  const fresh = at => +at > 0 && +at <= now + 60000 && now - at <= NEWS_WINDOW;
  const add = (kind, id, at, sids, x) => { const to = [...new Set(sids)].filter(s => on.has(s)); if (to.length) out.push({ kind, id, at: +at, sids: to, key: `pn_${id}_${at}`, ...x }); };
  for (const [id, t] of Object.entries(tasks)) {
    if (!t || t.active === false || !fresh(t.pushAt)) continue;
    add(t.kind === "notice" ? "notice" : "task", id, t.pushAt, assignees(t, staff).map(s => s.id),
      { edited: +t.repostAt === +t.pushAt, ko: t.title, vi: t.titleVi, subKo: t.body, subVi: t.bodyVi, due: t.kind === "notice" ? "" : t.due || "" });
  }
  const R = config.rules || {};
  if (R.on !== false) {
    for (const x of R.items || []) if (x && x.ko && x.on !== false && fresh(x.pushAt)) add("rule", x.id, x.pushAt, live, { edited: !!x.pushEdit, ko: x.ko, vi: x.vi, subKo: x.sub, subVi: x.subVi });
    if (R.news && R.news.ko && fresh(R.news.at)) add("rule", "auto", R.news.at, live, { edited: true, ko: R.news.ko, vi: R.news.vi });
  }
  for (const l of Object.values(checklists)) for (const i of (l && l.items) || [])
    if (i && i.once === ds && !i.off && fresh(i.pushAt)) add("today", i.id, i.pushAt, i.pushTo || [], { ko: i.title, vi: i.titleVi });
  return out.sort((a, b) => a.at - b.at);
}
const NEWS_HEAD = {
  notice: ["📢 Thông báo mới · 새 공지", "📢 Thông báo đã thay đổi · 공지가 바뀌었어요"],
  task: ["📌 Việc mới · 새 지시", "📌 Việc đã thay đổi · 지시가 바뀌었어요"],
  rule: ["📋 Quy định mới · 새 근무 규정", "📋 Quy định thay đổi · 근무 규정이 바뀌었어요"],
  today: ["📌 Việc hôm nay · 오늘 할 일", "📌 Việc hôm nay · 오늘 할 일"],
};
const short = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
export function newsPayload(ev) {
  const line = (title, sub, due) => short(title, 80) + (due ? ` (${due})` : "") + (sub ? ` — ${short(sub, 90)}` : "");
  const ko = line(ev.ko, ev.subKo, ev.due && `${ev.due}까지`), vi = ev.vi ? line(ev.vi, ev.subVi || "", ev.due && `trước ${ev.due}`) : "";
  return { title: NEWS_HEAD[ev.kind][ev.edited ? 1 : 0], body: vi && vi !== ko ? `${vi}\n${ko}` : ko, strong: ev.kind === "task" || ev.kind === "today",
    tag: `tc-news-${ev.id}`, url: `/#news=${ev.kind === "rule" ? "rules" : ev.kind === "today" ? "check" : encodeURIComponent(ev.id)}` };
}

// ===== 근무 바꾸기·휴무 신청 (v72): 부탁받은 직원 · 부탁한 직원에게 =====
// 앱 shift_reqs/{id} 를 보고, 최근 1시간 안에 일어난 일만. 같은 일은 직원마다 한 번 (key + 직원)
//   ask 부탁 받음(모두에게 물은 것은 아직 답 안 한 사람만) · yes 상대가 수락 · done ⚡ 바로 바뀜 · ok 사장님 승인 · no 거절 · undo 되돌림 · cancel 부탁 취소
const VDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], KDAY = ["일", "월", "화", "수", "목", "금", "토"];
const shWhen = (ds, sc) => { const [y, m, d] = String(ds).split("-").map(Number), w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(), t = sc ? ` ${sc.start}–${sc.end}` : ""; return { ko: `${m}/${d}(${KDAY[w]})${t}`, vi: `${VDAY[w]} ${d}/${m}${t}` }; };
export function shiftPushEvents({ config = {}, reqs = {}, staff = [], now }) {
  if (config.shift && config.shift.on === false) return [];
  const out = [], today = kstDate(now), on = new Set(staff.filter(s => s.active !== false).map(s => s.id));
  const fresh = at => +at > 0 && +at <= now + 60000 && now - at <= NEWS_WINDOW;
  const add = (kind, id, r, at, sids) => { const to = [...new Set(sids)].filter(s => s && on.has(s)); if (to.length) out.push({ kind, id, r, at: +at, sids: to, key: `ps_${id}_${kind}_${at}` }); };
  for (const [id, r] of Object.entries(reqs)) {
    if (!r || !r.from || !r.date) continue;
    const swap = r.type === "swap";
    if (r.status === "peer" && r.date >= today && fresh(r.createdAt)) add("ask", id, r, r.createdAt, r.to ? [r.to] : (r.toAll || []).filter(s => !(r.noBy || []).includes(s)));
    if (r.status === "owner" && swap && fresh(r.peerAt)) add("yes", id, r, r.peerAt, [r.from]);
    if (r.status === "post" && fresh(r.peerAt)) add("done", id, r, r.peerAt, [r.from]);
    if (r.status === "ok" && !r.seen && fresh(r.decidedAt)) { add("ok", id, r, r.decidedAt, [r.from]); if (swap) add("okto", id, r, r.decidedAt, [r.to]); }
    if (r.status === "no" && fresh(r.decidedAt)) { add("no", id, r, r.decidedAt, [r.from]); if (swap && r.ownerAt) add("noto", id, r, r.decidedAt, [r.to]); }
    if (r.status === "cancel" && r.undoneAt && fresh(r.undoneAt)) add("undo", id, r, r.undoneAt, [r.from, swap && r.to]);
    else if (r.status === "cancel" && swap && fresh(r.decidedAt)) add("cancel", id, r, r.decidedAt, [r.to]);
  }
  return out.sort((a, b) => a.at - b.at);
}
// 거절 사유 (앱 SH_NO 와 같은 이름)
const NO_VI = { staff: "Thiếu người làm", busy: "Hôm đó quán đông", also: "Hôm đó đã có người nghỉ", late: "Lần sau hãy báo sớm hơn" };
export function shiftPushPayload(ev, staff = []) {
  const r = ev.r, nm = (id, n) => n || (staff.find(s => s.id === id) || {}).name || "직원", f = nm(r.from, r.fromName), t = nm(r.to, r.toName), w = shWhen(r.date, r.fromSc), b = r.back ? shWhen(r.back, r.backSc) : null, leave = r.type === "leave";
  const post = r.mode === "post", note = r.ownerNote ? ` — ${short(r.ownerNote, 80)}` : "", noteVi = NO_VI[r.noWhy] ? ` Lý do: ${NO_VI[r.noWhy]}.` : "", of = r.offer ? shWhen(r.offer, r.fromSc) : null;
  const X = {
    ask: [post ? "⚡ Nhờ làm thay gấp · 급한 근무 부탁" : "🙋 Nhờ làm thay · 근무 부탁이 왔어요",
      `${f} nhờ ${r.all && !r.to ? "ai đó " : "bạn "}làm thay ca ${w.vi}.${b ? ` Đổi lại ${f} làm ca ${b.vi} của bạn.` : ""} Bấm để trả lời!`,
      `${f}님이 ${w.ko} 근무를 부탁했어요.${b ? ` 대신 ${b.ko} 근무는 ${f}님이 해요.` : ""}${r.all && !r.to ? " 먼저 수락한 사람이 맡아요." : ""} 눌러서 답해 주세요!`],
    yes: ["👍 Đồng nghiệp đã đồng ý · 상대가 수락했어요", `${t} sẽ làm thay ca ${w.vi}. Đang chờ chủ quán duyệt.`, `${t}님이 ${w.ko} 근무를 대신하기로 했어요. 사장님 승인을 기다려요.`],
    done: ["✅ Đã đổi ca · 근무가 바뀌었어요", `${t} làm thay ca ${w.vi}. Lịch đã đổi.`, `${t}님이 ${w.ko} 근무를 대신해요. 근무표도 바뀌었어요.`],
    ok: leave ? ["🌴 Đã duyệt nghỉ · 휴무 승인", `Bạn được nghỉ ${w.vi}.${of ? ` Làm bù ${of.vi}.` : ""}`, `${w.ko} 쉬어도 돼요.${of ? ` 대신 ${of.ko}에 일해 주세요.` : ""}`] : ["✅ Đã duyệt đổi ca · 근무 바꾸기 승인", `${t} làm thay ca ${w.vi}.${b ? ` Bạn làm ca ${b.vi}.` : ""}`, `${w.ko} 근무는 ${t}님이 대신해요.${b ? ` 나는 ${b.ko}에 일해요.` : ""}`],
    okto: ["✅ Đã duyệt đổi ca · 근무 바꾸기 승인", `Bạn làm ca ${w.vi} thay ${f}.${b ? ` Ca ${b.vi} thì ${f} làm.` : ""}`, `${w.ko}에 ${f}님 대신 일해 주세요.${b ? ` ${b.ko} 근무는 ${f}님이 해요.` : ""}`],
    no: r.ownerAt || leave ? [`❌ ${leave ? "Không duyệt nghỉ · 휴무 신청 거절" : "Không duyệt đổi ca · 근무 바꾸기 거절"}`, `Chủ quán không duyệt ${w.vi}. Lịch giữ nguyên.${noteVi}`, `${w.ko} 요청이 거절됐어요. 원래 근무표 그대로예요.${note}`]
      : ["😥 Chưa đổi được ca · 근무를 못 바꿨어요", `Chưa có người làm thay ca ${w.vi}. Hãy nhờ người khác hoặc báo chủ quán.`, `${w.ko} 근무를 대신할 사람을 못 찾았어요. 다른 분께 부탁하거나 사장님께 말해 주세요.${note}`],
    noto: ["❌ Không duyệt đổi ca · 근무 바꾸기 거절", `Bạn không cần làm thay ca ${w.vi}.`, `${w.ko} 근무는 대신하지 않아도 돼요. 원래 근무표 그대로예요.`],
    undo: ["↩️ Lịch trở lại như cũ · 근무표를 되돌렸어요", `Chủ quán đã trả lịch ${w.vi} về như cũ.`, `사장님이 ${w.ko} 근무를 원래대로 되돌렸어요.`],
    cancel: ["↩️ Đã hủy nhờ làm thay · 근무 부탁 취소", `${f} đã hủy nhờ ca ${w.vi}.`, `${f}님이 ${w.ko} 근무 부탁을 취소했어요.`],
  }[ev.kind];
  return { title: X[0], body: `${X[1]}\n${X[2]}`, strong: ev.kind === "ask" || ev.kind === "undo", tag: `tc-shift-${ev.id}`, url: "/#news=shift" };
}

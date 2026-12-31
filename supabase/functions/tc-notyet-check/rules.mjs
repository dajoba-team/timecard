// 미출근 판단 규칙 (Edge Function과 시험이 함께 씀. Deno·Node 모두에서 돌아가는 순수 JS)
//
// public/index.html의 dayCalc / schedFor와 같은 규칙이에요. 앱 규칙을 바꾸면 여기도 같이 고쳐야 해요.
// (tests/notyet.test.js가 두 규칙이 같은 답을 내는지 확인해요)
//
// 미출근 = 오늘 근무날(근무표·입사/퇴사일 기준) + 휴무 처리 없음 + 출근 기록 없음
//          + (정해진 출근 시각 + 지각 봐주는 분)이 지났고 + 아직 정해진 퇴근 시각 전
// 시간은 모두 한국시간(UTC+9) 기준이에요.

const KST = 9 * 3600 * 1000;
const pad = n => String(n).padStart(2, "0");
export const hm2min = s => { const [h, m] = String(s || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
export const kstDate = ms => new Date(ms + KST).toISOString().slice(0, 10);              // "2026-11-12"
export const kstAt = (ds, hhmm) => Date.parse(ds + "T00:00:00+09:00") + hm2min(hhmm) * 60000;
export const weekday = ds => new Date(ds + "T00:00:00Z").getUTCDay();                    // 0 = 일요일
export const fmtT = ms => { const d = new Date(ms + KST); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); };

// shifts: { "직원id_날짜": { sc|null } } 사장님이 승인한 근무 바꾸기 (v47, 앱 shifts/ 문서)
export function schedFor(st, ds, p, shifts) {
  if (p && p.sched !== undefined) return p.sched;
  const ov = shifts && shifts[st.id + "_" + ds];
  if (ov) return ov.sc ? { start: ov.sc.start, end: ov.sc.end, brk: +ov.sc.brk || 0 } : null;
  if (st.hireDate && ds < st.hireDate) return null;
  if (st.endDate && ds > st.endDate) return null;
  const s = st.sched && st.sched[weekday(ds)];
  return s && s.on ? { start: s.start, end: s.end, brk: +s.brk || 0 } : null;
}

// config: config/main 문서, staff: [{ id, ...문서 }], punches: { "직원id_날짜": 기록 }, now: ms
// → [{ st, sc, sStart, sEnd }] 지금 미출근인 직원
export function notyetList({ config = {}, staff = [], punches = {}, now, shifts = {} }) {
  const ds = kstDate(now);
  const grace = (config.graceMin === undefined ? 5 : (+config.graceMin || 0)) * 60000;
  const out = [];
  for (const st of staff) {
    if (st.active === false) continue;
    const p = punches[st.id + "_" + ds];
    const sc = schedFor(st, ds, p, shifts);
    if (!sc) continue;
    if (p && (p.kind === "leave" || p.in)) continue;
    const sStart = kstAt(ds, sc.start);
    let sEnd = kstAt(ds, sc.end);
    if (sEnd <= sStart) sEnd += 86400000;
    if (now > sStart + grace && now <= sEnd) out.push({ st, sc, sStart, sEnd });
  }
  return out;
}

// ===== 출근·퇴근 알림 =====
// 최근 windowMs 안에 찍힌 출근·퇴근 (서버가 5분마다 + 앱이 찍을 때 바로 부름. 같은 건은 표시(alerts)로 한 번만)
// punches: { "직원id_날짜": 기록 } (오늘·어제), staff: [{ id, ... }]
// → [{ kind:'in'|'out', st, p, t, key }]  key = 중복 방지 표시 id
export const EVENT_WINDOW = 60 * 60000;
export function punchEvents({ staff = [], punches = {}, now, windowMs = EVENT_WINDOW }) {
  const byId = new Map(staff.map(s => [s.id, s]));
  const out = [];
  for (const [id, p] of Object.entries(punches)) {
    if (!p || p.kind === "leave" || p.edited) continue;   // 사장님이 고친 기록은 알리지 않음
    const st = byId.get(p.staffId) || { id: p.staffId, name: p.name || "직원" };
    for (const kind of ["in", "out"]) {
      const t = +p[kind] || 0;
      if (t && t <= now + 60000 && now - t <= windowMs) out.push({ kind, st, p, t, key: `${kind}_${id}` });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
const punchLine = e => {
  const p = e.p, tags = [];
  if (e.kind === "in" && p.lateMin) tags.push(`지각 ${p.lateMin}분`);
  if (p[e.kind + "Via"] === "phone") tags.push("휴대폰");
  if (p[e.kind + "By"] === "master") tags.push("사장님 대리 입력");
  const g = p[e.kind + "Geo"];
  if (g && g.out) tags.push(`가게 밖 ${g.dist != null ? g.dist + "m" : ""}`.trim());
  else if (g && g.ex && g.far) tags.push("외근");
  if (p[e.kind + "Photo"] === null) tags.push("사진 없음");
  const time = e.kind === "in" ? `출근 ${fmtT(e.t)}` : `퇴근 ${fmtT(e.t)}${p.in ? ` (출근 ${fmtT(p.in)})` : ""}`;
  return `• ${e.kind === "in" ? "🟦" : "⬜"} ${e.st.name}${e.st.position ? ` (${e.st.position})` : ""}: ${time}${tags.length ? ` · ${tags.join(" · ")}` : ""}`;
};
export function punchMessage(storeName, events) {
  const ins = events.filter(e => e.kind === "in").length, outs = events.length - ins;
  const head = events.length === 1 ? `${events[0].st.name} ${events[0].kind === "in" ? "출근" : "퇴근"}` : [ins && `출근 ${ins}명`, outs && `퇴근 ${outs}명`].filter(Boolean).join(" · ");
  return [`*[${storeName || "우리 가게"}] ${head}*`, ...events.map(punchLine)].join("\n");
}

// ===== 업무 지시·사진 보고 알림 =====
// public/index.html의 assignees / appliesOn과 같은 규칙 (tests/slack-events.test.js가 확인)
export function assignees(t, staff = []) {
  const tg = t.target || { mode: "all" }, list = staff.filter(s => s.active !== false);
  if (tg.mode === "pos") return list.filter(s => s.position === tg.pos);
  if (tg.mode === "staff") return list.filter(s => (tg.ids || []).includes(s.id));
  return list;
}
export function appliesOn(t, ds) {
  if (t.kind !== "task" || !t.start || ds < t.start) return false;
  if (t.repeat === "daily") return true;
  if (t.repeat === "days") return (t.days || []).includes(weekday(ds));
  return ds === t.start;
}
// 추가근무 요청·보고 (v27): 사장님 확인을 기다리는(pending) 것 중 최근에 보낸 것. key에 종류·보낸 시각을 넣어
// '미리 요청' → 퇴근 때 '먼저 하고 보고'로 바뀌거나 다시 요청하면 또 알림. ots: { "직원_날짜": 문서 }
const OT_REASON_KO = { busy: "손님 많음", close: "마감 청소", prep: "재료 손질", cover: "동료 대신", etc: "기타" };
const minKo = m => { m = Math.max(0, Math.round(+m || 0)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}시간 ${r}분` : `${h}시간`) : `${r}분`; };
export function otEvents({ ots = {}, now, windowMs = EVENT_WINDOW }) {
  const out = [];
  for (const [id, o] of Object.entries(ots)) {
    const t = +o.at || 0;
    if (o.status === "pending" && t && t <= now + 60000 && now - t <= windowMs) out.push({ id, o, t, key: `ot_${id}_${o.kind}_${t}` });
  }
  return out.sort((a, b) => a.t - b.t);
}
export function otMessage(storeName, events, { staff = [] } = {}) {
  const byId = new Map(staff.map(s => [s.id, s]));
  const name = e => byId.get(e.o.staffId)?.name || "직원";
  const head = events.length === 1 ? `${name(events[0])} 추가근무 ${events[0].o.kind === "pre" ? "요청" : "보고"}` : `추가근무 요청·보고 ${events.length}건`;
  return [
    `*[${storeName || "우리 가게"}] ⏱ ${head}*`,
    ...events.map(e => {
      const o = e.o, why = [OT_REASON_KO[o.reason], o.note ? `“${String(o.noteKo || o.note).slice(0, 80)}”` : ""].filter(Boolean).join(" · ");
      return `• ${name(e)}: ${o.kind === "pre" ? `+${minKo(o.reqMin)} 미리 요청${o.until ? ` (퇴근 ${o.until}까지)` : ""}` : `${minKo(o.reqMin)} 더 일함 (먼저 하고 보고)${o.okMin ? ` · 이미 승인 ${minKo(o.okMin)}` : ""}`}${why ? ` · ${why}` : ""}`;
    }),
    "",
    "사장님 화면 → 현황 맨 위 '확인할 추가근무'에서 [승인] / [시간 바꿔 승인] / [거절]을 눌러 주세요. 승인한 시간만 급여에 들어가요.",
  ].join("\n");
}
// 보고 도착: 확인 대기(sent) 보고 중 최근에 보낸 것. key에 회차를 넣어 '다시 보내기'도 알림
// reports: { "업무_직원_날짜": 보고 }
export function reportEvents({ reports = {}, now, windowMs = EVENT_WINDOW }) {
  const out = [];
  for (const [id, r] of Object.entries(reports)) {
    const t = +r.sentAt || 0;
    if ((r.status || "sent") === "sent" && t && t <= now + 60000 && now - t <= windowMs) out.push({ id, r, t, key: `rep_${id}_${r.round || 1}` });
  }
  return out.sort((a, b) => a.t - b.t);
}
export function reportMessage(storeName, events, { tasks = {}, staff = [] } = {}) {
  const byId = new Map(staff.map(s => [s.id, s]));
  const head = events.length === 1 ? `${byId.get(events[0].r.staffId)?.name || "직원"} 업무 보고 도착` : `업무 보고 ${events.length}건 도착`;
  return [
    `*[${storeName || "우리 가게"}] ${head}*`,
    ...events.map(e => `• ${byId.get(e.r.staffId)?.name || "직원"}: ${tasks[e.r.taskId]?.title || "업무"} · 사진 ${(e.r.photos || []).length}장 · ${fmtT(e.t)}${(e.r.round || 1) > 1 ? ` · ${e.r.round}번째` : ""}${e.r.oldPhoto ? " · 앨범 사진 섞임" : ""}${e.r.note ? `\n   “${String(e.r.note).slice(0, 80)}”` : ""}`),
    "",
    "사장님 화면 → 업무 보고에서 사진을 보고 [확인] 또는 [다시 요청]을 눌러 주세요.",
  ].join("\n");
}
// 오픈·점심 체크리스트 (v63): 항목마다 보내면 하루 57번이라, ① 한 사람이 자기 몫을 다 보냈을 때 ② 전체가 끝났을 때 ③ '다시 해 주세요'를 다시 보냈을 때만
// 계산(지금 담당·완료)은 앱과 같은 check-core.js (CC). days·items·swaps: 그 달 문서 { id: data }
export function checkEvents({ CC, days = {}, items = {}, swaps = {}, now, windowMs = EVENT_WINDOW }) {
  const out = [], ds = kstDate(now), fresh = t => t && t <= now + 60000 && now - t <= windowMs;
  for (const day of Object.values(days)) {
    if (!day || day.date !== ds || !(day.items || []).length) continue;
    const base = `${day.checkId}_${ds}`, dones = {};
    for (const i of day.items) { const d = items[`${base}_${i.id}`]; if (d && d.doneBy) dones[i.id] = d; }
    const list = Object.entries(swaps).filter(([, r]) => r && r.checkId === day.checkId && r.date === ds).map(([id, r]) => ({ id, ...r }));
    const { holder } = CC.replay(day, list, dones), done = i => CC.isDone(dones[i.id]), n = day.items.filter(done).length;
    for (const i of day.items) { const d = dones[i.id]; if (done(i) && (d.round || 1) > 1 && fresh(+d.doneAt)) out.push({ kind: "redo", day, item: i, sid: d.doneBy, t: +d.doneAt, key: `ckr_${base}_${i.id}_${d.round}` }); }
    if (n === day.items.length) {
      const t = Math.max(...day.items.map(i => +dones[i.id].doneAt || 0)), last = day.items.find(i => +dones[i.id].doneAt === t);
      if (fresh(t) && !(dones[last.id].round > 1)) out.push({ kind: "all", day, n, photos: day.items.filter(i => dones[i.id].photo).length, total: day.items.length, t, key: `ckall_${base}` });
      continue;   // 마지막 사람의 '내 몫 끝'은 전체 완료 알림 하나로
    }
    // 이미 한 번 전체가 끝났다가 '다시 해 주세요'로 되돌아온 경우: 사람별 알림은 보내지 않음 (전체 완료를 벌써 알렸음)
    const end = Math.max(0, ...Object.values(dones).map(d => +d.doneAt || 0));
    if (day.items.every(i => dones[i.id] && (done(i) || +dones[i.id].checkedAt > end))) continue;
    for (const sid of new Set(Object.values(dones).map(d => d.doneBy))) {
      if (day.items.some(i => !done(i) && holder[i.id] === sid)) continue;
      const mine = day.items.filter(i => done(i) && dones[i.id].doneBy === sid); if (!mine.length) continue;
      const t = Math.max(...mine.map(i => +dones[i.id].doneAt || 0));
      if (fresh(t)) out.push({ kind: "mine", day, sid, mine: mine.length, photos: mine.filter(i => dones[i.id].photo).length, n, total: day.items.length, t, key: `ck_${base}_${sid}` });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
export function checkMessage(storeName, events, { staff = [] } = {}) {
  const nm = id => staff.find(s => s.id === id)?.name || "직원";
  const line = e => e.kind === "all" ? `✅ ${e.day.name} 완료 (${e.n}/${e.total}) · ${fmtT(e.t)}`
    : e.kind === "redo" ? `🔁 ${nm(e.sid)}: ‘${e.item.title}’ 다시 보냄 · ${fmtT(e.t)}`
    : `${nm(e.sid)}: ${e.day.name} 맡은 일 ${e.mine}개 완료${e.photos ? ` · 사진 ${e.photos}장` : ""} · ${fmtT(e.t)} (전체 ${e.n}/${e.total})`;
  const head = events.length > 1 ? `체크리스트 확인 요청 ${events.length}건` : events[0].kind === "all" ? `${events[0].day.name} 완료` : `${nm(events[0].sid)} 체크리스트 확인 요청`;
  return [`*[${storeName || "우리 가게"}] ${head}*`, ...events.map(e => `• ${line(e)}`), "", events.some(e => e.photos || e.kind === "redo") ? "사장님 화면 → 업무 보고 → 체크리스트에서 사진을 한눈에 보고 확인해 주세요." : "사장님 화면 → 업무 보고 → 체크리스트에서 볼 수 있어요."].join("\n");
}
// 마감 지남: 오늘 해당하는 사진 보고 업무 중 마감 시각이 지났는데 보고 안 한 직원이 있는 것 (업무·날짜당 한 번)
// '다시 요청'을 받고 아직 안 보낸 직원도 포함. 마감 뒤에 만든 업무는 알리지 않음
export function dueEvents({ tasks = {}, staff = [], reports = {}, now }) {
  const ds = kstDate(now), out = [];
  for (const [id, t] of Object.entries(tasks)) {
    if (t.active === false || !t.due || !appliesOn(t, ds)) continue;
    const dueAt = kstAt(ds, t.due);
    if (now <= dueAt || (t.createdAt && t.createdAt > dueAt)) continue;
    const missing = assignees(t, staff).filter(st => { const r = reports[`${id}_${st.id}_${ds}`]; return !r || r.status === "redo"; });
    if (missing.length) out.push({ id, t, missing, key: `due_${id}_${ds}` });
  }
  return out;
}
export function dueMessage(storeName, events) {
  return [
    `*[${storeName || "우리 가게"}] 업무 마감 지남*`,
    ...events.map(e => `• ${e.t.title} (${e.t.due}까지): ${e.missing.map(s => s.name).join(", ")} 아직 안 보냄`),
  ].join("\n");
}

export function notyetMessage(storeName, items, now) {
  const head = items.length === 1 ? `${items[0].st.name} 미출근` : `${items.length}명 미출근`;
  return [
    `*[${storeName || "우리 가게"}] ${head}*`,
    ...items.map(i => `• ${i.st.name}${i.st.position ? ` (${i.st.position})` : ""}: 출근 ${i.sc.start} 예정인데 ${fmtT(now)} 현재 출근 기록이 없어요.`),
    "",
    "연락해 보시거나, 쉬는 날이면 사장님 화면 → 출퇴근 기록에서 ‘휴무 처리’ 해 주세요.",
    "_가게 태블릿 인터넷이 끊겨 있었다면 실제로는 출근했을 수도 있어요._",
  ].join("\n");
}

// ===== 근무 바꾸기·휴무 신청 알림 (v47) =====
// 앱 shift_reqs/ 문서 중 사장님이 처리할 것: owner(승인 요청), post(⚡ 먼저 바꾸고 보고 — 이미 반영됨, 확인 필요)
// 처음 한 번 바로 알리고, 처리할 때까지 remindHours마다 다시 알림 (한국시간 밤 10시~아침 8시는 쉼, 그 근무날이 지나면 그만)
// key: sh_{id}_{상태} (처음) / sh_{id}_{상태}_r{n} (n번째 다시 알림)
const KDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const shDay = ds => { const [, m, d] = String(ds).split("-").map(Number); return `${m}/${d}(${KDAYS[weekday(ds)]})`; };
const shSc = sc => sc ? ` ${sc.start}–${sc.end}` : "";
export function shiftEvents({ reqs = {}, now, remindHours = 3 }) {
  const ds = kstDate(now), hour = new Date(now + KST).getUTCHours();
  const iv = Math.max(1, +remindHours || 3) * 3600000, out = [];
  for (const [id, r] of Object.entries(reqs)) {
    if (!r || (r.status !== "owner" && r.status !== "post")) continue;
    const since = +(r.peerAt || r.createdAt) || now;
    out.push({ id, r, kind: r.status, remind: 0, key: `sh_${id}_${r.status}` });
    const n = Math.floor((now - since) / iv);
    if (n >= 1 && r.date >= ds && hour >= 8 && hour < 22) out.push({ id, r, kind: r.status, remind: n, key: `sh_${id}_${r.status}_r${n}` });
  }
  return out;
}
export function shiftLine(r, staff = []) {
  const nm = id => (staff.find(s => s.id === id) || {}).name;
  const f = r.fromName || nm(r.from) || "직원", t = r.toName || nm(r.to) || "직원", why = r.reason ? ` · ${r.reason}` : "";
  if (r.type === "leave") return `${r.urgent ? "🚨 *긴급 요청* · " : ""}🌴 *${f}* 휴무 신청 · ${shDay(r.date)}${shSc(r.fromSc)}${why}${r.offer ? ` · 🤝 대신 ${shDay(r.offer)}에 근무할 수 있어요` : ""}`;
  const back = r.back ? ` · 대신 ${shDay(r.back)}${shSc(r.backSc)}은 ${f}님이 근무 (맞바꾸기)` : "";
  return `${r.status === "post" ? "⚡ 먼저 바꾸고 보고" : "🔄 근무 바꾸기 승인 요청"} · *${f}* → *${t}* · ${shDay(r.date)}${shSc(r.fromSc)} 근무를 ${t}님이 대신${back}${why}`;
}
export function shiftMessage(storeName, events, { staff = [] } = {}) {
  const fresh = [], again = new Map();
  for (const e of events) { if (e.remind) again.set(e.id, e); else fresh.push(e); }
  for (const e of fresh) again.delete(e.id);   // 처음 알리는 건 다시 알림에 또 넣지 않음
  const lines = [`*[${storeName}] 📅 근무 바꾸기·휴무*`];
  if (fresh.length) lines.push(...fresh.map(e => shiftLine(e.r, staff)));
  if (again.size) {
    lines.push("", `⏰ *아직 처리하지 않은 요청 ${again.size}건* (다시 알림)`);
    lines.push(...[...again.values()].map(e => "• " + shiftLine(e.r, staff)));
  }
  const needOk = events.some(e => e.kind === "owner"), needSeen = events.some(e => e.kind === "post");
  lines.push("", `사장님 화면 → *근무표* 탭에서 ${[needOk && "승인·거절", needSeen && "확인·되돌리기"].filter(Boolean).join(" / ")} 해 주세요. 처리할 때까지 다시 알려 드려요.`);
  return lines.join("\n");
}

// ===== 사장님 ↔ 직원 메시지 (v48) =====
// 앱 msgs/ 문서: { sid(직원), from:'owner'|'staff', text, tr(번역), lang:'ko'|'vi', kind:'msg'|'task', at }
// 최근 1시간 안의 새 메시지 → 받는 사람 휴대폰 알림 (사장님 → 직원 휴대폰 / 직원 → 사장님 휴대폰·슬랙). 같은 건 한 번만
export const MSG_WINDOW = 60 * 60000;
export function msgEvents({ msgs = {}, now, windowMs = MSG_WINDOW }) {
  const out = [];
  for (const [id, m] of Object.entries(msgs)) {
    if (!m || !m.sid || !m.text) continue;
    const t = +m.at || 0;
    if (t && t <= now + 60000 && now - t <= windowMs) out.push({ id, m, key: `msg_${id}` });
  }
  return out.sort((a, b) => a.m.at - b.m.at);
}
const koOf = m => m.lang === "ko" ? m.text : (m.tr || m.text);
const viOf = m => m.lang === "vi" ? m.text : (m.tr || m.text);
const cut = (s, n = 160) => { s = String(s || ""); return s.length > n ? s.slice(0, n) + "…" : s; };
// 사장님 → 직원 휴대폰 (베트남어 먼저, 한국어 함께)
export function msgPayloadStaff(m) {
  const task = m.kind === "task";
  const vi = viOf(m), ko = koOf(m);
  return { title: task ? "📌 Việc cần làm · 사장님 업무 지시" : "💬 Chủ quán · 사장님 메시지", body: vi === ko ? cut(vi) : `${cut(vi)}\n${cut(ko, 100)}`, strong: task, tag: "tc-msg", url: "/" };
}
// 직원 → 사장님 휴대폰 (한국어, 번역이면 원문 함께)
export function msgPayloadOwner(m, staff = []) {
  const name = (staff.find(s => s.id === m.sid) || {}).name || "직원", ko = koOf(m);
  return { title: `💬 ${name}`, body: ko === m.text ? cut(ko) : `${cut(ko)}\n(원문: ${cut(m.text, 100)})`, tag: `tc-msg-${m.sid}`, url: `/#chat=${encodeURIComponent(m.sid)}` };   // 누르면 그 직원 대화가 열림 (v50)
}
// 직원 → 사장님 슬랙
export function msgMessage(storeName, events, { staff = [] } = {}) {
  const nm = sid => (staff.find(s => s.id === sid) || {}).name || "직원";
  return [`*[${storeName}] 💬 직원 메시지*`, ...events.map(e => { const ko = koOf(e.m); return `*${nm(e.m.sid)}*: ${ko}${ko !== e.m.text ? `  _(원문: ${e.m.text})_` : ""}`; }), "", "사장님 화면 → 현황 → 직원 이름을 누르면 답장할 수 있어요."].join("\n");
}

// ===== 직원 메시지 다시 알림 (v50) =====
// 직원 → 사장님 메시지를 사장님이 안 읽으면(readAt 없음) 사장님 휴대폰을 정한 간격마다 다시 울림.
// config.opush.rep = { n: 다시 울릴 횟수(0 = 끄기, -1 = 읽을 때까지), every: 분(5분 단위, 서버가 5분마다 확인), night: 밤 10시~아침 8시엔 쉬기 }
// 직원마다 안 읽은 글을 한 묶음으로: 첫 안 읽은 글 id로 표시(months/{그 글의 달}/alerts/pmr_{id}_{k}), 사장님이 그 직원 대화를 열면(readAt) 멈춤.
// '읽을 때까지'도 첫 글부터 12시간이 지나면 멈춤 (밤새 울리지 않게 하는 안전장치)
export const REP_DEFAULT = { n: -1, every: 10, night: true };
export const REP_MAX_MS = 12 * 3600000;
export const repCfg = op => ({ ...REP_DEFAULT, ...((op && op.rep) || {}) });
export const isNightKst = now => { const h = new Date(now + KST).getUTCHours(); return h >= 22 || h < 8; };
// sent: { [첫 글 id]: { count: 이미 다시 보낸 횟수, last: 마지막으로 보낸 시각 } }
export function msgRepeatEvents({ msgs = {}, now, rep = REP_DEFAULT, sent = {} }) {
  const R = { ...REP_DEFAULT, ...rep }, n = +R.n;
  if (!n || (R.night && isNightKst(now))) return [];
  const every = Math.max(5, +R.every || 10) * 60000, slack = 60000;   // 예약 실행이 몇십 초 늦거나 빨라도 건너뛰지 않게 1분 여유
  const by = new Map();
  for (const [id, m] of Object.entries(msgs)) {
    if (!m || m.from !== "staff" || m.readAt || !m.sid) continue;
    const t = +m.at || 0;
    if (!t || t > now + 60000 || now - t > REP_MAX_MS) continue;
    if (!by.has(m.sid)) by.set(m.sid, []);
    by.get(m.sid).push({ id, m });
  }
  const out = [];
  for (const [sid, list] of by) {
    list.sort((a, b) => a.m.at - b.m.at);
    const first = list[0], s = sent[first.id] || { count: 0, last: 0 };
    if (n > 0 && s.count >= n) continue;
    const last = Math.max(+s.last || 0, ...list.map(x => +x.m.at));   // 새 글이 오면 그 글 알림이 이미 울렸으니 거기서부터 다시 셈
    if (now - last < every - slack) continue;
    const k = s.count + 1;
    out.push({ sid, first, list, k, n, key: `pmr_${first.id}_${k}`, ym: kstDate(+first.m.at).slice(0, 7) });
  }
  return out;
}
export function msgRepeatPayload(ev, staff = []) {
  const name = (staff.find(s => s.id === ev.sid) || {}).name || "직원", latest = ev.list[ev.list.length - 1].m, cnt = ev.list.length;
  return {
    title: `🔔 ${name} 메시지 ${cnt}건 · 아직 안 읽음`,
    body: `${cut(koOf(latest))}\n${ev.n > 0 ? `다시 알림 ${ev.k}/${ev.n}` : `다시 알림 ${ev.k}번째 · 읽을 때까지 울려요`} — 눌러서 확인해 주세요`,
    strong: true, tag: `tc-msg-${ev.sid}`, url: `/#chat=${encodeURIComponent(ev.sid)}`,
  };
}

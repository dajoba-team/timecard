// scripts 공용: .env 읽기, Supabase 클라이언트, 백업 JSON ↔ docs 행 변환
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// 환경변수 우선, 없으면 프로젝트 루트 .env
export const loadEnv = () => {
  const file = path.join(ROOT, ".env");
  const env = Object.fromEntries(
    (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "")
      .split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#") && l.includes("="))
      .map(l => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")])
  );
  return {
    url: process.env.SUPABASE_URL || env.SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY,
  };
};

export const connect = async () => {
  const { url, key } = loadEnv();
  if (!url || !key) { console.error("❌ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY가 필요해요 (.env 또는 환경변수)"); process.exit(1); }
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false } });
};

export const DOCS = "tc_docs";   // 장부와 같은 프로젝트라 타임카드 자원은 tc 접두어

export const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
export const chunks = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

// 삭제되지 않은 tc_docs 행 전체
export const fetchDocs = async sb => {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = check(await sb.from(DOCS).select("collection,id,data").is("deleted_at", null)
      .order("collection").order("id").range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
};

// 서버(Edge Function)가 스스로 쓰는 문서: 백업에 없고, 옮기기에서 건드리지 않음
//   status/*  마지막 슬랙 알림·백업 결과,  months/{YYYY-MM}/alerts/*  알림 중복 방지 표시
export const isServerDoc = collection => collection === "status" || /^months\/\d{4}-\d{2}\/alerts$/.test(collection);

// 다시 옮길 때(--force) 지워야 할 문서: 서버에는 있는데 새 백업에는 없는 것 (서버 전용 문서 제외)
// serverRows: [{collection, id}], fileRows: backupToDocs().rows → [{collection, id}]
export const staleDocs = (serverRows, fileRows) => {
  const keep = new Set(fileRows.map(r => r.collection + "/" + r.id));
  return serverRows.filter(r => !isServerDoc(r.collection) && !keep.has(r.collection + "/" + r.id))
    .map(r => ({ collection: r.collection, id: r.id }));
};

// 키 순서와 무관하게 비교 (DB jsonb는 키 순서를 바꿔 돌려줌)
const sortDeep = v => Array.isArray(v) ? v.map(sortDeep) : v && typeof v === "object" ? Object.keys(v).sort().reduce((a, k) => (a[k] = sortDeep(v[k]), a), {}) : v;
export const canon = o => JSON.stringify(sortDeep(o));

// 앱 상태는 { id: 문서id, ...문서내용 } 모양 → 문서내용에서 id를 뺀다
const body = o => { const { id, ...rest } = o; return JSON.parse(JSON.stringify(rest)); };

// v58: 주민번호·개인 번호·계좌 → staff_secret/{id}, 관리 번호·마스터 번호 → config_secret/main (직원 휴대폰이 못 읽는 칸)
// 백업 파일에는 staff[]·config 안에 합쳐져 있어서, 되살릴 때 나눠 넣어요. (public/index.html, backup.mjs와 같은 목록)
export const SECRET_STAFF = ["pin", "rrn", "bank"];
export const SECRET_CFG = ["ownerPin", "masterPin"];
export const PIN_MOVED = "moved";   // 직원 문서에 남기는 빈칸 표시 (예전 판 태블릿이 번호 없이 들여보내지 않게). 나머지 칸은 null
const splitSecret = (o, keys) => {
  const pub = {}, sec = {};
  for (const [k, v] of Object.entries(o)) { if (!keys.includes(k)) pub[k] = v; else if (v != null && !(k === "pin" && v === PIN_MOVED)) sec[k] = v; }
  if (Object.keys(sec).length) for (const k of keys) pub[k] = k === "pin" ? PIN_MOVED : null;
  return [pub, sec];
};

// 타임카드 '전체 백업(.json)' → docs 행 목록 + 검사 결과
// 백업 모양 (index.html BACT.bkAll, 서버 자동 백업 backup.mjs): { app, format, exportedAt, config, ownerSign, staff[], punches{ym:[]}, contracts[], reports{ym:{}},
//   extra:{ tasks[], task_reads[], task_reports{ym:[]} } }
export const backupToDocs = backup => {
  const problems = [], notes = [], rows = [];
  if (!backup || backup.app !== "가게 타임카드 백업") problems.push("타임카드 전체 백업 파일이 아니에요 (app 값이 다름)");
  if (backup && backup.format !== 1) problems.push("모르는 백업 형식이에요 (format " + (backup && backup.format) + ")");
  if (problems.length) return { rows, problems, notes };

  const add = (collection, id, data) => {
    if (!id || /\//.test(id)) { problems.push("잘못된 문서 id: " + collection + "/" + id); return; }
    rows.push({ collection, id: String(id), data });
  };

  if (backup.config && typeof backup.config === "object" && Object.keys(backup.config).length) {
    const [pub, sec] = splitSecret(JSON.parse(JSON.stringify(backup.config)), SECRET_CFG);
    add("config", "main", pub);
    if (Object.keys(sec).length) add("config_secret", "main", sec);
  }
  else notes.push("가게 설정이 비어 있어요 (기본값으로 시작)");

  // 사장님 서명: 원래 { data, at } 이었는데 백업에는 data만 있어서 at은 백업 시각으로 채움
  if (backup.ownerSign) add("config", "sign", { data: backup.ownerSign, at: Date.parse(backup.exportedAt) || Date.now() });

  for (const s of backup.staff || []) {
    const [pub, sec] = splitSecret(body(s), SECRET_STAFF);
    add("staff", s.id, pub);
    if (Object.keys(sec).length) add("staff_secret", s.id, sec);
  }

  let photoRefs = 0;
  for (const [ym, list] of Object.entries(backup.punches || {})) {
    if (!/^\d{4}-\d{2}$/.test(ym)) { problems.push("잘못된 달: " + ym); continue; }
    for (const p of list || []) {
      if (p.inPhoto) photoRefs++;
      if (p.outPhoto) photoRefs++;
      add(`months/${ym}/punches`, p.id, body(p));
    }
  }
  if (photoRefs) notes.push("출퇴근 사진 번호 " + photoRefs + "개는 기록에 남지만 사진 파일은 옮기지 않아요 (화면에서 깨진 사진으로 보임)");

  for (const c of backup.contracts || []) add("contracts", c.id, body(c));
  for (const [ym, r] of Object.entries(backup.reports || {})) add("reports", ym, JSON.parse(JSON.stringify(r)));

  // 업무 지시·사진 보고 (v19부터 extra에 들어감, 예전 백업에는 없음)
  const ex = backup.extra || {};
  for (const t of ex.tasks || []) add("tasks", t.id, body(t));
  for (const r of ex.task_reads || []) add("task_reads", r.id, body(r));
  for (const [ym, list] of Object.entries(ex.task_reports || {})) {
    if (!/^\d{4}-\d{2}$/.test(ym)) { problems.push("잘못된 달: " + ym); continue; }
    for (const r of list || []) add(`months/${ym}/task_reports`, r.id, body(r));
  }
  // 추가근무 요청·승인(v27), 이달의 우수직원·칭찬·축하 반응(v24~26) — 예전 백업에는 없음
  for (const c of ["ot", "awards", "praise", "award_reacts", "badges", "thanks", "checklists"]) for (const r of ex[c] || []) add(c, r.id, body(r));   // 배지·고마워요 (v32)

  // 오픈·점심 체크리스트 (v63): 달별 분장 사본·완료·바꾸기
  for (const kind of ["check_days", "check_items", "check_swaps"]) for (const [ym, list] of Object.entries(ex[kind] || {})) {
    if (!/^\d{4}-\d{2}$/.test(ym)) { problems.push("잘못된 달: " + ym); continue; }
    for (const r of list || []) add(`months/${ym}/${kind}`, r.id, body(r));
  }

  // 중복 검사
  const seen = new Set();
  for (const r of rows) { const k = r.collection + "/" + r.id; if (seen.has(k)) problems.push("중복 문서: " + k); seen.add(k); }

  // 백업 안의 개수와 맞는지
  const c = backup.counts || {};
  const punchCount = rows.filter(r => /^months\/\d{4}-\d{2}\/punches$/.test(r.collection)).length;
  if (c.staff != null && c.staff !== (backup.staff || []).length) problems.push(`직원 수가 백업 표시(${c.staff})와 달라요`);
  if (c.punches != null && c.punches !== punchCount) problems.push(`출퇴근 기록 수가 백업 표시(${c.punches})와 달라요 (${punchCount})`);
  if (c.contracts != null && c.contracts !== (backup.contracts || []).length) problems.push(`계약서 수가 백업 표시(${c.contracts})와 달라요`);

  return { rows, problems, notes };
};

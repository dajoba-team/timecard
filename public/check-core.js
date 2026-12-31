// ============================================================
// 오픈·점심 체크리스트 (v63) — 화면과 상관없는 계산만 모은 파일
//   브라우저 window.CheckCore / node require / 서버 함수(tc-notyet-check, 슬랙 알림) 셋이 같은 계산을 써요.
//   ⚠ supabase/functions/tc-notyet-check/check-core.js 는 이 파일의 똑같은 사본이에요 (고치면 같이 복사 — tests/check-core.test.js가 확인).
//   1) 청소 순번: 날짜로 계산 (자동 작업 없음)   2) 그날 분장 사본   3) 바꾸기를 적용한 '지금 담당'   4) 바꿀 수 있는지 확인
//   5) 처음 넣을 할 일 (이슈 #1의 표 + v63.2 직원들이 정한 분장·저녁 준비)
// ============================================================
(function () {
  "use strict";
  const DAY = 86400000, KST = 9 * 3600000;
  const kstDay = ms => new Date(ms + KST).toISOString().slice(0, 10);
  const num = ds => Math.round(Date.parse(ds + "T00:00:00Z") / DAY);          // 날짜 → 날 번호
  const day = n => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (ds, n) => day(num(ds) + n);
  const weekday = ds => new Date(num(ds) * DAY).getUTCDay();                   // 0 = 일요일
  const monOf = ds => addDays(ds, -((weekday(ds) + 6) % 7));                   // 그 주 월요일
  const mod = (a, n) => ((a % n) + n) % n;

  // ---------- 1) 청소 순번 ----------
  // rotation.plans: [{ from: 이 배정을 쓰기 시작하는 월요일, start: 1주차 월요일, order: [직원 1, 2, 3], on }]
  const plansOf = rot => ((rot && rot.plans) || []).filter(p => p && p.from && Array.isArray(p.order)).slice().sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  function planFor(rot, ds) {
    const m = monOf(ds);
    let hit = null;
    for (const p of plansOf(rot)) if (p.from <= m) hit = p;
    return hit;
  }
  // 몇 주차인지 0·1·2 (끄면 늘 0 = 1주차 배정)
  const weekIdx = (plan, ds) => (plan.on === false ? 0 : mod(Math.round((num(monOf(ds)) - num(monOf(plan.start || plan.from))) / 7), Math.max(1, plan.order.length)));
  // 그날 구역마다 누구인지: { A: 직원, B: 직원, C: 직원 }  — 매주 한 구역씩 옮겨 감
  function whoOn(rot, ds, keys) {
    const p = planFor(rot, ds), out = {};
    keys.forEach((k, i) => { out[k] = p ? p.order[mod(i - weekIdx(p, ds), p.order.length)] || "" : ""; });
    return out;
  }
  const zoneOf = (rot, ds, keys, sid) => { const w = whoOn(rot, ds, keys); return keys.find(k => w[k] === sid) || ""; };
  // 새 배정 넣기: 그 월요일부터 새 것만. 그 전 주는 그대로
  const addPlan = (rot, plan) => ({ ...(rot || {}), plans: [...plansOf(rot).filter(p => p.from < plan.from), plan] });

  // 매주 돌리기 켜기·끄기 (v66): 이번 주 담당은 그대로 두고, 끄면 그대로 고정 · 켜면 다음 월요일부터 한 구역씩. 지난 주와 예약해 둔 새 배정도 그대로
  // 이번 주 배정이 아직 없으면(다음 주부터 시작·직원을 안 고름) 예약해 둔 것만 고정하고, 고른 적이 없으면 off로 적어 둠 (v68)
  function turnOn(rot, ds) { const p = planFor(rot, ds) || plansOf(rot)[0]; return p ? p.on !== false : !(rot && rot.off); }
  function setTurn(rot, ds, on) {
    const m = monOf(ds), cur = planFor(rot, ds);
    const at = (p, from) => ({ from, start: from, order: p.order.map((_, i) => p.order[mod(i - weekIdx(p, from), p.order.length)]), on });
    const all = plansOf(rot);
    return { ...(rot || {}), off: !on, plans: [...all.filter(p => p.from < m), ...(cur ? [at(cur, m)] : []), ...all.filter(p => p.from > m).map(p => at(p, p.from))] };
  }

  // 목록의 그날 담당: 고정 담당(role.fixed, 저녁 준비)은 고른 사람 그대로, 나머지는 순번대로
  function whoFor(list, rot, ds) {
    const roles = (list && list.roles) || [], w = whoOn(rot, ds, roles.filter(r => !r.fixed).map(r => r.key));
    return Object.fromEntries(roles.map(r => [r.key, r.fixed ? r.sid || "" : w[r.key]]));
  }

  // ---------- 2) 그날 분장 ----------
  const byOrder = (a, b) => (+a.order || 0) - (+b.order || 0) || (String(a.id) < String(b.id) ? -1 : 1);
  const appliesOn = (list, ds) => !!list && list.active !== false && (!(list.days || []).length || list.days.includes(weekday(ds)));
  // 표의 줄 순서 (v64): 사장님이 옮긴 자리(no) → 직원들이 만든 엑셀의 줄 순서 → 직접 넣은 일은 맨 뒤. 직원 화면도 같은 순서
  const noOf = i => (i.no != null ? +i.no : ROW[i.id] || 1000 + (+i.order || 0));
  const bySheet = (a, b) => noOf(a) - noOf(b) || (String(a.id) < String(b.id) ? -1 : 1);
  const areaOf = i => (i.area ? [i.area, i.areaVi || i.area] : AREAS[AREA_ID[i.id]] || ["", ""]);
  // 사진 방식: must 매일 사진 / pick 랜덤 후보 / none 안 받음
  const shotMode = i => (i.rule || i.photo === false ? "none" : i.must ? "must" : "pick");
  // 랜덤 사진 (v66: 사장님이 켰을 때만. 꺼져 있으면 사진은 '매일 꼭'과 그때그때 요청한 일만). 켜면 한 사람이 한 목록에서 보내는 수 (99 = 모두)
  const PER = 2, perOf = list => (!list || !list.rand ? 0 : list.per != null ? +list.per : PER);
  function hash(str) { let h = 2166136261; for (let n = 0; n < str.length; n++) { h ^= str.charCodeAt(n); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); return (h ^ (h >>> 16)) >>> 0; }
  // 랜덤이지만 날짜·목록으로 정해져서 어느 휴대폰에서 봐도 같은 일이 뽑힘. rows: [{ id, who }] → 뽑힌 id
  function pickIds(rows, need, salt) {
    const by = new Map(), out = new Set(), key = new Map(rows.map(r => [r.id, hash(salt + "|" + r.id)]));
    for (const r of rows) by.set(r.who, [...(by.get(r.who) || []), r]);
    for (const [who, xs] of by) xs.sort((a, b) => (a.late ? 1 : 0) - (b.late ? 1 : 0) || key.get(a.id) - key.get(b.id)).slice(0, Math.max(0, need(who))).forEach(r => out.add(r.id));
    return out;
  }
  // 한 사람에게 계속 맡긴 일(i.sid)은 '@직원' 담당으로 넣음 → 순번이 돌아도 그대로
  function makeDay(list, rot, ds) {
    const who = whoFor(list, rot, ds), roles = (list.roles || []).map(r => ({ key: r.key, label: r.label || "", labelVi: r.labelVi || "", ...(r.fixed ? { fixed: true } : {}) })), keys = new Set(roles.map(r => r.key));
    const src = (list.items || []).filter(i => keys.has(i.role) && !i.off && (!i.once || i.once === ds)).sort(bySheet);
    for (const i of src) if (i.sid && !who["@" + i.sid]) { who["@" + i.sid] = i.sid; roles.push({ key: "@" + i.sid, label: "따로 맡은 일", labelVi: "Việc giao riêng", fixed: true }); }
    const roleOf = i => (i.sid ? "@" + i.sid : i.role), per = perOf(list);
    const picks = pickIds(src.filter(i => shotMode(i) === "pick").map(i => ({ id: i.id, who: who[roleOf(i)] || roleOf(i) })), () => per, `${ds}|${list.id}`);
    const items = src.map(i => {
      const m = shotMode(i), [area, areaVi] = areaOf(i);
      return { id: i.id, role: roleOf(i), area, areaVi, title: i.title || "", titleVi: i.titleVi || "", min: +i.min || 0, photo: m === "must" || picks.has(i.id), ...(i.rule ? { rule: true } : {}), ...(i.once ? { once: true } : {}) };
    });
    return { checkId: list.id, date: ds, name: list.name || "", nameVi: list.nameVi || "", roles, who, items };
  }
  // 이미 시작한 오늘 목록을 지금 설정에 맞추기: 끝낸 일은 지우지 않고, 부탁해 둔 사진은 그대로. 달라진 것이 없으면 null
  function syncDay(day, list, rot, dones) {
    const want = makeDay(list, rot, day.date), old = new Map(day.items.map(i => [i.id, i])), mode = new Map((list.items || []).map(i => [i.id, shotMode(i)]));
    const sent = id => { const d = dones && dones[id]; return !!d && (!!d.photo || isRedo(d)); }, rand = perOf(list) > 0;   // 랜덤을 끄면 아직 안 보낸 랜덤 사진은 안 받음
    const items = want.items.map(w => { const o = old.get(w.id), m = mode.get(w.id); return { ...w, photo: m === "must" || !!(o && o.ask) || (m === "pick" && !!o && o.photo !== false && (rand || sent(w.id))), ...(o && o.ask ? { ask: true } : {}) }; });   // ask: 사장님이 콕 집어 부탁한 사진
    const ids = new Set(items.map(i => i.id)), keep = day.items.filter(i => !ids.has(i.id) && dones && dones[i.id]);
    items.push(...keep);
    const roles = [...want.roles, ...(day.roles || []).filter(r => !want.roles.some(w => w.key === r.key) && keep.some(i => i.role === r.key))], who = { ...want.who };
    for (const r of roles) if (!(r.key in who)) who[r.key] = (day.who || {})[r.key] || "";
    const next = { name: want.name, nameVi: want.nameVi, roles, who, items };
    const sig = d => JSON.stringify([d.items.map(i => [i.id, i.role, i.title, i.titleVi || "", +i.min || 0, i.photo !== false, i.area || ""]), (d.roles || []).map(r => [r.key, r.label, (d.who || {})[r.key] || ""])]);
    return sig(next) === sig(day) ? null : next;
  }
  // 다시 뽑기: 이미 보낸 사진은 그대로 두고, 아직 안 한 일 중에서 (될수록 지금과 다른 일로) 새로 뽑음
  function reroll(day, list, holder, dones, salt) {
    const src = new Map((list.items || []).map(i => [i.id, i])), per = perOf(list), d = i => dones[i.id], modeOf = i => (src.has(i.id) ? shotMode(src.get(i.id)) : "none");
    const kept = i => !!d(i) && i.photo !== false && (!!d(i).photo || isRedo(d(i))), whoOf = i => (d(i) ? d(i).doneBy : holder[i.id] || i.role), used = {};
    for (const i of day.items) if (kept(i) && !i.ask && modeOf(i) === "pick") used[whoOf(i)] = (used[whoOf(i)] || 0) + 1;
    const rows = day.items.filter(i => !d(i) && !i.ask && modeOf(i) === "pick").map(i => ({ id: i.id, who: whoOf(i), late: i.photo !== false }));
    const picks = pickIds(rows, who => per - (used[who] || 0), salt);
    return day.items.map(i => ({ ...i, photo: kept(i) || !!i.ask || modeOf(i) === "must" || picks.has(i.id) }));
  }
  // 담당 없는 일을 나온 사람들에게 예상 시간이 비슷하게 나눔 → { 일: 직원 }
  function shareOut(items, people, load) {
    const sum = Object.fromEntries(people.map(p => [p, +(load || {})[p] || 0])), out = {};
    for (const i of items.slice().sort((a, b) => (+b.min || 0) - (+a.min || 0))) { const p = people.reduce((m, x) => (sum[x] < sum[m] ? x : m), people[0]); if (p) { out[i.id] = p; sum[p] += +i.min || 0; } }
    return out;
  }

  // ---------- 3) 완료 · 바꾸기 ----------
  // 완료 문서: { itemId, doneBy, doneAt, photo, round, redoRound, okRound }. '다시 해 주세요'·'확인'은 몇 번째 보낸 것인지로 남겨서
  //   다시 보낸 뒤에 늦게 도착해도 새로 보낸 것을 지우지 않음
  const isRedo = d => !!d && !!d.doneBy && d.redoRound === (d.round || 1);
  const isDone = d => !!d && !!d.doneBy && !isRedo(d);
  const isOk = (d, dayDoc) => isDone(d) && (d.okRound === (d.round || 1) || (!!dayDoc && +dayDoc.checkedAt >= +d.doneAt));
  // 요청 상태: 수락·거절·취소를 다른 칸에 적고 가장 먼저 한 것이 이김 → 인터넷이 끊겨 늦게 도착해도 순서와 상관없이 답이 같음
  function statusOf(r) {
    const c = [["ok", +r.okAt || 0], ["no", +r.noAt || 0], ["cancel", +r.cancelAt || 0]].filter(x => x[1]).sort((a, b) => a[1] - b[1]);
    return c.length ? c[0][0] : "peer";
  }
  const moves = r => [...(r.give || []).map(id => [id, r.from || "", r.to]), ...(r.take || []).map(id => [id, r.to, r.from || ""])];   // [일, 지금 담당이어야 하는 사람, 받을 사람]
  // 바꿀 수 없는 까닭: '' 괜찮음 / gone 목록에 없음 / dup 같은 일이 두 번 / moved 담당이 달라짐 / done 이미 끝남
  function whyNot(r, holder, dones, at) {
    const mv = moves(r), seen = new Set();
    if (!mv.length || !r.to || r.to === (r.from || "")) return "gone";
    for (const [id, now] of mv) {
      if (!(id in holder)) return "gone";
      if (seen.has(id)) return "dup";
      seen.add(id);
      if (holder[id] !== now && r.kind !== "owner") return "moved";   // 사장님이 정한 담당은 늘 우선
    }
    for (const [id, , next] of mv) {
      const d = dones && dones[id];
      // 수락한 뒤에 받은 사람이 끝낸 것은 괜찮음 (기기마다 시계가 조금 달라도)
      if (isDone(d) && (at == null || (d.doneBy !== next && +d.doneAt <= at))) return "done";
    }
    return "";
  }
  // 그날 분장 + 수락된 바꾸기(수락한 순서대로) → 지금 담당. 적용할 수 없는 바꾸기는 통째로 건너뜀 → 일이 사라지거나 겹치지 않음
  function replay(dayDoc, swaps, dones) {
    const holder = {}, applied = [], skipped = {};
    for (const i of dayDoc.items) holder[i.id] = (dayDoc.who || {})[i.role] || "";
    const ok = (swaps || []).filter(r => r.checkId === dayDoc.checkId && r.date === dayDoc.date && statusOf(r) === "ok")
      .sort((a, b) => a.okAt - b.okAt || (String(a.id) < String(b.id) ? -1 : 1));
    for (const r of ok) {
      const why = kstDay(+r.okAt) !== dayDoc.date ? "late" : whyNot(r, holder, dones, +r.okAt);
      if (why) { skipped[r.id] = why; continue; }
      for (const [id, , next] of moves(r)) holder[id] = next;
      applied.push(r.id);
    }
    return { holder, applied, skipped };
  }
  const minsOf = (dayDoc, holder, sid) => dayDoc.items.reduce((t, i) => t + (holder[i.id] === sid ? +i.min || 0 : 0), 0);
  // 바꾼 뒤 두 사람의 예상 시간
  function preview(dayDoc, holder, r) {
    const next = { ...holder };
    for (const [id, , to] of moves(r)) next[id] = to;
    return { from: [minsOf(dayDoc, holder, r.from), minsOf(dayDoc, next, r.from)], to: [minsOf(dayDoc, holder, r.to), minsOf(dayDoc, next, r.to)] };
  }

  // ---------- 5) 처음 넣을 할 일 ----------
  // [id, 구역, 순서, 예상 분(추정치), 할 일, Việc cần làm]
  const OPENING = [   // 구역마다 음식 일을 먼저, 화장실은 맨 나중
    ["O25", "A", 1, 6, "(평일 점심용) 반찬 & 자스민 차 세팅하기", "(Trưa ngày thường) Bày món ăn kèm và trà nhài"],
    ["O02", "A", 2, 1, "블라인드 내리기 (비·눈 오는 날은 ✕)", "Kéo rèm xuống (ngày mưa hoặc tuyết thì KHÔNG kéo)"],
    ["O03", "A", 3, 4, "테이블, 의자 줄 맞추기", "Xếp bàn ghế thẳng hàng"],
    ["O04", "A", 4, 10, "벽쪽 의자 닦고 테이블 세팅하기 (세팅지 + 컵 + 메뉴판 정렬)", "Lau ghế sát tường và bày bàn (giấy lót bàn + cốc + xếp menu ngay ngắn)"],
    ["O24", "A", 5, 6, "냅킨, 수저, 소스 종지 테이블마다 골고루 채우기", "Bổ sung đều khăn giấy, thìa đũa, chén nước chấm cho từng bàn"],
    ["O22", "A", 6, 3, "주문서, 빨간펜 세팅", "Đặt phiếu gọi món và bút đỏ"],
    ["O26", "A", 7, 3, "물티슈, 앞치마 확인 후 채우기 + 세팅지 채우기", "Kiểm tra và bổ sung khăn ướt, tạp dề + giấy lót bàn"],
    ["O19", "A", 8, 6, "엘리베이터 앞 & 대기석 바닥 쓸고 닦기", "Quét và lau sàn trước thang máy và khu vực chờ"],
    ["O20", "A", 9, 1, "대기 명단 놓기", "Đặt danh sách khách chờ"],
    ["O39", "A", 10, 5, "쓰레기 정리", "Dọn rác"],
    ["O31", "B", 1, 5, "자스민 차 새로 만들기 (주전자 사용)", "Pha trà nhài mới (dùng ấm)"],
    ["O40", "B", 2, 8, "단무지 준비하기, 고수·숙주 씻기", "Chuẩn bị củ cải vàng muối, rửa rau mùi và giá đỗ"],
    ["O34", "B", 3, 2, "핸드 타월 통에 채우기", "Bổ sung khăn giấy lau tay vào hộp"],
    ["O01", "B", 4, 8, "매장 전체 바닥 쓸기", "Quét toàn bộ sàn quán"],
    ["O27", "B", 5, 3, "테이블 행주 빨아서 꽉 짠 후 놓기 & 분무기 알콜 채우기", "Giặt khăn lau bàn, vắt thật khô rồi để vào chỗ & đổ đầy cồn vào bình xịt"],
    ["O21", "B", 6, 5, "냅킨 트레이 사각 받침대 닦기", "Lau đế vuông của khay khăn giấy"],
    ["O23", "B", 7, 3, "칠리 소스, 해선장 소스 세팅하기", "Đặt tương ớt và tương đen (hoisin)"],
    ["O36", "B", 8, 5, "소변기 청소 후 소변기 얼음 채우기", "Cọ rửa bồn tiểu, sau đó cho đá vào bồn tiểu"],
    ["O38", "B", 9, 6, "샤워건으로 변기, 바닥 청소", "Dùng vòi xịt rửa bồn cầu và sàn"],
    ["O37", "B", 10, 2, "핸드 타월 및 휴지 확인 후 채우기 (끝나면 손 씻기)", "Kiểm tra và bổ sung khăn giấy lau tay, giấy vệ sinh (xong nhớ rửa tay)"],
    ["O28", "C", 1, 8, "반찬 (단무지, 양배추, 양파절임) 준비하기, 숙주 씻기", "Chuẩn bị món ăn kèm (củ cải vàng muối, bắp cải, hành tây ngâm), rửa giá đỗ"],
    ["O29", "C", 2, 8, "쌀국수 반찬 (숙주, 양파절임, 고추, 레몬) 준비하기", "Chuẩn bị đồ ăn kèm phở (giá đỗ, hành tây ngâm, ớt, chanh)"],
    ["O30", "C", 3, 5, "[국물 육수통] 파, 그릇 준비하기", "[Nồi nước dùng] Chuẩn bị hành lá và bát"],
    ["O33", "C", 4, 3, "70~80°C 자스민 차 채우기 (차 & 물 3:7 비율)", "Đổ đầy trà nhài 70~80°C (tỷ lệ trà : nước = 3:7)"],
    ["O32", "C", 5, 1, "(여름) 차통에 얼음 추가", "(Mùa hè) Thêm đá vào bình trà"],
    ["O35", "C", 6, 6, "[배달용 & 포장용] 반찬 / 소스 / 용기 / 수저 채우기", "[Giao hàng & mang về] Bổ sung món ăn kèm / nước sốt / hộp đựng / thìa đũa"],
    ["O06", "C", 7, 3, "1층 로비 조명 ON / 1층 양쪽 유리문 열기", "Bật đèn sảnh tầng 1 / Mở cửa kính hai bên ở tầng 1"],
    ["O05", "C", 8, 1, "홀 조명 ON (포스기 뒤 조명, 화장실 입구 원형 조명)", "Bật đèn sảnh (đèn sau máy POS, đèn tròn ở lối vào nhà vệ sinh)"],
    ["O07", "C", 9, 1, "(여름) 에어컨 ON", "(Mùa hè) Bật điều hòa"],
    ["O08", "C", 10, 2, "(겨울) 히터 ON (온도 체크 후 1개 > 2개 > 3개로 조절)", "(Mùa đông) Bật máy sưởi (xem nhiệt độ rồi điều chỉnh 1 > 2 > 3 máy)"],
    ["O10", "C", 11, 1, "포스기 전원 ON (하단의 전원 버튼)", "Bật máy POS (nút nguồn ở phía dưới)"],
    ["O11", "C", 12, 2, "주문·결제 프로그램 ON: EASY POS 실행 > 사장님 이름 클릭 > 비밀번호 입력 > '개점' 클릭 > '영업시작' 클릭", "Bật chương trình gọi món và thanh toán: mở EASY POS > nhấn tên chủ quán > nhập mật khẩu > nhấn '개점' (mở quán) > nhấn '영업시작' (bắt đầu bán hàng)"],
    ["O13", "C", 13, 1, "배달의민족 로그인", "Đăng nhập Baemin (배달의민족)"],
    ["O14", "C", 14, 2, "네이버 예약 로그인, 예약 팝업 확인", "Đăng nhập Naver đặt bàn (네이버 예약), kiểm tra thông báo đặt bàn"],
    ["O15", "C", 15, 1, "⚠ 점심에는 네이버 온라인 예약 1팀만 가능 / 전화 예약 ✕", "⚠ Buổi trưa chỉ nhận 1 nhóm đặt bàn qua Naver / KHÔNG nhận đặt bàn qua điện thoại"],
    ["O17", "C", 16, 1, "도도 포인트 ON / 태그히어(TagHere) 실행", "Bật Dodo Point (도도 포인트) / Mở TagHere (태그히어)"],
    ["O18", "C", 17, 1, "필요 없는 앱 닫기 (땡겨요, 네이버주문, 단골가게)", "Đóng các ứng dụng không cần (땡겨요, 네이버주문, 단골가게)"],
    ["O12", "C", 18, 1, "매장 노래 PLAY: 멜론 → Billboard Hot 100 전체 재생 (+ 볼륨 조절)", "Bật nhạc: Melon → phát toàn bộ Billboard Hot 100 (+ chỉnh âm lượng)"],
    ["O09", "C", 19, 4, "POS, 백업 단말기, 키보드, 전화기, 카운터 테이블 닦기", "Lau máy POS, máy cà thẻ dự phòng, bàn phím, điện thoại, mặt quầy"],
    ["O16", "C", 20, 3, "네이버 예약 + 예약장부 확인 후 자리 세팅 (예약석 팻말 놓기)", "Kiểm tra đặt bàn trên Naver + sổ đặt bàn, rồi chuẩn bị bàn (đặt bảng 'Bàn đã đặt')"],
  ];
  const LUNCH = [
    ["L04", "A", 1, 8, "테이블 내 반찬(단무지, 양배추, 숙주) 백홀로 가져가서 새로 세팅, 자스민 차 정리하기", "Mang món ăn kèm trên bàn (củ cải vàng muối, bắp cải, giá đỗ) vào khu phía sau và bày lại mới; dọn trà nhài"],
    ["L01", "A", 2, 10, "칠리 소스, 해선장 소스 비우고 세척 후 다시 채우기", "Đổ hết tương ớt và tương đen, rửa chai rồi đổ đầy lại"],
    ["L02", "A", 3, 4, "소스통(매운 칠리, 해선장) 몸통 행주로 닦기", "Dùng khăn lau bên ngoài chai tương (tương ớt cay, tương đen)"],
    ["L05", "A", 4, 8, "설거지 식기류 핸들링 + 테이블별로 골고루 분배하기", "Thu xếp bát đĩa, thìa đũa đã rửa + chia đều cho từng bàn"],
    ["L03", "A", 5, 8, "냅킨, 수저, 소스 용기 확인 후 채우기, 주문서에 테이블 번호 적어서 채우기 + 펜", "Kiểm tra và bổ sung khăn giấy, thìa đũa, chén nước chấm; ghi số bàn lên phiếu gọi món rồi bổ sung + bút"],
    ["L20", "A", 6, 3, "테이블 행주 빨아서 꽉 짠 후 놓기 (점심 후)", "Giặt khăn lau bàn, vắt thật khô rồi để vào chỗ (sau giờ trưa)"],
    ["L06", "B", 1, 1, "블라인드 올리기", "Kéo rèm lên"],
    ["L07", "B", 2, 12, "테이블, 의자, 냅킨 트레이, 냅킨 통 닦기 (테이블 옆 확인 필수) + 사이드 서랍장 청소", "Lau bàn, ghế, khay và hộp khăn giấy (bắt buộc kiểm tra cạnh bàn) + lau tủ ngăn kéo bên cạnh"],
    ["L10", "B", 3, 3, "물티슈, 앞치마 확인 후 채우기", "Kiểm tra và bổ sung khăn ướt, tạp dề"],
    ["L09", "B", 4, 10, "물걸레로 바닥 닦기 (※ 냄새 없는 락스 사용)", "Lau sàn bằng cây lau ướt (※ dùng nước tẩy Javel loại không mùi)"],
    ["L08", "B", 5, 4, "테이블 & 의자 줄 맞추기 (바닥 선, 기둥 라인 기준)", "Xếp bàn ghế thẳng hàng (theo vạch sàn và hàng cột)"],
    ["L19", "B", 6, 5, "주방쪽 매트 청소하기", "Làm sạch thảm phía bếp"],
    ["L11", "B", 7, 4, "테이블 행주 빨기 + 분무기 알콜 확인 후 채우기", "Giặt khăn lau bàn + kiểm tra và đổ thêm cồn vào bình xịt"],
    ["L15", "C", 1, 5, "포장 용기, 수저, 비닐, 명함, 이쑤시개 확인 후 채우기 + 쓰레기 봉투", "Kiểm tra và bổ sung hộp mang về, thìa đũa, túi ni lông, danh thiếp, tăm + túi rác"],
    ["L14", "C", 2, 5, "메뉴판 & 주문 빌지 패드 닦기", "Lau menu và bìa kẹp hóa đơn gọi món"],
    ["L13", "C", 3, 2, "대기명단 수거 후 메뉴판 진열하기", "Thu danh sách khách chờ, sau đó bày menu"],
    ["L18", "C", 4, 3, "카트에서 머리카락 청소하기", "Làm sạch tóc bám trên xe đẩy"],
    ["L12", "C", 5, 6, "대기석 의자 & 바닥 닦고 정리하기, 카트 닦기 (대기석 & 엘리베이터 앞)", "Lau và sắp xếp ghế, sàn khu chờ; lau xe đẩy (khu chờ & trước thang máy)"],
    ["L16", "C", 6, 5, "탈의실 청소", "Dọn vệ sinh phòng thay đồ"],
    ["L17", "C", 7, 10, "화장실 청소 + 소변기 얼음 (끝나면 손 씻기)", "Dọn nhà vệ sinh + cho đá vào bồn tiểu (xong nhớ rửa tay)"],
  ];
  const EVENING = [   // 한 사람이 맡음 (순번과 상관없이 사장님이 고름). 분은 짐작한 값
    ["E01", "E", 1, 5, "음료 냉장고 내 배달/포장 반찬, 음료, 주류 채우기", "Bổ sung món ăn kèm cho đơn giao/mang về, nước ngọt, rượu bia vào tủ lạnh đồ uống"],
    ["E02", "E", 2, 5, "음료 냉장고 내 물컵, 물병 채우기 / 음료 냉장고 아래쪽 청소하기", "Bổ sung cốc nước, bình nước vào tủ lạnh đồ uống / Lau dọn phía dưới tủ lạnh đồ uống"],
    ["E03", "E", 3, 5, "70~80°C 자스민 차 준비하기 (차 & 물 3:7 비율) / 냉장고 닦기", "Chuẩn bị trà nhài 70~80°C (tỷ lệ trà : nước = 3:7) / Lau tủ lạnh"],
    ["E04", "E", 4, 8, "반찬 (단무지, 양배추) 준비해 놓기", "Chuẩn bị sẵn món ăn kèm (củ cải vàng muối, bắp cải)"],
    ["E05", "E", 5, 8, "쌀국수 반찬 (숙주, 양파절임, 고추, 레몬, 고수) 준비해 놓기", "Chuẩn bị sẵn đồ ăn kèm phở (giá đỗ, hành tây ngâm, ớt, chanh, rau mùi)"],
    ["E06", "E", 6, 5, "식품 냉장고 내 바닥 물기 빼기", "Làm khô nước đọng ở đáy tủ lạnh thực phẩm"],
    ["E07", "E", 7, 5, "쓰레기통, 재활용 쓰레기 비우기 (검정색 큰 봉지)", "Đổ thùng rác và rác tái chế (dùng túi đen lớn)"],
    ["E08", "E", 8, 5, "발주하기", "Đặt hàng (nguyên liệu, vật dụng cần thiết)"],
    ["E09", "E", 9, 3, "장부 확인 후 서랍 보관하기", "Kiểm tra sổ sách rồi cất vào ngăn kéo"],
    ["E10", "E", 10, 1, "특이 사항 → 사장님께 전달", "Có việc bất thường → báo cho chủ quán"],
    ["E11", "E", 11, 2, "핸드 타월 및 휴지 확인 후 채우기", "Kiểm tra và bổ sung khăn giấy lau tay, giấy vệ sinh"],
    ["E12", "E", 12, 6, "샤워건으로 변기, 바닥 청소하기", "Dùng vòi xịt rửa bồn cầu và sàn"],
    ["E13", "E", 13, 5, "탈의실 정리", "Sắp xếp gọn phòng thay đồ"],
  ];
  // 직원들이 만든 엑셀의 '구분' 칸과 줄 순서 (단무지·숙주 씻기만 음식 준비 옆으로 올림: 화장실보다 먼저)
  const AREAS = { back: ["백홀 준비", "Khu phía sau"], food: ["오픈 준비", "Chuẩn bị món"], set: ["테이블 세팅", "Bày bàn"], hall: ["홀 청소·정비", "Dọn sảnh"], svc: ["서비스 테이블", "Bàn phục vụ"], fac: ["시설물 확인", "Kiểm tra thiết bị"], pos: ["포스기 확인", "Máy POS"],
    cnt: ["카운터 청소", "Dọn quầy"], wait: ["대기석 청소", "Khu chờ"], wc: ["화장실 청소", "Nhà vệ sinh"], tbl: ["테이블 정리", "Dọn bàn"], lhall: ["홀 청소", "Dọn sảnh"], lcnt: ["카운터 정리", "Dọn quầy"], lwait: ["대기석 정리", "Khu chờ"], more: ["추가 위생 (수시)", "Vệ sinh thêm"],
    eve: ["저녁 준비", "Chuẩn bị tối"], eback: ["백 청소", "Dọn phía sau"], order: ["발주", "Đặt hàng"], cash: ["중간 정산", "Kết toán giữa ca"] };
  const SHEET = ["back O31", "food O28 O29 O30 O40", "back O33 O32 O35 O34", "set O25", "hall O02 O01", "svc O27", "set O21", "hall O03 O04", "set O24 O23 O22", "svc O26", "fac O06 O05 O07 O08", "pos O10 O11 O13 O14 O15 O17 O18 O12", "cnt O09", "wait O19 O20", "pos O16", "hall O39", "wc O36 O38 O37",
    "tbl L04 L01 L02 L05 L03", "lhall L06 L07", "svc L10", "lhall L09 L08", "more L19", "svc L11", "lcnt L15 L14", "lwait L13", "more L18", "lwait L12", "svc L20", "more L16 L17",
    "eve E01", "back E02 E03 E04 E05", "eback E06 E07", "order E08", "cash E09 E10", "wc E11 E12", "more E13"];
  const ROW = {}, AREA_ID = {};
  { let n = 0; for (const line of SHEET) { const [a, ...ids] = line.split(" "); for (const id of ids) { ROW[id] = ++n; AREA_ID[id] = a; } } }
  const SEASON = { O07: "summer", O32: "summer", O08: "winter" };   // 계절 할 일: 사장님이 켜고 끔
  const RULE = { O15: true, E10: true };                                  // 하는 일이 아니라 읽고 확인하는 규칙 → 사진 없이
  const items = rows => rows.map(([id, role, order, min, title, titleVi]) => ({
    id, area: "", areaVi: "", title, titleVi, role, order, min, off: false, photo: !RULE[id],
    ...(SEASON[id] ? { season: SEASON[id] } : {}), ...(RULE[id] ? { rule: true } : {}),
  }));
  const PLAN = 2;   // 분장 판: 2 = 직원들이 직접 정한 분장 (2026-12-31)
  const seed = () => [
    { id: "opening", plan: PLAN, sort: 1, name: "오픈 준비", nameVi: "Chuẩn bị mở cửa", active: true, days: [],
      roles: [{ key: "A", label: "홀 세팅·대기석", labelVi: "Bày bàn & khu chờ" }, { key: "B", label: "바닥·소스·화장실", labelVi: "Sàn, nước chấm & nhà vệ sinh" }, { key: "C", label: "음식·백홀·포스기", labelVi: "Món ăn, khu phía sau & máy POS" }],
      items: items(OPENING) },
    { id: "lunch", plan: PLAN, sort: 2, name: "점심 마감", nameVi: "Kết thúc ca trưa", active: true, days: [],
      roles: [{ key: "A", label: "테이블·백홀", labelVi: "Bàn ăn & khu phía sau" }, { key: "B", label: "홀·바닥", labelVi: "Sảnh & sàn" }, { key: "C", label: "카운터·입구·위생", labelVi: "Quầy, lối vào & vệ sinh" }],
      items: items(LUNCH) },
    { id: "evening", plan: PLAN, sort: 3, name: "저녁 준비", nameVi: "Chuẩn bị ca tối", active: true, days: [],
      roles: [{ key: "E", label: "저녁 준비", labelVi: "Chuẩn bị ca tối", fixed: true, sid: "" }],
      items: items(EVENING) },
  ];
  // 이미 쓰고 있는 목록을 새 분장으로: 담당 구역·순서는 새 분장대로, 없는 일은 추가.
  //   사장님이 고친 것(글·예상 분·사진·끄기)과 직접 넣은 할 일은 그대로 두고, 아무 일도 지우지 않음
  const OLD_TITLE = { O28: "반찬 (단무지, 양배추, 양파절임, 고수) 준비하기" };   // 처음 넣은 글 그대로일 때만 새 글로
  function upgrade(lists) {
    const out = [], added = [], moved = [], ownAll = [];
    for (const want of seed()) {
      const cur = (lists || []).find(l => l.id === want.id);
      if (cur && +cur.plan >= PLAN) continue;
      if (!cur) { out.push(want); added.push(...want.items); continue; }
      const old = new Map(cur.items.map(i => [i.id, i])), ids = new Set(want.items.map(i => i.id));
      const next = want.items.map(w => {
        const i = old.get(w.id);
        if (!i) { added.push(w); return w; }
        if (i.role !== w.role) moved.push(w);
        return { ...i, role: w.role, order: w.order, ...(OLD_TITLE[w.id] === i.title ? { title: w.title, titleVi: w.titleVi } : {}) };
      });
      const own = cur.items.filter(i => !ids.has(i.id)).map(i => ({ ...i, order: 100 + (+i.order || 0) }));
      ownAll.push(...own);
      out.push({ ...cur, plan: PLAN, roles: want.roles, items: [...next, ...own] });
    }
    return out.length ? { lists: out, added, moved, own: ownAll } : null;
  }

  const api = { kstDay, addDays, weekday, monOf, plansOf, planFor, weekIdx, whoOn, whoFor, zoneOf, addPlan, turnOn, setTurn, byOrder, bySheet, noOf, areaOf, AREAS, shotMode, perOf, appliesOn, makeDay, syncDay, reroll, shareOut, isRedo, isDone, isOk, statusOf, moves, whyNot, replay, minsOf, preview, seed, upgrade };
  globalThis.CheckCore = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})();

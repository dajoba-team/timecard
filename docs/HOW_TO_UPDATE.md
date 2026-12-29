# 고치고 다시 올리는 방법

프로그램은 `public/index.html`(화면·계산)과 `public/storage.js`(저장·로그인) 두 파일이에요.
GitHub에 올리면 Netlify가 `public/` 폴더를 자동으로 배포하고, 태블릿과 휴대폰은 새로고침하면 바로 반영돼요. 데이터는 Supabase에 그대로 남아요.

## 고치는 순서

1. `public/index.html` 또는 `public/storage.js` 수정
2. `npm test` 로 시험 (모두 통과해야 함)
3. 로컬에서 확인: `python3 -m http.server 4173 -d public` → http://localhost:4173
4. `docs/CHANGELOG.md`에 바뀐 것 적기, `package.json`의 `version` 올리기
5. 커밋 → GitHub `main`에 올리기 → Netlify 자동 배포

DB 구조를 바꿀 때는 `supabase/` 아래에 `002_무엇.sql`처럼 새 파일을 만들어 SQL Editor에서 실행하고, `schema.sql`에도 같은 내용을 반영해요 (새 프로젝트를 만들 때 한 번에 되도록).

## 처음 설치 (장부 Supabase 프로젝트에 추가)

타임카드는 **장부(jangbu-web)와 같은 Supabase 프로젝트**를 써요. 타임카드 자원은 모두 `tc` 접두어라 장부 자원(`companies`, `transactions`, `settings`, `audit_log`, `signatures` 버킷, `touch_updated_at`, `write_audit`)과 겹치지 않고, 장부 쪽은 바꾸지 않아요.

1. 장부 프로젝트 → SQL Editor에 `supabase/schema.sql` 전체를 붙여넣고 Run.
2. 타임카드를 쓸 계정에 권한 주기: `schema.sql` 맨 아래 **[계정에 타임카드 권한 주기]** 문장의 이메일을 바꿔 실행해요. 장부에서 쓰던 사장님 계정을 그대로 써도 되고, Users → Add user로 새로 만들어도 돼요 (회원가입은 장부 설정 그대로 막혀 있어야 해요).
3. `public/storage.js` 맨 위 `SUPABASE_URL`, `SUPABASE_KEY`는 이미 장부 프로젝트 값으로 들어가 있어요 (Publishable key라 공개돼도 괜찮아요. Secret key는 절대 넣지 않기).
4. Authentication → URL Configuration → **Redirect URLs**에 타임카드 Netlify 주소를 추가해요. (Site URL은 장부 주소 그대로 두기) *(선택: 타임카드는 이메일·비밀번호 직접 로그인만 써서 지금은 필요 없음. 비밀번호 재설정 메일·소셜 로그인을 붙일 때 필요)*
5. Netlify에서 GitHub 저장소를 연결해요 (빌드 명령 없음, 배포 폴더 `public` — `netlify.toml`에 있어요).

**주의 (같은 프로젝트라서)**
- Supabase의 백업 복원은 프로젝트 **통째로** 되돌려요. 타임카드만 되돌리려고 복원하면 장부도 같이 되돌아가요. 타임카드 실수는 `tc_audit_log`나 앱의 전체 백업 파일로 해당 데이터만 고쳐요.
- 장부의 보안 정책은 "로그인한 계정이면 누구나"라서, **타임카드 전용으로 새로 만든 계정은 장부 데이터를 읽을 수 있어요.** 사장님 한 계정으로 둘 다 쓰면 문제없고, 직원 등 다른 사람에게 타임카드 계정을 줄 일이 생기면 장부 정책에도 권한 확인을 넣어야 해요.

## 매일 자동 백업 (v20)

- 같은 서버 함수(`tc-notyet-check`)가 한국시간 새벽 4시 이후 첫 실행 때 하루 한 번 모든 기록을 비공개 버킷 `tc-backups/{날짜}.json`에 저장하고, 90일 지난 파일을 지워요. 슬랙을 꺼 둬도 돌아요. 기간은 `backup.mjs`의 `BACKUP_KEEP_DAYS`.
- 버킷은 함수가 처음 한 번 직접 만들어요 (SQL 필요 없음). 열람 규칙이 없어서 서버(service_role)만 열 수 있고, 사장님 화면은 함수에 `{ backupUrl: 날짜 }`를 보내 1분짜리 내려받기 주소를 받아요.
- 확인: 사장님 화면 → 직원·설정 → 데이터 백업 → '매일 자동 백업'. 실패하면 빨간 글씨로 이유가 보이고 5분 뒤 다시 시도해요.
- **되살리기:** 내려받은 파일로 `node scripts/import.mjs <파일> --dry-run` → 확인 후 실행 (README '데이터 이전'과 같음). 서버에 이미 문서가 있으면 멈추니, 일부만 되살릴 때는 파일에서 필요한 부분만 남기거나 개발자에게 부탁하세요.

## 슬랙 알림 설치 (미출근 · 출근 · 퇴근 · 업무 보고 도착 · 업무 마감 지남)

서버(Supabase)가 5분마다 확인해서, 출근 시각 + 지각 봐주는 분이 지나도 출근 기록이 없는 직원을 슬랙으로 알려요. 직원·날짜당 한 번만 보내요.
v19부터 같은 서버 함수가 출근·퇴근·업무 보고 도착·업무 마감 지남도 보내요. 앱이 출퇴근을 찍거나 보고를 보내면 `{ kick: true }`로 바로 한 번 더 불러요.
**서버 함수 코드(`supabase/functions/tc-notyet-check/`)를 바꾸면 화면 배포(push)와 별개로 다시 배포해야 해요:**
`npx supabase functions deploy tc-notyet-check --no-verify-jwt --project-ref mtnuwdcxjxpnrpggbfwc` (SQL·예약 작업·secret은 그대로)

1. 슬랙에서 알림 받을 채널을 만들고 **Incoming Webhook** 주소를 받아요 (슬랙 앱 관리 → Incoming WebHooks → 채널 선택).
2. 긴 임의 문자열을 하나 만들어요 (예: `openssl rand -hex 24`). 이게 `TC_CRON_SECRET`이에요.
3. Edge Function 배포와 secret 설정 (Supabase CLI, 프로젝트 ref는 대시보드 주소에 있음):
   ```bash
   npx supabase login
   npx supabase secrets set TC_SLACK_WEBHOOK_URL=https://hooks.slack.com/services/... TC_CRON_SECRET=<2번 값> --project-ref mtnuwdcxjxpnrpggbfwc
   npx supabase functions deploy tc-notyet-check --no-verify-jwt --project-ref mtnuwdcxjxpnrpggbfwc
   ```
   `--no-verify-jwt`는 예약 작업이 부를 수 있게 하려는 거예요. 대신 함수 안에서 `TC_CRON_SECRET` 또는 로그인한 계정(타임카드 권한 필요) 토큰을 직접 확인해요. secret 이름도 장부와 섞이지 않게 `TC_`로 시작해요.
4. SQL Editor에서 `supabase/002_notyet_alert.sql`의 [한 번만] 두 줄을 값을 바꿔 실행한 뒤, 파일 전체를 실행해요.
5. 앱 → 사장님 화면 → 현황 → '시험 알림 보내기'로 슬랙에 오는지 확인 → '슬랙 알림 켜기'.

**판단 규칙**은 `supabase/functions/tc-notyet-check/rules.mjs`에 있고, 앱의 `dayCalc`와 같은 규칙이에요. 근무 계산 규칙을 바꾸면 두 곳을 같이 고치고 `npm test`를 돌리세요 (`tests/notyet.test.js`가 두 규칙이 같은 답을 내는지 하루 전체를 7분 간격으로 비교해요).

**문제 확인:** 앱 현황의 슬랙 칸에 마지막 결과가 보여요. 더 자세히는 Supabase → Edge Functions → tc-notyet-check → Logs, 또는 SQL `select * from cron.job_run_details order by start_time desc limit 10;`

**v27(추가근무)부터 서버 함수가 '추가근무 요청·보고' 슬랙 알림과 백업의 추가근무 기록을 다뤄요.** 화면을 올릴 때 `tc-notyet-check`도 같이 다시 배포하세요. 먼저 배포해도 예전 화면에는 영향이 없어요.

## 직원 휴대폰 1회용 연결 (v39)

서버 함수 `supabase/functions/tc-phone-join/`: 태블릿이 `issue`(사장님 토큰)로 10분짜리 코드를 받고, 휴대폰이 `redeem`(로그인 없이)으로 직원용 공용 계정 로그인 토큰(magiclink hashed_token)을 받아 `auth.verifyOtp`로 로그인해요. `revoke`는 공용 계정을 지워 모든 연결 휴대폰을 로그아웃시켜요. secret 추가 없음(SUPABASE_SERVICE_ROLE_KEY는 Supabase가 기본 제공).
배포: `npx.cmd supabase@2.58.5 functions deploy tc-phone-join --no-verify-jwt --use-api --project-ref mtnuwdcxjxpnrpggbfwc`
시험: `tests/phone-join-fn.test.js`(서버), `tests/storage-join.test.js`(휴대폰 쪽).

## 자동 번역 (Claude API, v26)

서버 함수 `supabase/functions/tc-translate/`가 한국어 ↔ 베트남어를 번역해요 (모델 `claude-opus-5-5`, effort low, 안전 필터에 걸리면 서버 쪽 대체 모델이 이어서 처리). 앱은 **저장할 때 한 번만** 번역해서 함께 저장하므로 볼 때는 비용이 들지 않아요. 키가 없거나 번역이 안 되면 원문만 저장하고 계속 진행해요.

처음 한 번 (대표님이 직접 — **키는 채팅·메일로 보내지 말 것**):
1. https://console.anthropic.com 에서 결제 수단 등록 → API Keys → 키 만들기 (`sk-ant-…`)
2. 터미널에서 (`<키>` 자리에 붙여 넣기):
   `npx.cmd supabase@2.58.5 secrets set ANTHROPIC_API_KEY=<키> --project-ref mtnuwdcxjxpnrpggbfwc`
3. 배포: `npx.cmd supabase@2.58.5 functions deploy tc-translate --no-verify-jwt --use-api --project-ref mtnuwdcxjxpnrpggbfwc`
   (함수 안에서 타임카드 계정인지 직접 확인해요. 장부 전용 계정은 거절)

번역 말투(존댓말·식당 상황)는 `index.ts`의 `system` 문장에서 고쳐요. 시험: `tests/translate-fn.test.js` (가짜 Claude로 요청 모양·오류 처리 확인).

## 코드 구조

### storage.js

claude.ai 아티팩트 시절 `window.claude.use(...)`와 같은 모양으로 `window.tcStore.use(...)`를 만들어 줘요.

| 이름 | 하는 일 |
|---|---|
| `use('db')` | 로그인 확인 후 `collection(path).doc(id).get/set/create/update/delete/onSnapshot` (`create` = 없을 때만 만들기, v63), `doc(path)`, `collection(path).limit(n).get()` |
| `use('assets')` | 사진 `upload / list / delete / cleanOld` (Storage `tc-photos` 버킷). `upload(blob, { prefix })`: `w_` 업무 보고·`c_` 체크리스트 → `work/`, `r_` 참고 사진 → `taskref/`, 없으면 맨 위(출퇴근). `cleanOld('w_', 60)`: 60일 지난 업무 사진 지우기 |
| `use('downloads')` | 파일 저장 `save({ filename, data })` |
| `use('mcp')` | 메일: 아직 없음 → `null` (앱은 "메일 보내기는 아직 준비 중이에요"로 안내) |
| `photoUrl(id)` | 사진 임시 URL (없으면 받아서 `<img data-photo>`에 넣어 줌) |
| `userEmail()` | 로그인한 계정 이메일 |
| `pendingCount()` | 전송 대기 중인 기록 수 (바뀌면 `tc-pending` 이벤트) |
| `logout()` | 대기 목록 지우고 로그아웃 후 새로고침 |
| `invoke(name, body)` | Edge Function 호출 (예: 슬랙 시험 알림) |

**전송 대기 목록:** set/update/delete가 인터넷 문제로 실패하면 오류를 내지 않고 `localStorage`의 `tc_pending_v1`에 순서대로 보관해요. 화면에는 바로 반영하고, 연결되면(online 이벤트, 30초마다, 다시 불러올 때) 앞에서부터 차례로 보내요. 대기 중일 때 새로 쓰는 것도 순서를 지키려고 뒤에 줄을 서요. 없는 문서를 고치는 기록처럼 보낼 수 없는 것만 버리고 콘솔에 남겨요. 사진은 크기 때문에 대기 목록에 넣지 않아요 (사진 없이 기록되고 '사진 없음'으로 표시).

실시간 반영은 Supabase Realtime으로 해요. 연결이 다시 될 때, 화면이 다시 켜질 때, 5분마다 한 번씩 서버에서 다시 불러와서 놓친 변경을 채워요.

### index.html 안의 `<script>`

| 부분 | 하는 일 |
|---|---|
| 상태 (`DEFAULT_CONFIG`, `S`, `cfg()`) | 설정 기본값과 화면 상태 |
| 근무 계산 (`dayCalc`, `dayCost`, `weekHoliday`, `monthSummary`, `costSeries`) | 지각·결근·추가근무·급여 계산 |
| 알림·메일 (`notify`, `sendMail`, `mailPunch`, `checkNotyetMail`) | 화면 알림, 메일 (메일은 준비 중) |
| 사진 인증 (`startCam`, `stampPhoto`, `uploadPhoto`, `photoSrcAttr`) | 카메라, 시각 새기기, 업로드, 사진 보여 주기 |
| 위치 확인 (`getPos`, `distM`, `geoInfo`, `geoNow`, `geoLine`, `geoChip`, `geoCsv`, `GACT`) | 가게 위치 저장, 출퇴근 때 거리·'가게 밖'·외근 판정 |
| 화면 (`kioskView`, `nowView`, `recordsView`, `timecardView`, `payrollView`, `contractView`, `staffView`) | 탭별 화면 |
| 이달의 우수직원 (`SCORE`, `scoreMonth`, `awardRank`, `awardView`, `myScoreCard`, `AWACT`) | 점수 기준은 `SCORE` 한 곳에서 바꿔요. 추천에서 빼는 최소 점수는 `AWARD_MIN_POSSIBLE` |
| 뒤로 · 처음으로 (`navBar`, `navBack`, `navHome`, `atHome`, `trackNav`) | 첫 화면이 아니면 맨 위 버튼. 새 화면 단계를 만들면 `navBack`에서 어디로 돌아갈지 정해 주세요. 사장님 화면에서 뒤로 갈 때 다시 열 화면은 `NAV_KEEP` |
| 한국어 / Tiếng Việt (`VI` 사전, `T`, `TT`, `TV`, `BI`, `langSwitch`) | 직원 화면 문구. 새 문구를 `T('…')`로 쓰면 `VI` 사전에 베트남어를 꼭 넣어요 (`tests/lang.test.js`가 빠진 문구를 찾아 실패시켜요). 사장님 화면은 번역하지 않아요 |
| 업무 지시·사진 보고 (`tasksView`, `taskForm`, `repCard`, `trStatus`, `kioskTaskStep`, `phoneView`, `phoneTask`, `TRACT`) | 사장님 '업무 보고' 탭, 태블릿 출근 뒤 공지·퇴근 안내(`notices`/`remind`/`outwarn` 단계), 직원 휴대폰 화면(mode `phone`, 주소 끝 `#phone`), 60일 사진 정리(`cleanWorkPhotos`) |
| 전자 근로계약서 (`contractBody`, `kioskContract`, `CACT`) | 계약서 문구, 서명판, 버전 관리 |
| 세무사 전달 (`reportRows`, `reportText`, `sendReport`, `autoReport`, `RACT`) | 급여 내역 정리·발송 |
| 백업 (`readAllPunches`, `BACT`) | 전체 백업·엑셀 |
| 동작 (`ACT`) | 버튼(`data-act`)마다 실행할 일 |
| 시작 (`boot`) | 저장소 연결, 실시간 구독, 1초·30초 타이머 |

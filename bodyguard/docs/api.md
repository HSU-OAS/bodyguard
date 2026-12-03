# BODYGUARD API

FastAPI 백엔드(`backend/app/`)의 HTTP API 목록이다. 기계가 읽는 원본은 같은 폴더의 [`openapi.json`](openapi.json)이며, 개발 모드 앱에서 그대로 뽑았다(2026-12-03, 경로 35개). 뽑는 명령은 [reproduce.md](reproduce.md#api-타입-다시-만들기)에 있다.

- 기본 주소: 운영 `https://bodyguard-black.vercel.app/api/v1`, 로컬 `http://127.0.0.1:8000/api/v1` (Vite 개발 서버 `http://localhost:5173/api`로도 접근)
- **운영(`BODYGUARD_ENVIRONMENT=production`)에서는 `/docs`와 `/openapi.json`을 끈다.** 개발 모드에서만 `http://127.0.0.1:8000/docs`(Swagger UI)가 열린다. ReDoc은 어디서도 켜지 않는다
- 프런트의 TypeScript 타입은 `frontend/src/api/generated/`에 이 명세로 생성한다(`pnpm gen:api`)

## 공통 규칙

### 세션과 CSRF

| 항목 | 내용 |
|---|---|
| 세션 | HttpOnly 쿠키. 운영 `__Host-bodyguard_session`(Secure), 개발 `bodyguard_session`. SameSite=Lax, Path=/ |
| 세션 수명 | 로그인 세션: 마지막 활동 후 30분, 최대 8시간. 익명 세션: 10분 |
| CSRF 토큰 | `GET /auth/csrf`가 돌려주는 64자 값. 메모리에만 두고 localStorage에 저장하지 않는다. 로그인·가입 인증 때 세션과 함께 새로 발급된다 |
| 모든 POST | `Origin` 헤더가 `BODYGUARD_ORIGIN`과 정확히 같고 `X-CSRF-Token`이 현재 세션의 토큰이어야 한다. 아니면 403. 이 검사는 라우트보다 먼저 미들웨어에서 한다 |
| 읽기 결합 헤더 | 개인 데이터 GET은 `X-CSRF-Token`과 `X-Account-ID`(내 사용자 ID)를 선택적으로 받는다. 보내면 둘 다 현재 세션과 맞아야 하고, 아니면 403. 웹은 항상 둘 다 보낸다. **`/profile`은 GET·POST 모두 두 헤더가 필수다** |
| 소유자 | 기록·설정의 주인은 세션으로만 정한다. 요청 본문에 사용자 ID를 넣지 않는다 |

표의 "인증" 열: **없음** = 로그인 불필요, **세션** = 로그인 세션 필요(없으면 401), **익명+CSRF** = 로그인 전 세션의 CSRF(먼저 `GET /auth/csrf`).

### 오류 형식

모든 오류는 `{"detail": "<고정 한국어 문구>"}`다. 입력값·비밀번호·코드는 오류에 되돌려 주지 않는다.

| 코드 | 뜻 | 대표 문구 |
|---|---|---|
| 400 | 코드·링크·challenge가 틀렸거나 만료 | `인증 코드를 다시 확인해 주세요.` |
| 401 | 로그인 필요 / 이메일·비밀번호 불일치 | `로그인이 필요합니다.` |
| 403 | Origin·CSRF·결합 헤더 불일치 | `요청을 확인할 수 없습니다.` |
| 404 | 없거나 남의 리소스 (구분하지 않음) | `기록을 찾을 수 없습니다.` |
| 409 | 같은 ID에 다른 내용, 삭제 대상 변경, 수정 번호 충돌 | `같은 기록의 내용이 다릅니다.` |
| 422 | 입력 형식 오류 (필드 정보 없음) | `입력 형식을 확인해 주세요.` |
| 429 | 요청 제한. `Retry-After`(초) 헤더 포함 | `잠시 후 다시 시도해 주세요.` |
| 503 | DB 연결 실패 / 메일 발송 실패 | `서비스 연결을 다시 시도해 주세요.` |

모든 응답에 `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`를 붙인다. 시각은 시간대가 붙은 ISO 8601(`2026-11-29T10:00:00Z`), ID는 소문자 UUID다.

### 요청 제한

| 대상 | 한도 |
|---|---|
| 가입 + 인증 코드 재발송 + 비밀번호 재설정 요청 + 탈퇴 코드 요청 (메일 발송 공통) | 같은 이메일 시간당 5회, 같은 IP 시간당 20회 |
| 가입 코드 재발송 간격 | 60초 |
| 로그인 실패 | 같은 이메일 15분 10회, 같은 IP 15분 30회 |
| 비밀번호 재설정 실행 | IP당 분당 30회 |
| 익명 세션 새 발급 (`GET /auth/csrf`) | IP당 분당 100회 |
| 코드 오답 | 가입·탈퇴 코드 각각 5회 |

---

## 1. 인증

| 메서드 | 경로 | 인증 | 하는 일 | 요청 | 성공 응답 | 주요 오류 |
|---|---|---|---|---|---|---|
| GET | `/auth/csrf` | 없음 | 익명 세션 쿠키를 만들거나(없을 때) 현재 세션의 CSRF 토큰을 준다. 만료 데이터 정리도 함께 | — | 200 `{csrf_token}` | 429 |
| POST | `/auth/signup` | 익명+CSRF | 가입 시작. 6자리 코드를 메일로 보낸다(10분 유효) | `{email, password}` 비밀번호 8~128자 | 202 `{challenge_id}` (43자) | 403, 422, 429, 503 메일 실패 |
| POST | `/auth/verify` | 익명+CSRF | 코드 확인 후 계정 생성·로그인. 세션과 CSRF를 새로 발급 | `{challenge_id, code}` code는 숫자 6자리 | 201 `{id, email, csrf_token}` | 400 틀림·만료·이미 가입된 이메일, 403 |
| POST | `/auth/resend` | 익명+CSRF | 새 코드 재발송(이전 코드 무효) | `{challenge_id}` | 202 (본문 없음) | 400 가입 다시 시작, 429 60초 이내, 503 |
| POST | `/auth/login` | 익명+CSRF | 이메일 로그인. 세션과 CSRF를 새로 발급 | `{email, password}` | 200 `{id, email, csrf_token}` | 401 불일치, 429 |
| POST | `/auth/logout` | 세션 (만료 세션은 Origin만) | 세션 폐기, 쿠키 삭제 | — | 204 | 403 |
| GET | `/me` | 세션 | 내 계정. 세션 활동 시각을 갱신한다 | — | 200 `{id, email}` | 401 |
| POST | `/auth/password/forgot` | 익명+CSRF | 재설정 메일 요청. 등록 여부와 관계없이 같은 응답. 메일은 응답 뒤 백그라운드로 보낸다 | `{email}` | 202 `{detail: "요청을 접수했습니다. …"}` | 429, 503 SMTP 미설정 |
| POST | `/auth/password/reset` | 익명+CSRF | 메일 링크의 토큰으로 비밀번호 변경. 기존 세션 전부 무효, 자동 로그인 없음 | `{token, password}` token 43자 | 204 (쿠키 삭제) | 400 만료·사용됨, 429 |

이메일은 앞뒤 공백 제거와 소문자화만 한다(Gmail의 `.`·`+`는 그대로). 재설정 링크는 `BODYGUARD_ORIGIN + /password/reset#token=…` 형식이며 30분, 한 번만 쓸 수 있다.

### 쓰지 않는 Google 경로

Google 로그인은 화면에서 제거했다. 아래 경로는 코드에 남아 있지만 `BODYGUARD_GOOGLE_CLIENT_ID`/`_SECRET`을 설정하지 않아 운영에서도 꺼져 있다.

| 메서드 | 경로 | 미설정 시 동작 |
|---|---|---|
| GET | `/auth/google/status` | 200 `{configured: false}` |
| GET | `/auth/google/login` | JSON 요청은 503, 브라우저 탐색(`Accept: text/html`)은 303 → `/login?google=unavailable` |
| GET | `/auth/google/callback` | 303 → `/login?google=unavailable` |

## 2. 스트레칭 기록

코칭 화면의 **기록 저장**이 쓰는 API다. 영상·관절 좌표·점수는 받지 않는다. 응답의 `provenance: "client-reported"`는 브라우저가 보고한 수행 요약이라는 뜻이며 자세 정확성·효과를 인증하지 않는다.

| 메서드 | 경로 | 인증 | 하는 일 | 요청 | 성공 응답 | 주요 오류 |
|---|---|---|---|---|---|---|
| POST | `/records/stretch` | 세션+CSRF | 수행 요약 저장. 같은 ID·같은 내용 재전송은 200 | `StretchInput` (아래) | 201 / 200 `StretchOut` | 409 같은 ID 다른 내용, 422 |
| GET | `/records/stretch` | 세션 | 기간 목록. 종료 시각 최신순 | 쿼리 `start`, `end`(시작 포함·끝 제외), `limit` 1~100(기본 20), `offset` 0~10000 | 200 `{items, has_more, total_count, total_observed_ms}` | 401, 422 |
| GET | `/records/stretch/{record_id}` | 세션 | 상세 | — | 200 `StretchOut` | 404 (남의 기록도 404) |
| POST | `/records/stretch/delete-preview` | 세션+CSRF | 기간 삭제 미리보기. 지우지 않고 대상 수와 서명된 확인값을 준다(10분 유효) | `{start, end}` | 200 `{start, end, cutoff, expires_at, count, fingerprint, signature}` | 422 |
| POST | `/records/stretch/delete` | 세션+CSRF | 미리보기 값 전체로 삭제 | 미리보기 응답 + `confirmation: "delete-stretch-records"` | 200 `{deleted}` | 403 서명 불일치, 409 대상 변경 |
| GET | `/records/dashboard` | 세션 | 하루·한 주 단위 합계(자세 요약 시간, 부위별 지표, 스트레칭 완료·중단·건너뜀 수) | 쿼리 `date`(YYYY-MM-DD), `period`(`day`\|`week`), `timezone`(IANA, 예 `Asia/Seoul`) | 200 `DashboardOut` | 422 날짜·시간대 |

`StretchInput`

| 필드 | 형식 |
|---|---|
| `id` | 소문자 UUID (브라우저가 만든다. 재전송해도 한 건) |
| `motion_id` | `neck-side`, `shoulder-shrug`, `arm-overhead`, `lateral-trunk`, `cross-body-shoulder`, `overhead-clasp` (형식 `^[a-z0-9][a-z0-9-]{0,63}$`) |
| `protocol_version` | 판정 기준 버전, 현재 `form-candidate-v1` |
| `started_at`, `ended_at` | 시간대 포함 시각. 끝이 현재보다 5분 넘게 미래면 422 |
| `outcome` | `completed` \| `interrupted` \| `skipped` |
| `observed_ms` | 0~86,400,000. 시작~끝 사이 시간보다 클 수 없다 |
| `repetitions` | 0~10,000. `skipped`이면 `observed_ms`와 함께 0 |

`StretchOut`은 위 필드에 `created_at`, `provenance`가 붙는다. 변화 보기(`/changes`)와 홈의 "최근 7일" 요약은 목록 API의 `total_count`·`total_observed_ms`만 쓴다.

### 자세 요약 (FR-R-03)

기록 하나에 붙는 자세 요약이다. 브라우저가 코칭 중 계산한 **단계별 최대 도달(각도 °·비율 %), 유지 중 평균·흔들림, 유지 시간, 교정 안내가 나온 시간, 인식이 끊긴 비율**만 받는다. 관절 좌표·영상·모르는 필드는 422로 거부한다. 값은 검증 중인 측정값이다. 기록에 외래 키(CASCADE)로 매달려 있어 기록 삭제·탈퇴 때 함께 지워진다.

| 메서드 | 경로 | 인증 | 하는 일 | 요청 | 성공 응답 | 주요 오류 |
|---|---|---|---|---|---|---|
| POST | `/records/stretch/{record_id}/form` | 세션+CSRF | 자세 요약 저장. 같은 내용 재전송은 200 | `FormSummary` (아래) | 200 `FormSummary` | 404 내 기록 아님, 409 다른 내용, 422 |
| GET | `/records/stretch/{record_id}/form` | 세션 | 기록 하나의 자세 요약 | — | 200 `FormSummary` | 404 |
| GET | `/records/form` | 세션 | 기간 안 자세 요약 목록(변화 보기). 종료 시각 최신순 | 쿼리 `start`(필수), `end`, `limit` 1~500(기본 200) | 200 `{items: [{record_id, motion_id, ended_at, form}]}` | 422 |

`FormSummary`: `version`(`form-summary-v1`), `steps`(1~10개: `label` 한글·숫자 20자, `unit` `°`\|`%`, `goal`, `peak`, `hold_avg`, `wobble`, `hold_ms`), `cues`(0~6개: `text` 한글 문구 40자 — 영어·기호 지시문 거부, `ms`), `lost_ratio`(0~1).

### 기록 설명 (FR-21, AI 요약·AI 코치)

저장된 기록을 쉬운 말로 설명한다. 판정·추천·진단은 하지 않는다. 서버가 DB 기록으로 집계 사실을 만들어 팀 LLM(Ollama 호환 `/api/chat`)에 보내고, 답을 검사한다. LLM이 없거나(`BODYGUARD_LLM_*` 미설정), 8초 안에 답하지 않거나, 검사에 두 번 걸리거나, 계정당 시간당 30회를 넘으면 규칙으로 만든 기본 요약을 준다. 이 경우도 200이다.

| 메서드 | 경로 | 인증 | 하는 일 | 요청 | 성공 응답 | 주요 오류 |
|---|---|---|---|---|---|---|
| POST | `/explain/record/{record_id}` | 세션+CSRF | 내 기록 하나 설명 (같은 동작의 최근 7일 횟수, 있으면 방향별 최대 도달과 자주 나온 안내) | 본문 없음 (`{}` 허용) | 200 `{text, source}` | 401, 403, 404 (남의 기록도 404) |
| POST | `/explain/recent` | 세션+CSRF | 최근 14일 설명 (날 수, 횟수, 시간 합계, 이번 주·그 전 주, 동작별 횟수, 있으면 동작·방향별 평균 최대와 좌우 차이, 자주 나온 안내) | 본문 없음 | 200 `{text, source}` | 401, 403 |
| POST | `/explain/warm` | 세션+CSRF | AI 코치 모델을 노트북 메모리에 미리 올려 두라고 알린다. 사용자 정보는 보내지 않고 시간당 설명 횟수에 넣지 않는다. 서버는 1분에 한 번만 노트북에 보낸다 | 본문 없음 | 200 `{}` (결과를 알려 주지 않음) | 401, 403 |

- `source`: `"ai"`(검사를 통과한 LLM 문장) 또는 `"basic"`(기본 요약). 화면은 둘을 구분해 표시한다.
- LLM으로 가는 값: 동작 이름, 결과, 유지 시간, 횟수·날 수(단위 포함). 이름·이메일·계정 ID·기록 ID는 보내지 않는다. 생성 문장은 저장하지 않고, 로그에는 결과 종류와 걸린 시간만 남긴다.
- 검사: 길이 10~300자, 마크다운·링크·금지어(진단·질환·치료 등) 없음, 입력에 없는 동작 이름·숫자 없음, 숫자와 단위(일·번·초·분·가지) 짝이 입력과 같음. 평가는 [`final/llm-evaluation.md`](final/llm-evaluation.md).

## 3. 기본 정보와 알림 설정

| 메서드 | 경로 | 인증 | 하는 일 | 요청 | 성공 응답 | 주요 오류 |
|---|---|---|---|---|---|---|
| GET | `/profile` | 세션 + `X-CSRF-Token`·`X-Account-ID` 필수 | 기본 정보 조회. 저장한 적 없으면 모두 null, `revision: 0` | — | 200 `ProfileOut` | 403 헤더 없음 |
| POST | `/profile` | 세션+CSRF + `X-Account-ID` 필수 | 기본 정보 저장. 모든 값을 null로 보내면 삭제 | `{nickname, age, height_cm, weight_kg, gender, revision}` | 200 `ProfileOut` (`revision` +1) | 409 다른 화면에서 먼저 수정, 422 |
| GET | `/settings/notifications` | 세션 | 알림 설정 조회. 저장 전 기본값 | — | 200 `NotificationPreferences` | 401 |
| POST | `/settings/notifications` | 세션+CSRF | 알림 설정 저장 | `NotificationPreferences` | 200 같은 값 | 422 |

- `ProfileOut`: `nickname`(1~60자), `age`(0~150 정수), `height_cm`·`weight_kg`(0 초과~1000), `gender`(`male`\|`female`\|null), `revision`. 모두 선택값이며 판정에는 쓰지 않는다
- `NotificationPreferences`: `posture_enabled`, `posture_minutes`(1~1440, 기본 5), `sitting_enabled`, `sitting_minutes`(1~1440, 기본 50), `sound_enabled`(기본 false). **저장만 하며 이 값으로 알림을 보내는 기능은 아직 없다**

## 4. 자세 기록과 기준선

앉은 자세를 1분 단위로 요약해 올리는 API와 그 비교 기준(개인 기준선)이다. 조회·삭제 화면(`/posture-records`)은 있지만, **현재 운영 화면에는 이 요약과 기준선을 만들어 보내는 흐름이 없다.** 그래서 운영에서는 빈 목록이 나온다.

| 메서드 | 경로 | 인증 | 하는 일 | 요청 | 성공 응답 | 주요 오류 |
|---|---|---|---|---|---|---|
| POST | `/baselines` | 세션+CSRF | 개인 기준선 저장. 새 ID면 이전 기준선은 비활성 이력으로 남는다 | `{id, client_version, neck, shoulder, trunk}` 각 부위 `{method, unit, value}`, 어깨 필수·목/몸통 null 가능 | 201 / 200 재전송 `BaselineOut` | 409 같은 ID 다른 내용, 503 잠금 시간 초과 |
| GET | `/baselines/active` | 세션 | 현재 기준선 | — | 200 `BaselineOut` 또는 `null` | 401 |
| GET | `/baselines/{baseline_id}` | 세션 | 내 기준선 이력 하나 | — | 200 `BaselineOut` | 404 |
| POST | `/summaries/batch` | 세션+CSRF | 1분 요약 1~60개 저장 | `{items: [MinuteInput…]}` | 201 새 분 있음 / 200 전부 재전송 `{items, has_more}` | 409 같은 분 다른 내용(전체 취소), 422 기준선 불일치 |
| GET | `/summaries` | 세션 | 기간 목록, 분 최신순 | 쿼리 `start`, `end`, `limit` 1~100, `offset` 0~10000 | 200 `{items, has_more}` | 422 |
| POST | `/summaries/delete-preview` | 세션+CSRF | 기간 삭제 미리보기(10분 유효) | `{start, end}` | 200 확인값 | 422 |
| POST | `/summaries/delete` | 세션+CSRF | 기간 삭제 | 확인값 + `confirmation: "delete-minute-summaries"` | 200 `{deleted}` | 403, 409 |

`MinuteInput`: `minute_start`(UTC 분 시작), `baseline_id`, `client_version`, 전체 시간 6개(`coverage_sec`, `measured_sec`, `unmeasurable_sec`, `present_sec`, `background_sec`, `any_bad_sec`, 각 0~60), 부위 3개(`neck`, `shoulder`, `trunk`) 각각 `{method, unit, dev_mean, measured_sec, bad_sec}`. 스트레칭 기록 삭제 확인값과 자세 기록 삭제 확인값은 서로 바꿔 쓸 수 없다.

## 5. 회원 탈퇴

| 메서드 | 경로 | 인증 | 하는 일 | 요청 | 성공 응답 | 주요 오류 |
|---|---|---|---|---|---|---|
| POST | `/me/delete/start` | 세션+CSRF | 현재 이메일로 탈퇴 확인 코드 발송(10분, 새 요청이 이전 코드를 대체) | `{}` (빈 객체만) | 202 `{challenge_id}` | 429, 503 메일 실패 |
| POST | `/me/delete/confirm` | 세션+CSRF | 코드 확인 후 계정·기본 정보·설정·기록·기준선·자세 기록·모든 세션을 한 트랜잭션으로 삭제 | `{challenge_id, code, confirmation: "delete-my-account"}` | 204 (쿠키 삭제) | 400 코드 틀림·만료, 401, 503 잠금 충돌(아무것도 지우지 않음) |

화면에서는 확인문으로 "탈퇴"를 입력받고, API에는 고정값 `delete-my-account`를 보낸다.

## 6. 상태 점검

| 메서드 | 경로 | 인증 | 하는 일 | 성공 응답 | 실패 |
|---|---|---|---|---|---|
| GET | `/health/live` | 없음 | 프로세스 생존. DB를 쓰지 않는다 | 200 `{status: "alive"}` | — |
| GET | `/health/ready` | 없음 | PostgreSQL 18·최신 마이그레이션·필수 테이블·권한·FK를 읽기 전용으로 확인 | 200 `{status: "ready"}` | 503 `{status: "unavailable"}` |

운영(Neon pooler 연결)에서는 `/health/ready`가 503을 돌려준다. 준비 점검이 직접 연결을 전제로 해서다([deploy-vercel.md](deploy-vercel.md) 확인 표). 로컬 PostgreSQL 18에서는 200이다.

---

## 호출 예 (로컬)

```bash
B=http://127.0.0.1:8000/api/v1
O='Origin: http://localhost:5173'
CSRF=$(curl -s -c jar -b jar $B/auth/csrf | python3 -c 'import sys,json;print(json.load(sys.stdin)["csrf_token"])')
curl -s -c jar -b jar -H "$O" -H "X-CSRF-Token: $CSRF" -H 'Content-Type: application/json' \
     -d '{"email":"dev@example.com","password":"local-dev-password-123"}' $B/auth/login
# 응답의 csrf_token으로 CSRF를 바꿔 이후 POST에 쓴다
curl -s -b jar $B/me
curl -s -b jar "$B/records/stretch?limit=5"
```

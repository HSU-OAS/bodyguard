# BODYGUARD 최종 기술보고서

- 과목: 한성대학교 오픈소스 AI·SW 융합 프로젝트 (2026-2)
- 팀: UHI — 허윤, 이성수
- 작성일: 2026-11-29 · 기준 코드: `main` 52d98ad7
- 서비스 주소: https://bodyguard-black.vercel.app
- 함께 보는 문서: [성능평가서](performance-evaluation.md) · [사용자평가서](user-evaluation.md) · [라이선스·보안 체크리스트](license-security-checklist.md)

이 보고서의 수치는 2026-11-29에 직접 실행한 명령 결과이거나 저장소 파일에 있는 기록이다. 실제 사람을 대상으로 한 정확도 검증과 사용자 평가는 **아직 하지 않았다**(11절). 경로는 따로 적지 않으면 `bodyguard/` 기준이다. ADR-00NN은 `AGENTS.md`·`docs/prd.md`가 참조하는 결정 기록 번호다(이 저장소에는 `docs/adr/` 폴더가 없다).

---

## 1. 개요

BODYGUARD는 노트북 웹캠 하나로 스트레칭 동작을 코칭하는 웹 서비스다. 사용자가 동작과 세트 수를 고르면, 화면에 목각 인형 두 개가 나온다. 하나는 카메라로 읽은 사용자 자세를 따라 움직이는 "나", 다른 하나는 목표 동작을 보여 주는 "시범"이다. 자세가 목표 구간에 들어가 5초 동안 유지되면 다음 단계로 넘어가고, 끝나면 수행 요약을 계정에 저장해 기록과 최근 14일 변화를 볼 수 있다.

### 1.1 문제

- 혼자 스트레칭할 때 자세가 맞는지 알기 어렵다. 영상 강의는 내 자세를 봐 주지 않는다.
- 카메라로 자세를 보는 서비스는 영상이 어디로 가는지가 부담이다.
- 웹캠 한 대의 2D 추정은 깊이·가림에 약하다. 애매한 자세를 "잘했다"고 하면 잘못된 동작을 굳힌다.

### 1.2 목표

| 목표 | 구체적 기준 | 출처 |
|---|---|---|
| 설치 없이 노트북 브라우저에서 동작 | 데스크톱 Chrome·Edge, HTTPS | `docs/prd.md` NFR-09 |
| 영상·관절 좌표를 브라우저 밖으로 보내지 않음 | 서버에는 요약만 | ADR-0003, `docs/prd.md` NFR-07 |
| 애매하면 통과시키지 않음 | 가시성이 낮은 관절로 값을 만들지 않음 | `docs/constitution.md` P3 |
| 실시간 반응 | 추론 15fps 이상, 피드백 1초 이내 | 차터, `docs/prd.md` NFR-01/02 |
| 판정 신뢰 | 관찰자 판정 일치율 80% 이상 | 차터, NFR-04 |
| 사용성 | 10명 이상, 만족도 4.0/5, Critical 오류 0 | 차터, NFR-05 |
| 진단하지 않음 | 질환명·진단 문구 없음, 측정값으로만 말함 | ADR-0008, `AGENTS.md` |

판단이 부딪힐 때의 우선순위는 개인정보 → 오판정 방지 → 실시간성 → 기능이다(`AGENTS.md`, `docs/constitution.md`).

---

## 2. 범위

### 2.1 구현한 것 (운영 주소에서 동작)

| 영역 | 기능 | 주요 코드 |
|---|---|---|
| 계정 | 이메일 가입(6자리 코드 메일 인증, 팀 Gmail SMTP), 로그인, 비밀번호 재설정, 프로필, 알림 설정, 회원 탈퇴(메일 확인 후 계정·기록 삭제) | `backend/app/main.py`, `profiles.py`, `notification_preferences.py`, `withdrawal.py` |
| 홈 `/start` | 마네킹 무대에서 5개 동작 미리보기, 세트 수 1~5 선택 | `frontend/src/pages/StageHomePage.tsx`, `stretch/form/sets.ts` |
| 코칭 `/coach/:motion` | 카메라 → Web Worker 안의 MediaPipe 자세 추정 → 판정 → 두 마네킹·카메라 창·안내 문구. 중립 자세 기준 맞추기, 단계별 5초 유지, 일시정지·끝내기 | `pages/FormCoachPage.tsx`, `coach/formPlayback.ts`, `pose/workerInference.ts`, `stretch/form/*` |
| 기록 | 결과 저장(요약 8개 필드), 기록 목록·상세, 기간 삭제 | `backend/app/records.py`, `frontend/src/api/records.ts` |
| 변화 보기 `/changes` | 최근 14일 날짜별 스트레칭 시간 막대, 최근 7일과 그 전 7일 비교. 기록 목록 API로 받은 요약을 브라우저에서 날짜별로 합산 | `pages/ChangesPage.tsx`, `api/records.ts` |
| 운영 | Vercel 배포, Neon PostgreSQL, 빌드 시 마이그레이션, 생존·준비 점검 | 루트 `vercel.json`, `backend/app/build_migrate.py`, `readiness.py` |

동작 5개: 목 옆으로 기울이기, 어깨 으쓱하기, 팔 위로 뻗기, 옆구리 늘이기, 양손 깍지 끼고 위로 뻗기(`frontend/src/stretch/form/motions.ts`). 팔 교차 어깨 늘이기는 2026-12-02에 서비스에서 뺐다(판정 코드와 기록 ID는 예전 기록 표시용으로 남김).

### 2.2 구현하지 않았거나 화면에서 뺀 것

| 항목 | 상태 | 근거 |
|---|---|---|
| 자세 요약·자세 변화(FR-R-03 확장, 2026-12-02) | 구현함. 코칭 중 단계별 최대 도달(각도·%)·흔들림·교정 안내 시간을 기록에 저장(좌표 아님), 결과 카드·변화 보기·AI 설명에 표시. 실제 사람 측정 정확도는 미검증 | `docs/api.md` 자세 요약, `docs/final/llm-evaluation.md` 3-1 |
| 로컬 LLM 코칭 설명(FR-21) | 구현함(결과 카드 AI 요약, AI 코치 화면). 합성 40개 검사 통과 98%, p95 1.5초. 운영은 Tailscale Funnel과 토큰 게이트로 노트북 Ollama에 연결. 자주 나온 안내·좌우 차이에 맞춘 정해진 조언(주의할 점)을 함께 전달 | `docs/llm-plan.md`, `docs/final/llm-evaluation.md` |
| 자세 알림, PDF 리포트, 변화 탐지(PyOD) | 첫 출시에서 제외(2026-10-11 결정). 원래 요구와 일부 코드는 보존 | `docs/release-plan.md` |
| Google 로그인 | 화면에서 제거(PR #216). 서버 경로는 Google 설정이 없으면 꺼진 상태로 남음 | `backend/app/config.py` `google_configured` |
| 자세 기록(1분 요약) | API(`/api/v1/summaries`)는 있으나 운영 화면에서 이를 만드는 측정 기능이 없어 항상 비어 있음. 2026-11-29 커밋 c3aab2bf에서 홈 메뉴에서도 뺐다 | `backend/app/summaries.py`, `git log` |
| Blender 남녀 3D 아바타 | 시제품. 출시판은 mannequin.js 목각 인형 | `docs/avatar-production.md`, `AGENTS.md` |
| 실제 사람 정확도 검증, 사용자 평가 | 미실시 | [사용자평가서](user-evaluation.md) |
| 모바일 브라우저·앱, 다국어 | 범위 밖 | `docs/prd.md` NFR-09/10 |

---

## 3. 아키텍처

```
┌──────────────────────── 사용자 노트북 (Chrome) ────────────────────────┐
│                                                                          │
│  웹캠 ─▶ <video> ─▶ requestVideoFrameCallback ─▶ VideoFrame 전달(transfer) │
│                                                     │                    │
│                                         ┌───────────▼───────────┐        │
│                                         │ Web Worker            │        │
│                                         │ MediaPipe Pose (lite) │        │
│                                         │ WASM + 모델 5.8MB     │        │
│                                         └───────────┬───────────┘        │
│                                    관절 33개(x,y,z,가시성)                │
│                                                     ▼                    │
│  판정 엔진 (순수 TS, 브라우저 API 없음)                                   │
│   measure → smoother → baseline → motion.evaluate → progression          │
│        │                                   │                             │
│        ▼                                   ▼                             │
│  mannequin.js + Three.js 무대        단계·유지 시간·안내 문구             │
│  ("나" / "시범" 목각 인형)                  │                             │
│                                             ▼ 끝난 뒤 사용자가 저장       │
│                               요약 8개 필드만 (영상·좌표 없음)            │
└─────────────────────────────────────────────┬────────────────────────────┘
                                              │ HTTPS, 같은 출처, 세션 쿠키 + CSRF
┌─────────────────────────────────────────────▼────────────────────────────┐
│ Vercel (Services, 한 프로젝트)                                            │
│   /*      → frontend: Vite 정적 빌드 (엣지 캐시)                          │
│   /api/*  → backend: FastAPI 서버리스 함수 (sin1 싱가포르)                 │
└─────────────────────────────────────────────┬────────────────────────────┘
                                              │ pooler 연결 (psycopg 3)
                                ┌─────────────▼─────────────┐   ┌───────────┐
                                │ Neon PostgreSQL (싱가포르) │   │ Gmail SMTP│
                                │ 계정·세션·기록·설정        │   │ 인증 메일  │
                                └────────────────────────────┘   └───────────┘
```

- 화면과 API가 같은 주소(same origin)라서 CORS가 필요 없고, 세션 쿠키를 `__Host-` 접두사와 `SameSite=Lax`로 묶을 수 있다.
- `frontend/src/posture/`와 `stretch/`는 DOM·MediaPipe·Three.js를 import하지 않는다(ADR-0012). 그래서 판정을 카메라 없이 관절 좌표만으로 시험할 수 있다.

---

## 4. 기술 선택과 대안

| 영역 | 선택 | 검토한 대안 | 선택 이유 |
|---|---|---|---|
| 자세 추정 위치 | 브라우저(MediaPipe Tasks Vision 1.0.1) | 서버에서 영상 추론 | 영상 업로드가 없다. 대신 사용자 기기 성능에 기대야 해서 성능 검증이 필요하다(TRD 대안 비교표) |
| 추론 스레드 | Web Worker + `VideoFrame` 전달 | 메인 스레드 추론 | 시제품에서 추론이 메인 스레드를 쓰면 화면이 버벅일 수 있다는 기록(`docs/tasks.md` 359행)에 따라 워커로 옮겼다. 렌더는 측정에서 60FPS 유지(성능평가서 5절) |
| 추정 모델 | `pose_landmarker_lite` | full(9.4MB), heavy(30.7MB) | 느린 노트북에서도 응답 제한 안에 들게 가벼운 모델(`coach/formPlayback.ts` 주석). 얼굴·손 추정은 코칭에 쓰지 않는다 |
| 판정 방식 | 규칙 기반(각도·비율 임계값, 사용자 기준선 대비) | 학습형 분류기 | 재현 가능하게 시험할 수 있고, 왜 통과·불통과인지 문구로 설명할 수 있다. 임계값은 후보(`form-candidate-v1`) |
| 아바타 | mannequin.js 5.2.3 (GPL-3.0) + Three.js 0.186 | Blender로 만든 남녀 GLB 아바타(시제품), 2D 스켈레톤 | 코드로 만들어 불러올 에셋이 없고 관절을 바로 돌릴 수 있다. GPL-3.0이라 앱 전체를 GPL-3.0 조건으로 배포한다(체크리스트 2.1절) |
| 프런트엔드 | React 19.3, React Router 8.4, Vite 8.3, TypeScript 6.0, Tailwind 4.3 | — | ADR-0015 기술 스택 결정(`AGENTS.md` 기술 스택 표). TS 7은 API 타입 생성 도구가 깨져 올리지 않음(`AGENTS.md`) |
| 백엔드 | FastAPI 0.141 + Pydantic 2 + SQLAlchemy 2.1 + Alembic, Python 3.14 | — | 입력 검증을 모델로 선언하고 OpenAPI로 프런트 타입을 생성(`pnpm gen:api`) |
| 인증 | 서버 저장 세션 + HttpOnly 쿠키 + CSRF 토큰 | JWT를 브라우저 저장소에 보관 | 즉시 폐기·만료·비밀번호 변경 시 무효화가 쉽고, 스크립트가 토큰을 읽을 수 없다 |
| 비밀번호 | argon2 (pwdlib) | bcrypt | 현재 권장 해시 |
| 배포 | Vercel Services(화면+API 한 프로젝트, 팀 Pro) + Neon 무료 | Docker Compose 자체 서버 | 추가 비용 없이 HTTPS·같은 출처 배포(이미 쓰던 팀 Pro 요금제). Docker 경로는 로컬 개발 DB용(`compose.yaml`) |
| 횟수 제한 | PostgreSQL 행 잠금으로 직접 구현 | slowapi(초기 스택 표) | 서버리스 인스턴스가 여러 개여도 DB 하나로 원자적으로 센다(`backend/app/security.py` `quota`) |

초기 스택 표(`AGENTS.md`)에 있던 TanStack Query, Zod, Recharts, idb, WeasyPrint, PyOD, slowapi는 현재 `package.json`·`pyproject.toml`에 없다. 출시 범위가 줄면서 쓰지 않게 된 것이다.

---

## 5. 데이터 흐름과 개인정보 경계

| 데이터 | 어디서 생기나 | 어디까지 가나 | 저장 |
|---|---|---|---|
| 카메라 영상 | 브라우저 `<video>` | 같은 탭의 Web Worker(전달 후 즉시 닫음) | 없음 |
| 관절 좌표(33점) | 워커의 MediaPipe | 메인 스레드 판정 엔진·마네킹 | 없음(메모리) |
| 판정 결과·안내 | 판정 엔진 | 화면 | 없음 |
| 수행 요약 | 코칭이 끝난 뒤 | 사용자가 저장을 누르면 API | Neon `stretch_records` |
| 계정 | 가입 | API | 이메일, argon2 해시 |

서버가 받는 수행 요약은 다음 8개 필드뿐이며, 그 외 필드가 있으면 요청을 거부한다(`extra="forbid"`, `backend/app/records.py` `StretchInput`).

| 필드 | 뜻 | 검증 |
|---|---|---|
| `id` | 기록 UUID(브라우저가 만듦, 중복 저장 방지) | UUID 형식 |
| `motion_id` | 동작 ID(예: `arm-overhead`) | 소문자·숫자·하이픈 64자 |
| `protocol_version` | 판정 기준 버전(`form-candidate-v1`) | 형식 |
| `started_at`, `ended_at` | 시작·끝 시각 | 시간대 포함, 끝 ≥ 시작, 24시간 이내 |
| `outcome` | `completed` / `interrupted` / `skipped` | 열거값 |
| `observed_ms` | 유효 관찰 시간 | 0~86,400,000, 경과 시간 이하 |
| `repetitions` | 반복 수 | 0~10,000. `skipped`이면 0 |

`user_id`는 서버가 세션에서 정한다. 응답에는 `provenance: "client-reported"`를 붙여 "브라우저가 보고한 요약이지 서버가 검증한 정답이 아니다"를 표시한다.

확인: 로컬 개발판에서 코칭 20초 동안 네트워크 요청 10건이 모두 같은 출처 GET이었고 요청 본문은 0B였다(성능평가서 5.3절). 프런트 운영 코드에는 `console.log/info/debug`, `MediaRecorder`, `toDataURL`, `toBlob`이 없다(`grep`, 2026-11-29).

---

## 6. 판정 엔진

모두 `frontend/src/stretch/form/`과 `frontend/src/posture/thresholds.ts`에 있는 순수 TypeScript다.

### 6.1 처리 순서

1. **측정(`measure.ts`)** — 코(0)·양 귀(7, 8)·양 어깨(11, 12) 중 하나라도 가시성이 0.55 미만이면 **측정하지 않는다**(null). 팔(팔꿈치·손목)은 가시성 0.5 미만이면 그 팔을 없는 것으로 다룬다. MediaPipe가 좌우를 통째로 뒤집어 읽으면(사용자 왼쪽 어깨가 화면 오른쪽) 라벨을 되돌린다. 계산값: 어깨 폭, 어깨선 기울기, 어깨선 대비 머리 기울기, 머리–어깨 거리/어깨 폭(으쓱 정도), 팔별 위팔–몸 위쪽 각도와 팔꿈치 각도.
2. **평활(`createSmoother`)** — 관절 점에 지수 이동 평균(k = 0.45). 측정이 끊기면 처음부터 다시 시작한다.
3. **기준선(`baseline.ts`)** — 정면을 보고 팔을 내린 채(머리 기울기 < 8°, 팔 각도 ≥ 120°) 30프레임을 연속으로 모아 사용자 기준을 만든다. 흔들리면 다시 센다. 어깨선 각도는 원형 평균을 쓴다. 이후 판정은 절대값이 아니라 **이 사람의 중립 자세 대비** 변화로 한다.
4. **동작 판정(`motions.ts`)** — 동작마다 세 가지 확인 항목을 `ok / warn / bad`로 내고, 가장 먼저 고칠 점 하나를 안내 문구로 고른다.
5. **진행(`stretch/progression.ts`)** — 시작 자세 확인 → 목표 찾기 → 유지(목표 자세인 시간만 누적, 5,000ms) → 시작 자세로 복귀 → 다음 단계. 600ms보다 오래된 프레임이나 600ms보다 긴 공백은 유지 시간에 넣지 않는다(`maxFrameAgeMs`, `maxFrameGapMs`). 끝나는 이유(사용자 종료, 통증, 탭 이탈, 카메라·추론 오류 등)를 구분해 남긴다.

### 6.2 동작별 기준 (후보값, `FORM_THRESHOLDS`, 버전 `form-candidate-v1`)

| 동작 | 확인 항목 | 기준 |
|---|---|---|
| 목 옆으로 기울이기 | 기울이는 방향, 기울기 정도, 어깨는 내려놓기 | 어깨선 대비 머리 기울기 18~45°(시범 30°), 기준 대비 어깨선 변화 ≤ 6° |
| 어깨 으쓱하기 | 양쪽 어깨 올리기, 양쪽 높이 맞추기, 머리는 그대로 | 기준 대비 어깨 폭의 7% 이상 올림, 좌우 차 ≤ 4.5%, 머리 기울기 ≤ 10° |
| 팔 위로 뻗기 | 팔을 위로, 팔꿈치 펴기, 반대 팔·몸통 그대로 | 위팔이 몸 위쪽 방향과 30° 이내, 팔꿈치 ≥ 150°, 몸통 기울기 ≤ 10°, 반대 팔 ≥ 110°(내림) |
| 옆구리 늘이기 | 팔 위로 뻗기, 옆으로 기울이기, 반대 팔 편하게 | 든 팔 ≤ 45°, 기준 대비 어깨선 기울기 12~35°(시범 22°), 반대 팔 ≥ 100° |
| 팔 교차 어깨 늘이기 | 팔을 가슴 앞으로, 팔꿈치 어깨 높이, 어깨 내리기 | 몸 앞을 어깨 폭 25% 이상 가로지름, 팔꿈치 높이 범위, 기준 대비 어깨 올림 ≤ 어깨 폭 5% |
| 양손 깍지 끼고 위로 뻗기 | 양팔 위로, 손 모으기, 몸 곧게 | 양팔 ≤ 30°, 두 손목 간격 ≤ 어깨 폭 70%, 손이 머리보다 어깨 폭 20% 위, 팔꿈치 ≥ 145°, 몸통 기울기 ≤ 8° |

이 수치는 실제 사람 데이터로 맞춘 값이 아니다. 화면에 "검증 중 후보 판정"이라고 표시하고, 사용자평가서의 관찰자 일치율 측정으로 처음 검증한다. 보이지 않는 팔은 절대 통과시키지 않는다(`motions.ts` 머리 주석, e2e F02 "never passes an unseen arm").

---

## 7. 아바타

- `frontend/src/avatar/mannequinStage.ts`가 mannequin.js 인형 두 개(`pair`) 또는 하나(`single`, 홈 미리보기)를 Three.js 장면에 올린다. 남색 그라데이션 배경, 받침대, 그리드를 그리고, 카메라 창이 무대 왼쪽을 가리면 그만큼 비켜 맞춘다.
- "시범"은 동작 정의의 `demo(f, step)`(0 = 쉼, 1 = 목표 자세)를 시간에 따라 반복 재생한다. "나"는 측정값을 기준선 대비 관절 각도로 바꿔(`toCameraView`) 움직이고, 판정 결과에 따라 머리·어깨·팔을 초록(좋음)·주황(주의)·빨강(이탈)으로 강조한다. 확인할 수 없는 부위에는 별도 색을 칠하지 않는다(ADR-0018).
- mannequin.js는 원본 5.2.3을 `frontend/src/vendor/mannequin-js/`에 가져와 4곳을 고쳤다(전체 화면 캔버스·렌더 루프 생성, 파비콘·viewport 삽입 제거 등). 수정 내역은 `MODIFICATIONS.md`에 있다.

---

## 8. 계정·기록 API

모든 경로는 `/api/v1` 아래다. 상태를 바꾸는 요청은 모두 POST이고, POST마다 `Origin` 일치와 `X-CSRF-Token`을 검사한다.

| 경로 | 용도 |
|---|---|
| `GET /health/live`, `GET /health/ready` | 생존 / DB 준비 점검(PostgreSQL 18, 스키마 버전·권한, 읽기 전용·1초 제한) |
| `GET /auth/csrf` | 익명 세션과 CSRF 토큰 발급 |
| `POST /auth/signup`, `/auth/verify`, `/auth/resend` | 가입, 6자리 코드 확인, 재전송 |
| `POST /auth/login`, `/auth/logout` | 로그인(세션 교체) / 로그아웃 |
| `POST /auth/password/forgot`, `/auth/password/reset` | 재설정 메일(계정 유무와 무관하게 202), 새 비밀번호 |
| `GET /me` | 현재 사용자 |
| `GET·POST /profile`, `GET·POST /settings/notifications` | 프로필, 알림 설정 |
| `POST /records/stretch`, `GET /records/stretch`, `GET /records/stretch/{id}` | 기록 저장·목록·상세 |
| `POST /records/stretch/delete-preview` → `POST /records/stretch/delete` | 기간 삭제(서명된 미리보기 10분 + 확인 문자열) |
| `GET /records/dashboard` | 기록 집계(서버 측) |
| `/summaries`, `/baselines` | 이전 설계(자세 모니터링)의 1분 요약·기준선 API. 현재 코칭 흐름(`/coach/:motion`)은 기준선을 브라우저 메모리에서만 쓰고 서버로 보내지 않는다(코칭 중 POST 0건, 성능평가서 5.3절) |
| `POST /me/delete/start`, `/me/delete/confirm` | 탈퇴 코드 메일, 확인 후 삭제 |

전체 명세는 `bodyguard/docs/api.md`, `bodyguard/docs/openapi.json`(별도 작성 중)을 따른다. 운영에서는 `/docs`, `/openapi.json`을 끈다.

보안 세부(쿠키 속성, 횟수 제한, 헤더, 의존성 검사)는 [라이선스·보안 체크리스트](license-security-checklist.md) 3절에 있다.

---

## 9. 배포·운영

| 항목 | 내용 | 근거 |
|---|---|---|
| 구조 | Vercel 프로젝트 하나에 frontend(Vite 정적)·backend(FastAPI `app.vercel:app`) 두 서비스. `/api/*`는 backend, 나머지는 frontend | 루트 `vercel.json` |
| 지역 | 함수 sin1(싱가포르), DB Neon 싱가포르. 서울 사용자의 요청은 icn1 엣지를 거쳐 sin1로 간다(`x-vercel-id: icn1::sin1::…`) | `docs/deploy-vercel.md`, `curl -sI` |
| 브랜치 | `main`이 운영 배포 | `docs/deploy-vercel.md` |
| DB 주소 | Neon 연동이 넣은 `DATABASE_URL`을 코드가 `BODYGUARD_DATABASE_URL`로 옮김(사람이 비밀번호 든 주소를 복사하지 않음). pooler 연결은 `NullPool`·prepared statement 끔 | `backend/app/platform_database.py`, `db_engine.py` |
| 마이그레이션 | 운영 빌드에서만, 직접 연결로 한 번. 실패하면 빌드 실패 → 이전 배포가 계속 서비스 | `backend/app/build_migrate.py` |
| 캐시 | `/assets/*` 1년 immutable, `/models`·`/mediapipe` 1일, API는 `no-store` | `vercel.json`, `main.py` |
| 점검 | 2026-11-29 04:35:24 KST `/health/ready` 503 → 04:35:51 새 배포(PR #216) 이후 200 `{"status":"ready"}` | `curl`, 성능평가서 3.3절 |
| 응답 시간 | API p50 136~219ms, 정적 HTML p50 55ms(서울 → sin1, 새 연결 포함, 각 20회) | 성능평가서 3.2절 |

운영상 확인할 점: 짧은 시간에 많은 요청을 보낸 스크립트 클라이언트가 Vercel 보안 체크포인트(403)에 걸렸다. 브라우저 사용자 영향은 확인하지 않았다(성능평가서 3.3절).

---

## 10. 테스트 전략과 결과

| 층 | 도구 | 무엇을 보나 | 결과 |
|---|---|---|---|
| 판정·상태 단위 | Vitest 5 + happy-dom | 측정·기준선·동작 판정·세트·진행 상태(합성 관절 좌표), 화면 컴포넌트 | **143개 파일, 2,308개 통과**(2026-11-29 04:51 KST, `npx vitest run`, 커밋 52d98ad7, 8.38초) |
| 타입·빌드 | tsc, Vite | 타입 오류, 운영 빌드 | 통과(2026-11-29 04:36 KST, 성능평가서 4.1절 빌드) · 빌드 고지 검사 exit 0 |
| 브라우저 E2E | Playwright + 설치된 Chrome + 가짜 카메라 | 실제 화면에서 로그인·코칭·저장·기록, 팔이 화면 밖이면 통과 안 함, 탭 이탈 시 종료 | `e2e/` 36개 파일. 코칭 핵심 4개(F01~F04) 통과 기록: `.superpowers/sdd/2026-11-29-form-coach-core/e2e-8.log`(git 미포함 작업 기록). 이번 보고서 작성 중 전체 E2E는 다시 돌리지 않았다 |
| 백엔드 | pytest 9 | 인증·세션·CSRF·횟수 제한 경쟁 조건·기록·탈퇴·준비 점검·pooled DB·빌드 마이그레이션 | **579개 모두 통과**(2026-11-29 `uv run pytest -q`, 체험판과 분리한 소유 소켓 PostgreSQL 18.6, 93초). ruff·mypy 통과 |
| 성능 | Playwright 계측 스크립트 | 렌더 FPS, 포즈 입력률, 추론 왕복, 시작 시간 | 성능평가서 5절 |
| 실제 사람 | — | 판정 일치율, 사용성 | **미실시**(사용자평가서) |

보충:
- 같은 날 첫 Vitest 실행(04:46 KST)에서는 1건이 실패했다(`MinuteSummaryPage.test.tsx`의 "자세 기록" 링크). 홈 메뉴에서 자세 기록을 빼는 작업이 작업 트리에서 진행 중이던 상태였고, 그 작업이 커밋 c3aab2bf로 들어간 뒤 다시 돌린 결과가 위의 전부 통과다.
- 저장소에는 CI가 없다. 검증은 로컬 실행과 Vercel 미리보기 배포로 한다(PR #216 본문 "저장소 CI 없음").
- 의존성 검사: 프런트 운영 의존성 취약점 0건, 백엔드 1건(joserfc), 개발 의존성 15건(체크리스트 3.3절).

---

## 11. 한계와 향후 과제

### 11.1 아직 검증하지 않은 것

1. **실제 사람 정확도.** 판정 임계값은 후보값이고, 지금까지의 시험 입력은 합성 관절 좌표와 렌더링된 마네킹 영상뿐이다. 옷, 체형, 조명, 가림, 카메라 각도에 따라 결과가 달라질 수 있다. 관찰자 일치율 80%(NFR-04)와 위험한 오통과 집계가 다음 할 일이다.
2. **사용자 평가.** 10명 이상, 만족도 4.0/5, Critical 0건(NFR-05) — 미실시. 절차는 [사용자평가서](user-evaluation.md)에 있다.
3. **일반 노트북 성능.** 성능 측정은 Apple M4 한 대, 개발 서버, 합성 입력이다. 30fps 입력·저부하에서 포즈 입력 15.00회/초로 NFR-01 경계값에 닿았지만, 고부하에서는 6.7~14.9회/초였다. 종단 피드백 지연(NFR-02)과 CPU·배터리(NFR-06)는 측정하지 않았다.
4. **2D 추정의 한계.** 앞뒤(깊이) 움직임은 부정확하다는 시제품 관찰이 있다(`docs/tasks.md` 347행). 그래서 동작은 정면에서 보이는 좌우·위아래 움직임 위주로 골랐다.

### 11.2 로컬 LLM 설명 (FR-21)

구현했다(2026-12-01). 평가는 [LLM 설명 평가서](llm-evaluation.md)에 있다. 원칙:
- LLM은 판정하지 않고 설명만 한다. 판정·기록은 규칙 엔진이 정한다.
- 입력은 검증된 요약 숫자뿐이다. 영상·좌표·이름·이메일·계정 ID를 넣지 않는다.
- FastAPI만 팀이 띄운 추론 서비스를 호출한다. 늦거나 실패하면 기본 문구로 대신하고 코칭·기록은 계속된다. 생성 문장은 저장하지 않는다.
- 모델은 Gemma 4 E4B-it QAT(Apache-2.0)를 팀 노트북 RTX 4060에서 Ollama로 돌린다. 다른 후보와의 비교는 하지 않았다.
- 시험 중 실제 거짓 설명 두 종류(기록 수를 "동작 가짓수"로, 날 수를 "횟수"로)를 발견했다. 한국어 이름표, 단위를 붙인 값, 숫자·단위 짝 검사, 한 번 다시 쓰기로 고쳤다. 최종 합성 40개에서 검사 통과 39개, 통과 문장의 숫자 오류 0개, 지연 p50 1.0초·p95 1.5초.
- 운영 사이트와 노트북을 잇는 HTTPS 통로는 아직 설정하지 않아 운영에서는 기본 요약이 나간다.

### 11.3 보완할 것 (체크리스트에서 나온 항목)

- 화면(HTML) 응답에 CSP·`frame-ancestors` 등 보안 헤더 추가.
- MediaPipe Apache-2.0 고지를 배포물에 넣고, 화면에서 오픈소스 고지로 가는 링크 추가.
- Vercel에서 IP 기반 횟수 제한이 실제 사용자 IP를 보는지 확인.
- joserfc 1.7.6, vite 8.3.3 이상으로 갱신. Google 로그인을 다시 쓰지 않으면 Authlib 의존성 제거.
- 배포물에서 쓰지 않는 모델·wasm(약 75MB) 제외, 716KB 청크 분할 검토.
- 저장소 CI(최소 Vitest·tsc·pytest) 추가.

---

## 12. AI 도구 활용 방식

이 프로젝트는 코드와 문서의 상당 부분을 AI 코딩 에이전트로 작성했다. 사용한 도구는 OpenAI Codex와 Anthropic Claude Code다.

- **작업 단위.** Story마다 `codex/*` 브랜치를 만들고 PR로 올렸다. 저장소 기록: 커밋 496개(2026-09-14 ~ 2026-11-29), 병합된 PR 194개(`git log --oneline | wc -l`, `gh pr list --state merged`).
- **규칙 문서.** 에이전트가 가장 먼저 읽는 `bodyguard/AGENTS.md`에 금지 사항(진단 문구, 영상·좌표 외부 전송, 지시받지 않은 기능, 시크릿 커밋), 판단 우선순위, 기술 스택, 시험 명령을 적었다. `docs/constitution.md`, `docs/operating-rules.md`가 판단 기준과 승인 경계를 정한다.
- **사람의 역할.** 범위·우선순위·비용·계정·배포·출시 결정은 팀(사람)이 했다(예: 2026-10-11 자세 알림·PDF·LLM·변화 탐지 이월, PR #216의 Google 로그인 제거). 에이전트의 PR은 필수 검증 통과, 미해결 P1/P2 없음, 최신 diff 확인을 조건으로 병합했다(`AGENTS.md` "커밋", "브랜치와 PR").
- **검증 방식.** 에이전트가 "통과했다"고 말한 것만으로 완료 처리하지 않고, 시험 출력·브라우저 확인·운영 응답 같은 실행 증거를 PR과 문서에 남기게 했다. "검증 대상은 채택이 아니다", "단위 시험 통과로 성능·사용성 목표 달성 처리하지 않는다"는 원칙을 문서에 고정했다.
- **이 최종 문서 4종**도 Claude Code가 작성했다. 문서의 측정(운영 응답 시간, 빌드 크기, 브라우저 성능, 의존성 검사, Vitest)은 작성 중 에이전트가 직접 실행한 명령의 결과이며, 실행하지 않은 측정은 "미측정"·"미실시"로 적었다.
- **한계.** 에이전트는 사람이 확인하지 않은 가정을 사실처럼 쓰는 경향이 있어, 수치·결과 문장에는 출처(명령·파일)를 붙이는 규칙을 두었다. 실제 사람 대상 검증은 에이전트가 대신할 수 없다.

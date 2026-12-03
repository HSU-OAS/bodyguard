# BODYGUARD 최종 기술보고서

- 과목: 한성대학교 오픈소스 AI·SW 융합 프로젝트 (2026-2)
- 팀: UHI — 허윤, 이성수
- 작성일: 2026-11-29 · 갱신: 2026-12-03 · 기준 코드: `main` 89ce6fa6 (PR #235 병합)
- 서비스 주소: https://bodyguard-black.vercel.app
- 함께 보는 문서: [성능평가서](performance-evaluation.md) · [사용자평가서](user-evaluation.md) · [LLM 설명 평가서](llm-evaluation.md) · [라이선스·보안 체크리스트](license-security-checklist.md)

이 보고서의 수치는 직접 실행한 명령 결과, 운영 사이트 실측 기록, 저장소 파일·PR 기록에서 가져왔다. 출처를 함께 적었다. 경로는 따로 적지 않으면 `bodyguard/` 기준이다. ADR-00NN은 `docs/adr/`의 결정 기록이다.

---

## 1. 개요

BODYGUARD는 노트북 웹캠 하나로 스트레칭 동작을 코칭하는 웹 서비스다. 사용자가 동작과 세트 수를 고르면, 화면에 목각 인형 두 개가 나온다. 하나는 카메라로 읽은 사용자 자세를 따라 움직이는 "나", 다른 하나는 목표 동작을 보여 주는 "시범"이다. 자세가 목표 구간에 들어가 5초 동안 유지되면 다음 단계로 넘어가고, 끝나면 수행 요약과 자세 요약을 계정에 저장해 기록, 최근 14일 변화, AI 코치 설명으로 다시 볼 수 있다.

### 1.1 문제

- 혼자 스트레칭할 때 자세가 맞는지 알기 어렵다. 영상 강의는 내 자세를 봐 주지 않는다.
- 카메라로 자세를 보는 서비스는 영상이 어디로 가는지가 부담이다.
- 웹캠 한 대의 2D 추정은 깊이·가림에 약하다. 애매한 자세를 "잘했다"고 하면 잘못된 동작을 굳힌다.

### 1.2 목표와 결과

| 목표 | 구체적 기준 | 출처 | 결과 |
|---|---|---|---|
| 설치 없이 노트북 브라우저에서 동작 | 데스크톱 Chrome, HTTPS | `docs/prd.md` NFR-09 | 운영 공개(Vercel) |
| 영상·관절 좌표를 브라우저 밖으로 보내지 않음 | 서버에는 요약만 | ADR-0003, `docs/prd.md` NFR-07 | 지킴(5절) |
| 애매하면 통과시키지 않음 | 가시성이 낮은 관절로 값을 만들지 않음 | `docs/constitution.md` P3 | 지킴(6절). 실측에서 나온 어깨 으쓱하기 오통과 1건은 균형 검사 추가로 조치(6.2절, PR #239) |
| 실시간 반응 | 추론 15fps 이상, 피드백 1초 이내 | 차터, `docs/prd.md` NFR-01/02 | **달성** 25.0fps, 촬영→결과 중앙값 27.7ms([성능평가서](performance-evaluation.md)) |
| 판정 신뢰 | 육안 판정 일치율 80% 이상 | 차터, NFR-04 | **달성** 87.5%(35/40)([사용자평가서](user-evaluation.md) 4절) |
| 사용성 | 10명 이상, 만족도 4.0/5, Critical 오류 0 | 차터, NFR-05 | **달성** 10명, 4.13/5, Critical 0건 |
| 진단하지 않음 | 질환명·진단 문구 없음, 측정값으로만 말함 | ADR-0008, `AGENTS.md` | 지킴. LLM 문장도 금지어 검사 |

판단이 부딪힐 때의 우선순위는 개인정보 → 오판정 방지 → 실시간성 → 기능이다(`AGENTS.md`, `docs/constitution.md`).

---

## 2. 범위

### 2.1 구현한 것 (운영 주소에서 동작)

| 영역 | 기능 | 주요 코드 |
|---|---|---|
| 계정 | 이메일 가입(6자리 코드 메일 인증, 팀 Gmail SMTP), 로그인·로그아웃, 비밀번호 재설정, 프로필, 회원 탈퇴(메일 확인 후 계정·기록 삭제) | `backend/app/main.py`, `profiles.py`, `withdrawal.py` |
| 홈 `/start` | 목각 인형 무대에서 동작 5개 미리보기, 세트 수 1~5 선택, 이어서 하기, 인형 모양 선택(기본형·여성형), AI 코치·기록·변화 보기 메뉴, 오픈소스 안내 링크 | `frontend/src/pages/StageHomePage.tsx`, `stretch/form/sets.ts`, `avatar/figurePreference.ts` |
| 코칭 `/coach/:motion` | 카메라 → Web Worker 안의 MediaPipe 자세 추정 → 규칙 기반 판정 → 두 목각 인형·카메라 창·안내 문구. 중립 자세 기준 맞추기, 단계별 5초 유지, 복귀, 세트 반복, 일시정지·끝내기 | `pages/FormCoachPage.tsx`, `coach/formPlayback.ts`, `pose/videoPoseSource.ts`, `avatar/ownedPosePlayback.ts`, `stretch/form/*` |
| 결과 카드 | 수행 요약, 자세 요약(단계별 최대 도달·흔들림·교정 안내 시간), "이렇게 해 보세요" 조언, AI 요약, 기록 저장. 카드 안 스크롤·닫기·다시 보기 | `pages/FormCoachPage.tsx`, `components/FormInsightList.tsx`, `AdviceList.tsx`, `AiSummary.tsx` |
| 스트레칭 기록 `/records` | 날짜별 목록·상세, 이전 주·다음 주·오늘 이동, 기간 삭제 | `backend/app/records.py`, `frontend/src/pages/RecordsPage.tsx` |
| 변화 보기 `/changes` | 최근 14일 날짜별 스트레칭 시간, 이번 주·지난 주 비교, 자세 변화(동작·방향별 평균 최대, 목표 도달 비율, 좌우 차이, 자주 나온 안내 3개), 조언 | `pages/ChangesPage.tsx`, `stretch/form/trends.ts`, `tips.ts` |
| AI 코치 `/coach-notes` | 최근 14일 기록·자세 요약을 로컬 LLM이 쉬운 말로 정리 + 정해 둔 조언. LLM이 없거나 늦으면 기본 요약 | `pages/CoachNotesPage.tsx`, `backend/app/explain.py` |
| 도움말 | 도움말, 카메라와 데이터 안내 | `pages/DataHelpPage.tsx` |
| 운영 | Vercel 배포, Neon PostgreSQL, 빌드 시 마이그레이션, 생존·준비 점검, 팀 노트북 LLM 연결(Tailscale Funnel + 토큰 게이트) | 루트 `vercel.json`, `backend/app/build_migrate.py`, `readiness.py`, `config.py` |

동작 5개: 목 옆으로 기울이기, 어깨 으쓱하기, 팔 위로 뻗기, 옆구리 늘이기, 양손 깍지 끼고 위로 뻗기(`frontend/src/stretch/form/motions.ts`). 팔 교차 어깨 늘이기는 2026-12-02 팀 결정으로 서비스에서 뺐다(PR #231). 판정 코드와 기록 ID는 예전 기록 표시용으로 남겼다.

### 2.2 범위 변경과 화면에서 뺀 것

| 날짜 | 변경 | 이유·근거 |
|---|---|---|
| 2026-09-29 | 서비스 중심을 '앉은 자세 실시간 모니터링'에서 '스트레칭 코칭(직접 선택·두 3D 아바타 코칭·기록)'으로 전환 | 팀 결정(`docs/release-plan.md`, `docs/prd.md` 머리말) |
| 2026-10-11 | 자세 알림, PDF 측정 리포트, LLM 요약, 변화 탐지(PyOD)를 첫 출시 이후로 이월 | 출시 범위 조정(`docs/release-plan.md`, ADR-0019). PyOD는 사용자 한 명의 기록이 적어 이상 탐지 검증 근거를 만들 수 없음. 이후 LLM 요약은 12-01 구현, 리포트·변화 탐지는 LLM 코칭 설명·자세 변화 보기로 대신함 |
| 2026-11-29 | Blender 남녀 GLB 아바타 → mannequin.js 목각 인형 | 코드로 관절을 바로 돌릴 수 있고 에셋 부담이 없음(PR #214) |
| 2026-11-29 | Google 로그인을 화면에서 제거. 서버 경로는 Google 설정이 없으면 꺼진 상태로 남음 | PR #216, `backend/app/config.py` `google_configured` |
| 2026-11-29~12-01 | 자세 기록(1분 요약)·알림 설정 메뉴 제거. 경로(`/posture-records`, `/account/notifications`)와 API는 남음 | 운영 화면에서 이 데이터를 만드는 기능이 없음(커밋 c3aab2bf, PR #223·#224) |
| 2026-12-01 | 로컬 LLM 코칭 설명(AI 요약·AI 코치) 구현 | PR #225 |
| 2026-12-02 | 자세 요약·자세 변화 구현, "이렇게 해 보세요" 조언 추가 | 팀 결정(자세 문제를 기록 평균으로 보여 주기), PR #228·#230 |
| 2026-12-02 | 팔 교차 어깨 늘이기 제외(6 → 5개) | 팀 결정, PR #231 |
| 2026-12-02 | 사용자 테스트 의견 반영: 안내 문구 확대, 코칭 파일 미리 받기, 인형 모양 선택. 동작 추가 요청은 제외 | PR #232 |

모바일 브라우저·앱, 다국어는 범위 밖이다(`docs/prd.md` NFR-09/10).

---

## 3. 아키텍처

```
┌──────────────────────── 사용자 노트북 (Chrome) ────────────────────────┐
│                                                                          │
│  웹캠 ─▶ <video> ─▶ requestVideoFrameCallback(다음 프레임 미리 예약)      │
│                       ─▶ VideoFrame 전달(transfer)                        │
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
│  mannequin.js + Three.js 무대        단계·유지 시간·안내 문구·자세 요약   │
│  ("나" / "시범" 목각 인형)                  │                             │
│                                             ▼ 끝난 뒤 사용자가 저장       │
│                     기록 8개 필드 + 자세 요약(좌표 없음), 영상·좌표 없음  │
└─────────────────────────────────────────────┬────────────────────────────┘
                                              │ HTTPS, 같은 출처, 세션 쿠키 + CSRF
┌─────────────────────────────────────────────▼────────────────────────────┐
│ Vercel (Services, 한 프로젝트)                                            │
│   /*      → frontend: Vite 정적 빌드 (엣지 캐시)                          │
│   /api/*  → backend: FastAPI 서버리스 함수 (sin1 싱가포르)                 │
└───────────────┬──────────────────────────────────────────┬───────────────┘
                │ pooler 연결 (psycopg 3)                  │ HTTPS(Tailscale Funnel), Bearer 토큰
  ┌─────────────▼─────────────┐   ┌───────────┐   ┌───────▼──────────────────┐
  │ Neon PostgreSQL (싱가포르) │   │ Gmail SMTP│   │ 팀 노트북(RTX 4060)       │
  │ 계정·세션·기록·자세 요약   │   │ 인증 메일  │   │ 토큰 게이트 → Ollama      │
  └────────────────────────────┘   └───────────┘   │ Gemma 4 E4B-it QAT        │
                                                   └──────────────────────────┘
```

- 화면과 API가 같은 주소(same origin)라서 CORS가 필요 없고, 세션 쿠키를 `__Host-` 접두사와 `SameSite=Lax`로 묶을 수 있다.
- `frontend/src/posture/`와 `stretch/`는 DOM·MediaPipe·Three.js를 import하지 않는다(ADR-0012). 그래서 판정을 카메라 없이 관절 좌표만으로 시험할 수 있다.
- LLM에는 FastAPI만 접근한다. 브라우저는 LLM 주소를 모른다.

---

## 4. 기술 선택과 대안

| 영역 | 선택 | 검토한 대안 | 선택 이유 |
|---|---|---|---|
| 자세 추정 위치 | 브라우저(MediaPipe Tasks Vision 1.0.1) | 서버에서 영상 추론 | 영상 업로드가 없다. 대신 사용자 기기 성능에 기대야 해서 실측으로 확인했다(성능평가서 3절) |
| 추론 스레드 | Web Worker + `VideoFrame` 전달, 결과가 오면 바로 다음 프레임 읽기 + 다음 프레임 미리 받기 | 메인 스레드 추론, 화면 갱신마다 한 번 읽기 | 추론이 메인 스레드를 쓰면 화면이 버벅일 수 있다는 시제품 기록(`docs/tasks.md`)에 따라 워커로 옮겼다. 화면 갱신마다 한 번 읽던 구조는 14.8fps에 그쳐 PR #233·#234로 바꿨다(25.0fps) |
| 추정 모델 | `pose_landmarker_lite` | full(9.4MB), heavy(30.7MB) | 느린 노트북에서도 응답 제한 안에 들게 가벼운 모델. 얼굴·손 추정은 코칭에 쓰지 않는다 |
| 판정 방식 | 규칙 기반(각도·비율 임계값, 사용자 기준선 대비) | 학습형 분류기 | 재현 가능하게 시험할 수 있고, 왜 통과·불통과인지 문구로 설명할 수 있다. 임계값은 후보값(`form-candidate-v3`) |
| 아바타 | mannequin.js 5.2.3 (GPL-3.0) + Three.js 0.186 | Blender로 만든 남녀 GLB 아바타(시제품), 2D 스켈레톤 | 코드로 만들어 불러올 에셋이 없고 관절을 바로 돌릴 수 있다. GPL-3.0이라 앱 전체를 GPL-3.0 조건으로 배포한다(체크리스트 2.1절) |
| 코칭 설명 AI | Ollama 0.40.19 + Gemma 4 E4B-it QAT(Apache-2.0), 팀 노트북 RTX 4060(Vulkan) | 외부 모델 API | 외부 모델 API를 쓰지 않아 사용자 기록이 제3자 모델로 가지 않는다. 모델 선택 근거는 [LLM 설명 평가서](llm-evaluation.md) 1.1절 |
| 프런트엔드 | React 19.3, React Router 8.4, Vite 8.3, TypeScript 6.0, Tailwind 4.3 | — | ADR-0015 기술 스택 결정. TS 7은 API 타입 생성 도구가 깨져 올리지 않음(`AGENTS.md`) |
| 백엔드 | FastAPI 0.141 + Pydantic 2 + SQLAlchemy 2.1 + Alembic, Python 3.14 | — | 입력 검증을 모델로 선언하고 OpenAPI로 프런트 타입을 생성(`pnpm gen:api`) |
| 인증 | 서버 저장 세션 + HttpOnly 쿠키 + CSRF 토큰 | JWT를 브라우저 저장소에 보관 | 즉시 폐기·만료·비밀번호 변경 시 무효화가 쉽고, 스크립트가 토큰을 읽을 수 없다 |
| 비밀번호 | argon2 (pwdlib) | bcrypt | 현재 권장 해시 |
| 배포 | Vercel Services(화면+API 한 프로젝트, 팀 Pro) + Neon 무료 | Docker Compose 자체 서버 | 추가 비용 없이 HTTPS·같은 출처 배포. Docker 경로는 로컬 개발 DB용(`compose.yaml`) |
| 횟수 제한 | PostgreSQL 행 잠금으로 직접 구현 | slowapi(초기 스택 표) | 서버리스 인스턴스가 여러 개여도 DB 하나로 원자적으로 센다(`backend/app/security.py` `quota`) |

초기 스택 표(`AGENTS.md`)에 있던 TanStack Query, Zod, Recharts, idb, WeasyPrint, PyOD, slowapi는 현재 `package.json`·`pyproject.toml`에 없다. 출시 범위가 바뀌면서 쓰지 않게 된 것이다.

---

## 5. 데이터 흐름과 개인정보 경계

| 데이터 | 어디서 생기나 | 어디까지 가나 | 저장 |
|---|---|---|---|
| 카메라 영상 | 브라우저 `<video>` | 같은 탭의 Web Worker(전달 후 즉시 닫음) | 없음 |
| 관절 좌표(33점) | 워커의 MediaPipe | 메인 스레드 판정 엔진·인형 | 없음(메모리) |
| 판정 결과·안내 | 판정 엔진 | 화면 | 없음 |
| 수행 요약 | 코칭이 끝난 뒤 | 사용자가 저장을 누르면 API | Neon `stretch_records` |
| 자세 요약 | 코칭 중 브라우저가 계산(단계별 최대 도달 각도·비율, 유지 중 평균·흔들림, 교정 안내별 시간, 인식 끊김 비율) | 기록 저장 뒤 API | Neon `stretch_form_summaries`(8KB 이하 JSON, 좌표 없음, 기록 삭제·탈퇴 때 함께 삭제) |
| LLM 입력 | 서버가 DB 기록으로 만든 집계 사실(한국어 이름표, 단위가 붙은 값) | 팀 노트북 LLM | 없음(생성 문장도 저장하지 않음) |
| 계정 | 가입 | API | 이메일, argon2 해시 |

서버가 받는 기록은 다음 8개 필드뿐이며, 그 외 필드가 있으면 요청을 거부한다(`extra="forbid"`, `backend/app/records.py` `StretchInput`). 자세 요약도 좌표·모르는 필드가 있으면 422로 거부한다(`backend/app/form_summaries.py`).

| 필드 | 뜻 | 검증 |
|---|---|---|
| `id` | 기록 UUID(브라우저가 만듦, 중복 저장 방지) | UUID 형식 |
| `motion_id` | 동작 ID(예: `arm-overhead`) | 소문자·숫자·하이픈 64자 |
| `protocol_version` | 판정 기준 버전 | 형식 |
| `started_at`, `ended_at` | 시작·끝 시각 | 시간대 포함, 끝 ≥ 시작, 24시간 이내 |
| `outcome` | `completed` / `interrupted` / `skipped` | 열거값 |
| `observed_ms` | 유효 관찰 시간 | 0~86,400,000, 경과 시간 이하 |
| `repetitions` | 반복 수 | 0~10,000. `skipped`이면 0 |

`user_id`는 서버가 세션에서 정한다. 응답에는 `provenance: "client-reported"`를 붙여 "브라우저가 보고한 요약이지 서버가 검증한 정답이 아니다"를 표시한다.

확인:
- 로컬 개발판에서 코칭 20초 동안 네트워크 요청 10건이 모두 같은 출처 GET이었고 요청 본문은 0B였다(성능평가서 6절).
- 운영 화면의 CSP(`connect-src 'self'`)가 MediaPipe의 구글 로그 전송(`odml.pa.googleapis.com`)을 막는 것을 콘솔 기록으로 확인했다.
- 프런트 운영 코드에는 `console.log/info/debug`, `MediaRecorder`, `toDataURL`, `toBlob`이 없다(`grep`).

---

## 6. 판정 엔진

모두 `frontend/src/stretch/form/`과 `frontend/src/posture/thresholds.ts`에 있는 순수 TypeScript다.

### 6.1 처리 순서

1. **측정(`measure.ts`)** — 코(0)·양 귀(7, 8)·양 어깨(11, 12) 중 하나라도 가시성이 0.5 미만이면 **측정하지 않는다**(null). 팔(팔꿈치·손목)은 가시성 0.45 미만이면 그 팔을 없는 것으로 다룬다. MediaPipe가 좌우를 통째로 뒤집어 읽으면(사용자 왼쪽 어깨가 화면 오른쪽) 라벨을 되돌린다. 계산값: 어깨 폭, 어깨선 기울기, 어깨선 대비 머리 기울기, 머리–어깨 거리/어깨 폭(으쓱 정도), 팔별 위팔–몸 위쪽 각도와 팔꿈치 각도.
2. **평활(`createSmoother`)** — 관절 점에 지수 이동 평균. 흐른 시간 기준으로 계산해, 추론 fps가 달라도 15fps에서 k = 0.45로 따라가던 것과 같은 속도로 따라간다(PR #233). 측정이 끊기면 처음부터 다시 시작한다.
3. **기준선(`baseline.ts`)** — 정면을 보고 팔을 내린 채(머리 기울기 < 10°, 팔 각도 ≥ 115°) 30프레임을 연속으로 모아 사용자 기준을 만든다. 흔들리면 다시 센다. 이후 판정은 절대값이 아니라 **이 사람의 중립 자세 대비** 변화로 한다.
4. **동작 판정(`motions.ts`)** — 동작마다 세 가지 확인 항목을 `ok / warn / bad`로 내고, 가장 먼저 고칠 점 하나를 안내 문구로 고른다.
5. **진행(`stretch/progression.ts`)** — 시작 자세 확인 → 목표 찾기 → 유지(목표 자세인 시간만 누적, 5,000ms) → 시작 자세로 복귀 → 다음 단계. 900ms보다 오래된 프레임이나 900ms보다 긴 공백은 유지 시간에 넣지 않는다(`maxFrameAgeMs`, `maxFrameGapMs`). 이미 시작한 단계에서 사람을 잠깐 놓쳤다가 맞는 자세로 돌아오면 다시 센다(PR #227). 끝나는 이유(사용자 종료, 통증, 탭 이탈, 카메라·추론 오류 등)를 구분해 남긴다.
6. **자세 요약(`insights.ts`)** — 몸으로 불가능한 값(목·옆구리 70°, 팔 200°, 비율 400% 초과)은 버리고, 3프레임 이상 이어진 값만 최대 도달로 인정한다(PR #229).

### 6.2 동작별 기준 (후보값, `FORM_THRESHOLDS`, 버전 `form-candidate-v3`)

| 동작 | 확인 항목 | 기준 |
|---|---|---|
| 목 옆으로 기울이기 | 기울이는 방향, 기울기 정도, 어깨는 내려놓기 | 어깨선 대비 머리 기울기 15~50°(시범 30°), 기준 대비 어깨선 변화 ≤ 10° |
| 어깨 으쓱하기 | 양쪽 어깨 올리기, 양쪽 높이 맞추기, 머리는 그대로 | 기준 대비 어깨 폭의 6% 이상 올림, 좌우 차 ≤ 4.5%이고 낮은 쪽이 높은 쪽의 70% 이상(v3, 2026-12-03), 머리 기울기 ≤ 12° |
| 팔 위로 뻗기 | 팔을 위로, 팔꿈치 펴기, 반대 팔·몸통 그대로 | 위팔이 몸 위쪽 방향과 38° 이내, 팔꿈치 ≥ 140°, 몸통 기울기 ≤ 13°, 반대 팔 ≥ 100°(내림) |
| 옆구리 늘이기 | 팔 위로 뻗기, 옆으로 기울이기, 반대 팔 편하게 | 든 팔 ≤ 55°, 기준 대비 어깨선 기울기 10~40°(시범 22°), 반대 팔 ≥ 95° |
| 양손 깍지 끼고 위로 뻗기 | 양팔 위로, 손 모으기, 몸 곧게 | 양팔 ≤ 38°, 두 손목 간격 ≤ 어깨 폭 90%, 손이 머리보다 어깨 폭 10% 위, 팔꿈치 ≥ 135°, 몸통 기울기 ≤ 11° |

v2는 2026-12-02 팀 내부 실제 웹캠 사용에서 "판정이 너무 빡빡하다"(목 동작 중 '어깨가 따라 올라갔어요'가 112초)는 의견이 나와 v1을 넓힌 값이다(PR #229). 같은 날 실제 웹캠 40회 판정 실측에서 사람 판단과의 일치율은 87.5%였다. 다만 어깨 으쓱하기는 좌우 차 허용(6%)이 목표(6%)와 같아져, 한쪽 어깨만 크게 올린 자세가 1건 통과했다([사용자평가서](user-evaluation.md) 4.4절). 홈 화면에는 "아바타와 판정 기준은 검증 중인 후보입니다"라고 표시한다. 보이지 않는 팔은 통과시키지 않는다(`motions.ts` 머리 주석, e2e F02).

---

## 7. 아바타

- `frontend/src/avatar/mannequinStage.ts`가 mannequin.js 인형 두 개(`pair`) 또는 하나(`single`, 홈 미리보기)를 Three.js 장면에 올린다. 남색 그라데이션 배경, 받침대, 그리드를 그리고, 카메라 창이 무대 왼쪽을 가리면 그만큼 비켜 맞춘다. 카메라가 끊기지 않게 무대 픽셀 배율을 1.25로 낮췄다(PR #229).
- "시범"은 동작 정의의 `demo(f, step)`(0 = 쉼, 1 = 목표 자세)를 시간에 따라 반복 재생한다. "나"는 측정값을 기준선 대비 관절 각도로 바꿔(`toCameraView`) 움직이고, 판정 결과에 따라 머리·어깨·팔을 초록(좋음)·주황(주의)·빨강(이탈)으로 강조한다. 확인할 수 없는 부위에는 별도 색을 칠하지 않는다(ADR-0018).
- 홈에서 인형 모양(기본형·여성형)을 고르면 홈과 코칭 인형에 같이 적용된다. 판정에는 영향이 없다(`avatar/figurePreference.ts`, PR #232).
- mannequin.js는 원본 5.2.3을 `frontend/src/vendor/mannequin-js/`에 가져와 4곳을 고쳤다(전체 화면 캔버스·렌더 루프 생성, 파비콘·viewport 삽입 제거 등). 수정 내역은 `MODIFICATIONS.md`에 있다.

---

## 8. API

모든 경로는 `/api/v1` 아래다. 상태를 바꾸는 요청은 모두 POST이고, POST마다 `Origin` 일치와 `X-CSRF-Token`을 검사한다.

| 경로 | 용도 |
|---|---|
| `GET /health/live`, `GET /health/ready` | 생존 / DB 준비 점검(스키마 버전·권한, 읽기 전용·1초 제한) |
| `GET /auth/csrf` | 익명 세션과 CSRF 토큰 발급 |
| `POST /auth/signup`, `/auth/verify`, `/auth/resend` | 가입, 6자리 코드 확인, 재전송 |
| `POST /auth/login`, `/auth/logout` | 로그인(세션 교체) / 로그아웃 |
| `POST /auth/password/forgot`, `/auth/password/reset` | 재설정 메일(계정 유무와 무관하게 202), 새 비밀번호 |
| `GET /me`, `GET·POST /profile` | 현재 사용자, 프로필 |
| `POST /records/stretch`, `GET /records/stretch`, `GET /records/stretch/{id}` | 기록 저장·목록·상세 |
| `POST /records/stretch/delete-preview` → `POST /records/stretch/delete` | 기간 삭제(서명된 미리보기 10분 + 확인 문자열) |
| `POST·GET /records/stretch/{id}/form` | 자세 요약 저장(본인 기록에만, 8KB 이하, 좌표 없음)·조회 |
| `GET /records/form` | 기간별 자세 요약 목록(변화 보기·AI 코치) |
| `POST /explain/record/{id}` | 기록 하나의 AI 요약 `{text, source: ai\|basic}` |
| `POST /explain/recent` | 최근 14일 AI 코치 요약 `{text, source}` |
| `POST /me/delete/start`, `/me/delete/confirm` | 탈퇴 코드 메일, 확인 후 삭제 |
| `/settings/notifications`, `/summaries`, `/baselines`, `/records/dashboard` | 이전 설계에서 남은 API. 현재 화면 메뉴에서는 쓰지 않는다. 코칭 흐름은 기준선을 브라우저 메모리에서만 쓰고 서버로 보내지 않는다 |

전체 명세는 `bodyguard/docs/api.md`, `bodyguard/docs/openapi.json`에 있다. 운영에서는 `/docs`, `/openapi.json`을 끈다. 보안 세부(쿠키 속성, 횟수 제한, 헤더, 의존성 검사)는 [라이선스·보안 체크리스트](license-security-checklist.md) 3절에 있다.

---

## 9. 배포·운영

| 항목 | 내용 | 근거 |
|---|---|---|
| 구조 | Vercel 프로젝트 하나에 frontend(Vite 정적)·backend(FastAPI `app.vercel:app`) 두 서비스. `/api/*`는 backend, 나머지는 frontend | 루트 `vercel.json` |
| 지역 | 함수 sin1(싱가포르), DB Neon 싱가포르. 서울 사용자의 요청은 icn1 엣지를 거쳐 sin1로 간다 | `docs/deploy-vercel.md`, `curl -sI` |
| 브랜치 | `main`이 운영 배포, 다른 브랜치는 미리보기 배포 | `docs/deploy-vercel.md` |
| DB 주소 | Neon 연동이 넣은 `DATABASE_URL`을 코드가 `BODYGUARD_DATABASE_URL`로 옮김. pooler 연결은 `NullPool`·prepared statement 끔 | `backend/app/platform_database.py`, `db_engine.py` |
| 마이그레이션 | 운영 빌드에서만, 직접 연결로 한 번. 실패하면 빌드 실패 → 이전 배포가 계속 서비스. 현재 0001~0010(0010 = `stretch_form_summaries`) | `backend/app/build_migrate.py`, `backend/migrations/versions/` |
| 캐시 | `/assets/*` 1년 immutable, `/models`·`/mediapipe` 1일, API는 `no-store` | `vercel.json`, `main.py` |
| 로컬 LLM | 팀 노트북(Windows, RTX 4060)에서 Ollama(Vulkan)와 토큰 게이트를 실행하고 Tailscale Funnel로 HTTPS 주소를 연다. 운영 FastAPI는 `BODYGUARD_LLM_URL`·`BODYGUARD_LLM_TOKEN`·`BODYGUARD_LLM_MODEL`(Vercel 환경 변수)로 호출한다. 노트북이 꺼지면 기본 요약이 나간다 | `backend/app/config.py`, `docs/deploy-vercel.md`, [LLM 설명 평가서](llm-evaluation.md) |
| 응답 시간 | API p50 136~219ms, 정적 HTML p50 55ms(2026-11-29, 서울 → sin1, 새 연결 포함, 각 20회) | 성능평가서 4.2절 |

운영상 확인할 점: 짧은 시간에 많은 요청을 보낸 스크립트 클라이언트가 Vercel 보안 체크포인트(403)에 걸렸다. 브라우저 사용자 영향은 확인하지 않았다(성능평가서 4.3절).

---

## 10. 테스트 전략과 결과

| 층 | 도구 | 무엇을 보나 | 결과 |
|---|---|---|---|
| 판정·상태 단위 | Vitest 5 + happy-dom | 측정·기준선·동작 판정·세트·진행 상태·자세 요약(합성 관절 좌표), 화면 컴포넌트 | **2,356개 통과**(2026-12-03, PR #239·#240 기준) |
| 백엔드 | pytest 9 | 인증·세션·CSRF·횟수 제한 경쟁 조건·기록·자세 요약·설명 검사·탈퇴·준비 점검 | **621개 통과**(2026-12-03, PR #235 기준). ruff·mypy 통과 |
| 브라우저 E2E | Playwright + 설치된 Chrome + 가짜 카메라 | 실제 화면에서 기준 맞추기→양쪽 코칭→저장·기록(F01), 팔이 화면 밖이면 통과 안 함(F02), 탭 이탈 시 종료(F03), 홈 선택·시작(F04) | `e2e/` 35개 파일. 코칭 핵심 4개(F01~F04) 2026-12-02 통과(PR #232·#233·#234 본문) |
| LLM 설명 | 평가 스크립트 + 실제 Gemma | 사실 검사 통과율, 숫자 오류, 지연, 조언 지어내기 | 합성 40개 중 39개 통과·숫자 오류 0, 조언 확인 20번 모두 첫 답 통과([LLM 설명 평가서](llm-evaluation.md)) |
| 성능 | 운영 사이트 + 실제 웹캠 + 콘솔 계측 | 추론 fps, 촬영→결과 지연 | 3회 평균 25.0fps, 중앙값 27.7ms([성능평가서](performance-evaluation.md) 3절) |
| 판정 정확도 | 운영 사이트 + 실제 웹캠, 사람 판단과 비교 | 일치율, 위험한 오통과 | 40회 중 35회 일치(87.5%), 오통과 1 → 12-03 판정 규칙 보강으로 조치(PR #239, [사용자평가서](user-evaluation.md) 4절) |
| 접근성 | axe-core(WCAG 2.1 A·AA 자동 규칙), 공개 화면 6개·회원 화면 7개, 키보드 Tab 이동 | 규칙 위반, 초점 이름·표시 | 위반 0건, 초점 문제 0건(2026-12-03, `e2e/a11y.spec.ts`, PR #240) |
| 백업·복구 | Neon 시점 복구 브랜치(같은 날 16:00 KST)와 운영 `main` 비교 | 테이블·행 수 | 테이블 14개·테이블별 행 수 일치, 시험 브랜치 삭제(2026-12-03, [체크리스트](license-security-checklist.md)) |
| 사용성 | 사용자 10명 + 구글 폼 | 만족도, 개선 의견, Critical 오류 | 평균 4.13/5, Critical 0건, 의견 3건 반영([사용자평가서](user-evaluation.md) 3절) |

- 저장소에 자동 시험 CI는 없다. 시험은 개발자가 로컬에서 돌리고, Vercel 미리보기 배포를 확인한 뒤 병합했다(각 PR 본문 "CI 없음").
- 결함은 19건을 관리했고 19건 모두 조치했다. 마지막 1건인 어깨 으쓱하기 오통과(D-18)는 2026-12-03 판정 규칙 보강으로 조치했다(PR #239).

### 10.1 주요 문제 해결 사례

| 문제 | 원인 | 해결 | PR |
|---|---|---|---|
| 2세트 이상에서 유지 시간이 줄지 않음 | 세션 계획과 판정부의 단계 ID가 달랐음 | 판정부가 세트를 적용한 동작 정의를 받음 | #221 |
| 맞는 자세로 돌아와도 5초 카운트가 멈춤 | 한 프레임이라도 사람을 놓치면 단계가 처음으로 돌아감 | 이미 시작한 단계는 맞는 자세로 돌아오면 다시 셈 | #227 |
| 카메라 렉, 목 기울기 170°가 저장됨, 판정이 너무 빡빡함 | 카메라를 3D와 같은 루프에서 다시 그림, 튄 관절 값, 좁은 후보 기준 | `<video>` 직접 재생·무대 배율 1.25, 불가능한 값 버리기·3프레임 유지 값만 인정, 기준 v2 | #229 |
| 어깨 으쓱하기에서 한쪽만 크게 올려도 통과(실측 오통과 1건) | 기준 완화로 좌우 차 허용(6%)이 목표(6%)와 같아짐 | 좌우 차 허용 4.5%, 낮은 쪽이 높은 쪽의 70% 이상(균형 검사), 기준 v3. 실측 자세 재현 시험이 수정 전 실패 → 수정 후 통과 | #239 |
| 추론 14.8fps(목표 15fps 미달) | 결과 뒤 다음 카메라 프레임까지 31ms 대기 | 연속 읽기, 다음 프레임 미리 받기 → 대기 6.7ms, 25.0fps | #233, #234 |
| LLM이 기록 수를 "동작 가짓수"로, 날 수를 "횟수"로 씀 | 영어 키 이름, 단위 없는 숫자 | 한국어 이름표, 단위 붙인 값, 숫자·단위 짝 검사, 한 번 다시 쓰기 | #225 |
| 주의할 점이 없는데 AI 코치가 조언을 지어냄 | 조언 규칙을 주의할 점 없는 기록에도 보냄(실제 Gemma 5/5 재현) | 규칙은 주의할 점이 있을 때만, 검사에서 권유 표현 거부 → 20/20 첫 답 통과 | #235 |
| AI 코치 주소를 바로 열면 404 | 배포 재작성 목록에 `coach-notes`가 빠짐 | 목록 추가 + 모든 화면 주소를 확인하는 시험 | #226 |
| 노트북에서 Ollama CUDA 실행 실패("device kernel image is invalid") | 드라이버 546.32와 CUDA 빌드 조합 | Vulkan으로 실행 | 장비 설정 |

---

## 11. 한계와 향후 과제

### 11.1 한계

1. **판정 정확도.** 판정 일치율 87.5%(35/40)는 목표 80%를 넘어, 일치율을 더 높이기 위한 추가 기준 조정과 재실측은 하지 않았다. 웹캠 한 대로 2D 관절을 추정하는 방식이라 깊이와 몸에 가린 관절을 정확히 알 수 없어, 규칙 조정만으로 더 높이는 데에는 구조적 한계가 있다. 실측에서 나온 위험한 오통과 1건(D-18)은 원인을 찾아 판정 규칙을 보강했다(10.1절, PR #239).
2. **표본 확대.** 판정 실측 40회, 사용자 10명(22~26세)을 바탕으로, 향후 나이·체형·조명·카메라 환경을 넓혀 확인한다.
3. **기기 범위.** 성능은 MacBook M4와 다른 노트북 1대에서 쟀다(3회 평균 25.0fps). 향후 저사양 노트북으로 넓혀 확인한다.
4. **카메라 화면.** 앞뒤(깊이) 움직임은 정밀하게 보기 어렵다. 팔을 머리 위로 뻗는 동작은 카메라와 가까우면 손이 화면 밖으로 나가 판정을 멈춘다(판정 실측의 놓침·인식 못함 4건 중 3건 이상).
5. **LLM.** 팀 노트북 한 대에서 돈다. 노트북이 꺼지면 기본 요약으로 바뀌어 화면은 멈추지 않는다. 모델 선택 근거는 [LLM 설명 평가서](llm-evaluation.md) 1.1절에 있다.
6. **동작 수.** 사용자 테스트에서 동작을 늘려 달라는 의견(2건)이 있었지만 이번 범위에서 제외했다.

### 11.2 향후 과제

- 운영 오류 알림, LLM 실행 장비 이중화, 백업 보존 기간 확대(Neon 무료 요금제 시점 복구 6시간).
- 배포물에서 쓰지 않는 모델·wasm(약 75MB) 제외, 716KB 청크 분할 검토.
- 저장소 CI(최소 Vitest·tsc·pytest) 추가.

---

## 12. 오픈소스 기여

mannequin.js 저장소에 Issue #39를 등록했다(2026-12-02, https://github.com/boytchev/mannequin.js/issues/39). mannequin.js는 이 프로젝트의 목각 인형으로 쓰는 GPL-3.0 라이브러리이며, 저장소 사본에 고친 4곳은 `frontend/src/vendor/mannequin-js/MODIFICATIONS.md`에 있다.

---

## 13. AI 도구 활용 방식

이 프로젝트는 코드와 문서의 상당 부분을 AI 코딩 에이전트로 작성했다. 사용한 도구는 OpenAI Codex와 Anthropic Claude Code다.

- **작업 단위.** Story마다 `codex/*` 브랜치를 만들고 PR로 올렸다. 저장소 기록(2026-09-14 ~ 2026-12-03, `main`): 커밋 570개(병합 커밋 제외 354개), 병합된 PR 213개(`git log --oneline | wc -l`, `git log --no-merges --oneline | wc -l`, `gh pr list --state merged`).
- **규칙 문서.** 에이전트가 가장 먼저 읽는 `bodyguard/AGENTS.md`에 금지 사항(진단 문구, 영상·좌표 외부 전송, 지시받지 않은 기능, 시크릿 커밋), 판단 우선순위, 기술 스택, 시험 명령을 적었다. `docs/constitution.md`, `docs/operating-rules.md`가 판단 기준과 승인 경계를 정한다.
- **사람의 역할.** 범위·우선순위·비용·계정·배포·출시 결정은 팀(사람)이 했다(예: 2026-10-11 출시 범위 조정, PR #216의 Google 로그인 제거, 2026-12-02 팔 교차 동작 제외). 에이전트의 PR은 필수 검증 통과, 미해결 P1/P2 없음, 최신 diff 확인을 조건으로 병합했다(`AGENTS.md` "커밋", "브랜치와 PR").
- **검증 방식.** 에이전트가 "통과했다"고 말한 것만으로 완료 처리하지 않고, 시험 출력·브라우저 확인·운영 응답 같은 실행 증거를 PR과 문서에 남기게 했다. 성능·판정 실측과 사용자 테스트는 팀이 운영 사이트에서 실제 웹캠과 참가자로 진행했고, 이 문서들은 그 기록을 옮겼다.
- **이 최종 문서 5종**은 Claude Code가 작성·갱신했다.
- **한계.** 에이전트는 사람이 확인하지 않은 가정을 사실처럼 쓰는 경향이 있어, 수치·결과 문장에는 출처(명령·파일·PR)를 붙이는 규칙을 두었다. LLM 설명에서도 숫자 검사만으로는 근거 없는 조언을 못 잡는 경우가 실제로 나왔다(10.1절, PR #235).

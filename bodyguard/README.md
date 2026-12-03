# Bodyguard

**웹캠으로 스트레칭 자세를 보고, 목각 인형 두 개로 시범과 내 동작을 나란히 보여 주는 웹 서비스.**

한성대학교 오픈소스 AI·SW 융합 프로젝트 26-2 · Team UHI

- 서비스: https://bodyguard-black.vercel.app (데스크톱 Chrome + 웹캠)
- 작업 규칙: [AGENTS.md](AGENTS.md)를 먼저 읽습니다

---

## 무엇을 하나

1. 이메일로 가입하고(6자리 인증 코드) 로그인합니다. 처음 가입하면 기본 정보 화면이 한 번 나옵니다(모두 선택, 건너뛸 수 있음)
2. 홈 `/start`에서 동작 5개 중 하나와 세트 수(1~5)를 고릅니다. 가운데 목각 인형이 동작을 미리 보여 줍니다. 인형 모양(기본형·여성형)도 여기서 고릅니다
3. 코칭 `/coach/:motion?sets=n`에서 카메라를 켜면 왼쪽 인형("나")이 내 움직임을 따라 하고 오른쪽 인형이 시범을 보입니다. 먼저 정면 자세로 기준을 맞춘 뒤 단계마다 5초 유지합니다
4. 끝나면 결과 카드에서 단계별 결과, 자세 요약(단계별 최대 도달·흔들림·교정 안내 시간), "이렇게 해 보세요" 조언을 보고 **기록 저장**을 누릅니다. 저장하면 AI 요약이 붙습니다. 저장한 기록은 `/records/:id`에서 다시 볼 수 있습니다
5. 스트레칭 기록(`/records`), 변화 보기(`/changes`, 최근 14일 시간과 자세 변화), AI 코치(`/coach-notes`, 최근 14일 기록을 쉬운 말로 정리)에서 쌓인 기록을 확인하고, 홈의 이어서 하기로 최근 동작을 다시 시작합니다

| 동작 (`:motion`) | 화면 이름 | 단계 |
|---|---|---|
| `neck` | 목 옆으로 기울이기 | 왼쪽·오른쪽 |
| `shrug` | 어깨 으쓱하기 | 세트(기본 2) |
| `overhead` | 팔 위로 뻗기 | 왼팔·오른팔 |
| `side` | 옆구리 늘이기 | 왼쪽·오른쪽 |
| `clasp` | (양손) 깍지 끼고 위로 뻗기 | 세트(기본 2) |

팔 교차 어깨 늘이기(`cross`)는 2026-12-02에 서비스에서 뺐습니다. 판정 코드와 기록 ID(`cross-body-shoulder`)는 남겨 예전 기록은 그대로 보입니다.

판정 기준은 `frontend/src/posture/thresholds.ts`의 `FORM_THRESHOLDS`(버전 `form-candidate-v3`)에 모여 있고, 홈 화면에 "아바타와 판정 기준은 검증 중인 후보입니다"로 표시합니다. 보이지 않는 관절로는 통과시키지 않습니다. 실제 웹캠 40회 판정 실측에서 사람 판단과의 일치율은 87.5%였습니다([docs/final/user-evaluation.md](docs/final/user-evaluation.md)).

**영상과 관절 좌표는 브라우저 밖으로 나가지 않습니다.** 서버에는 기록 요약(동작 ID, 시작·종료 시각, 결과, 관찰 시간, 반복 수), 좌표 없는 자세 요약, 계정·설정만 저장합니다. AI 요약·AI 코치는 서버가 기록으로 만든 집계 숫자만 팀 노트북의 로컬 LLM(Ollama + Gemma 4 E4B-it QAT)에 보내고, LLM이 없거나 늦으면 규칙으로 만든 기본 요약을 보여 줍니다.
**의학적 진단을 하지 않습니다.** 측정과 안내만 합니다.

### 화면에 없는 것

| 항목 | 상태 |
|---|---|
| 자세 기록(1분 요약)·알림 설정 | 메뉴에서 뺐습니다. 경로와 API는 남아 있으나 운영 화면에서 이 데이터를 만들지 않습니다 |
| Google 로그인 | 화면에서 제거. 백엔드 경로는 남아 있으나 설정하지 않아 꺼져 있음 |
| PDF 리포트, 변화 탐지 | 없음. 자세 변화 보기와 AI 코치로 대신합니다 |

## 구성

```
┌──────────────────── 브라우저 (데스크톱 Chrome) ────────────────────┐
│ 웹캠 → MediaPipe Pose Landmarker lite (Web Worker)                    │
│      → stretch/form 판정 (순수 TS) → 목각 인형 2개 (Three.js·mannequin.js) │
│      영상·관절 좌표는 여기서 버림                                       │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ /api/v1/* (같은 Origin, 쿠키 세션 + CSRF)
                    ┌───────────▼───────────┐
                    │ FastAPI (backend/app)   │ 계정 · 기록 · 자세 요약 · AI 설명 · 탈퇴
                    └───────────┬───────────┘ ── HTTPS(Tailscale Funnel) + 토큰 ──▶ 팀 노트북 Ollama
                    ┌───────────▼───────────┐
                    │ PostgreSQL             │ 로컬 18 (Docker) / 운영 Neon
                    └───────────────────────┘
```

운영은 Vercel 프로젝트 하나에 화면(Vite 빌드)과 API(FastAPI)를 같은 주소로 올립니다. `/api/*`는 FastAPI, 나머지는 화면입니다. 함수 지역은 Singapore(`sin1`), DB는 Vercel Marketplace로 연결한 Neon(Singapore)입니다. Production 브랜치는 `main`입니다. 자세한 절차는 [docs/deploy-vercel.md](docs/deploy-vercel.md)와 저장소 루트 `vercel.json`에 있습니다.

| 영역 | 기술 | 비고 |
|---|---|---|
| 프런트엔드 | React 19.3 + TypeScript 6 + Vite 8, React Router 8, Tailwind CSS 4 | Node 24, pnpm 12.6 |
| 3D | Three.js 0.186 + mannequin.js 5.2.3 | mannequin.js는 GPL-3.0, `src/vendor/mannequin-js/` |
| 포즈 추정 | MediaPipe Tasks Vision 1.0 | 모델·WASM은 `pnpm dev`/`build` 때 `public/`에 준비 |
| 백엔드 | Python 3.14 + FastAPI 0.141 + Pydantic 2, uv | |
| DB | PostgreSQL 18 + SQLAlchemy 2.1 + Alembic + psycopg 3 | 마이그레이션 `backend/migrations/versions/` |
| 인증 | 서버 쿠키 세션 + CSRF, Argon2id(pwdlib), aiosmtplib(Gmail) | |
| 테스트 | Vitest 5 + happy-dom, Playwright, pytest 9 | |
| 코드 검사 | Biome 2 (프런트), Ruff + mypy (백엔드) | |

## 폴더

```
frontend/
  src/pages/         화면 (StageHomePage, FormCoachPage, RecordsPage, ChangesPage …)
  src/stretch/form/  동작 정의(서비스 5개 + 뺀 1개)·판정·세트 반복 — 순수 TS
  src/posture/       판정 수치(thresholds.ts) — 순수 TS
  src/pose/          카메라·MediaPipe·Web Worker 추론
  src/avatar/        목각 인형 무대 (Three.js)
  src/coach/         코칭 화면 재생 루프
  src/coaching/      세션 상태·기록 저장
  src/api/           백엔드 클라이언트 (생성 타입 포함)
  e2e/               Playwright
backend/
  app/               FastAPI (main.py가 앱을 만든다)
  migrations/        Alembic
  tests/             pytest
docs/                개발 문서
compose.yaml         로컬 PostgreSQL 18
```

`frontend/src/posture/`와 `src/stretch/`는 브라우저 API에 의존하지 않습니다. 판정을 카메라 없이 테스트할 수 있습니다.

## 실행

처음 설정하는 경우 [docs/reproduce.md](docs/reproduce.md)를 그대로 따라 하세요. 요약하면 다음과 같습니다.

```bash
docker compose up -d db                       # PostgreSQL 18, 127.0.0.1:55439

cd backend
uv sync --locked
export BODYGUARD_ENVIRONMENT=development \
       BODYGUARD_ORIGIN=http://localhost:5173 \
       BODYGUARD_DATABASE_URL=postgresql+psycopg://bodyguard_test@127.0.0.1:55439/bodyguard_dev \
       BODYGUARD_SECURITY_KEY="$(python3 -c 'import secrets;print(secrets.token_urlsafe(48))')"
uv run alembic upgrade head
uv run uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-proxy-headers --no-access-log

cd frontend                                   # 다른 터미널
pnpm install                                  # pnpm이 없으면 npx pnpm@12.6.0 install
pnpm dev                                      # 처음에는 MediaPipe 모델(약 56MB)을 받습니다
```

Chrome에서 http://localhost:5173 을 엽니다(`127.0.0.1:5173`이 아니라 `localhost`). 앱은 `.env`를 자동으로 읽지 않습니다. 가입 메일을 보내려면 Gmail 앱 비밀번호가 필요하며, 메일 없이 로컬 계정을 만드는 방법도 reproduce.md에 있습니다.

## 테스트

```bash
cd frontend && pnpm test          # Vitest — 151개 파일, 2,354개 (2026-12-02)
cd frontend && pnpm test:e2e      # Playwright — 설치된 Chrome + 가짜 카메라
cd frontend && pnpm check         # Biome
cd frontend && pnpm build         # 타입 검사 + 빌드 + 라이선스 고지 검사
cd backend && BODYGUARD_TEST_DATABASE_URL='postgresql+psycopg://bodyguard_test@127.0.0.1:55439/bodyguard_test' uv run pytest -q
cd backend && uv run ruff check . && uv run mypy app
```

pytest는 이름과 역할이 `bodyguard_test`인 loopback DB만 받고, 실행할 때마다 그 DB의 테이블을 비웁니다. 개발 데이터는 다른 DB(예: `bodyguard_dev`)에 두세요. 탈퇴 데이터 점검 시험 1개는 TCP 주소를 거부하고 본인 소유 Unix 소켓 DB에서만 통과합니다. 자세한 조건은 [backend/README.md](backend/README.md)에 있습니다.

## 문서

| | |
|---|---|
| [AGENTS.md](AGENTS.md) | 작업 규칙 — 가장 먼저 읽을 것 |
| [docs/reproduce.md](docs/reproduce.md) | 로컬 환경 구축 (30분) |
| [docs/api.md](docs/api.md) · [docs/openapi.json](docs/openapi.json) | API 명세 |
| [docs/user-manual.md](docs/user-manual.md) | 사용자 안내서 |
| [docs/deploy-vercel.md](docs/deploy-vercel.md) | Vercel + Neon 배포 |
| [docs/prd.md](docs/prd.md) · [docs/design.md](docs/design.md) | 무엇을 · 어떻게 만드는가 |
| [docs/adr/](docs/adr/) | 왜 그렇게 정했는가 |
| [docs/constitution.md](docs/constitution.md) | 판단 기준 |
| [docs/release-plan.md](docs/release-plan.md) · [docs/tasks.md](docs/tasks.md) | 출시 범위 · 작업 순서 |
| [docs/open-questions.md](docs/open-questions.md) | 아직 정하지 않은 것 |
| [docs/final/](docs/final/) | 최종 기술보고서, 성능·사용자·LLM 평가서, 라이선스·보안 체크리스트 |
| [frontend/README.md](frontend/README.md) · [backend/README.md](backend/README.md) | 프런트·백엔드 상세 |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | 제3자 구성요소 고지 |

과목 제출물은 저장소 루트의 `docs/`에 있습니다.

## 팀

| 이름 | 맡은 일 |
|---|---|
| 허윤 | OSS·백엔드, 3D 렌더링 |
| 이성수 | 일정·범위 관리·프런트엔드, AI·데이터 (자세 인식, 판정, 로컬 LLM 코칭) |

## 알려진 제약

- 데스크톱 Chrome 기준입니다. 모바일 브라우저는 지원하지 않습니다
- 동작에 따라 상반신 또는 머리 위로 뻗은 손까지 카메라에 보여야 합니다
- 카메라는 HTTPS 주소나 `localhost`에서만 켜집니다
- 판정 기준은 후보 값입니다. 실제 웹캠 40회 실측 일치율은 87.5%지만, 어깨 으쓱하기에서 한쪽만 올려도 통과한 사례가 1건 있습니다. 체형·조명·기기별 정확도는 나눠 재지 않았습니다
- AI 요약·AI 코치는 팀 노트북 한 대에서 돕니다. 노트북이 꺼져 있으면 기본 요약이 나옵니다
- 한국어만 지원합니다

## 라이선스

- 이 저장소의 BODYGUARD 코드는 저장소 루트의 MIT 라이선스를 따릅니다.
- 목각 인형은 [mannequin.js](https://github.com/boytchev/mannequin.js) 5.2.3(Pavel Boytchev, GPL-3.0)을 씁니다. 원본 사본과 GPL 전문, 수정 내역은 [`frontend/src/vendor/mannequin-js/`](frontend/src/vendor/mannequin-js/)에 있습니다.
- 빌드된 앱은 GPL-3.0 구성요소를 포함하므로 **앱 전체는 GPL-3.0 조건으로 배포**됩니다. MIT는 GPL-3.0과 호환되며, 이 공개 저장소가 그 대응 소스입니다. 빌드 결과에는 `/licenses/mannequin-js.txt` 고지가 함께 들어갑니다.
- 제3자 구성요소 목록은 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)를 참고하세요.

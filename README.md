# BODYGUARD

웹캠 하나로 스트레칭 자세를 코칭하는 웹 서비스입니다. 화면의 목각 인형 두 개 중 하나는 내 움직임을 따라 하고, 다른 하나는 시범 동작을 보여 줍니다. 단계마다 자세를 5초 유지하면 다음으로 넘어가고, 끝나면 자세 요약과 조언을 보고 기록을 저장합니다. 쌓인 기록은 변화 보기와 AI 코치에서 다시 확인합니다.

이 문서는 프로젝트 계획서(Project Charter) 구성을 따릅니다. 결과 수치는 2026-12-03 기준입니다.

| 항목 | 내용 |
| --- | --- |
| 프로젝트 | BODYGUARD |
| 팀 | UHI (허윤, 이성수) · 한성대학교 오픈소스 AI·SW 융합 프로젝트 26-2 |
| 서비스 주소 | https://bodyguard-black.vercel.app |
| 이용 환경 | 데스크톱 Chrome + 웹캠 (모바일 브라우저는 지원하지 않음) |
| 계정 | 이메일 가입(메일로 받은 6자리 코드 입력). 시연용 시험 계정이 하나 있으며, 계정 정보는 과목 형상관리 표의 UHI 행에 있습니다 |
| AI 접근 / 서비스 유형 | 딥러닝(사전 학습된 MediaPipe 포즈 모델) / Web |
| 범위 | 웰니스 목적의 스트레칭 안내. 질환을 진단하거나 치료하지 않습니다 |

## 1. 배경 및 문제 정의

앉아서 공부하거나 일하는 시간은 계속 늘고 있고, 주기적인 스트레칭이 도움이 된다는 사실도 널리 알려져 있습니다. 그런데 실제로는 잘 이어지지 않습니다. 작업에 집중하다 보면 스트레칭을 잊고, 영상을 따라 해도 내 자세가 맞는지 스스로 볼 수 없으며, 자세가 어떻게 변해 왔는지 기록이 남지 않습니다.

**핵심 문제:** 앉아서 일하는 사람은 자신의 자세를 스스로 확인·교정할 수 없고 그 변화를 기록으로 남길 수단이 없다.

## 2. 프로젝트 목적

오픈소스 포즈 추정 AI로 웹캠 영상에서 관절을 실시간으로 찾고, 3D 목각 인형으로 시범 동작과 내 동작을 나란히 보여 줍니다. 단계별로 자세를 판정해 스트레칭을 끝까지 하도록 돕고, 결과를 기록으로 남겨 변화를 확인하게 합니다. 의학적 진단은 하지 않으며 측정과 안내만 합니다.

## 3. 목표와 결과

| 목표 | 성공 기준 | 결과 |
| --- | --- | --- |
| AI 기능 구현 | AI 기반 기능 3개 이상 | 변경 후 달성: 자세 인식·판정, 자세 요약·변화, 로컬 LLM 코칭 설명. 측정 리포트·시계열 변화 탐지는 2026-10-11 제외 결정(5절) |
| MVP 개발 | 핵심 기능 3개 이상을 갖춘 웹 MVP | 달성: 운영 공개. 실시간 자세 인식·판정, 목각 인형 시범·내 동작, 스트레칭 기록·변화 보기·AI 코치 |
| OSS 탐색·선정 | 포즈 추정 후보 4종 이상, 7개 평가항목 | 달성: MediaPipe·MoveNet·RTMPose·YOLO-Pose 비교 후 MediaPipe 선정 |
| OSS 활용 | 핵심 기능에 적용하고 수정·확장 | 달성: MediaPipe 추론 Web Worker·스트레칭 판정, mannequin.js 4곳 수정·관절 리타게팅 |
| 사용자 검증 | 10명 이상 테스트 후 개선 반영 | 달성: 2026-12-02 10명(22~26세) 테스트, 개선 반영(PR #232) |
| 품질 | Critical 오류 0건, 만족도 4.0/5.0 이상, 15fps 이상, 피드백 1초 이내 | 달성: Critical 0건, 만족도 4.13, 25.0fps, 촬영→결과 중앙값 27.7ms |
| 판정 정확도 | 육안 판정 일치율 80% 이상 | 달성: 87.5%(실제 웹캠 40회 중 35회) |
| 오픈소스 기여 | OSS Issue 1건 이상 | 달성: [mannequin.js Issue #39](https://github.com/boytchev/mannequin.js/issues/39) (2026-12-02) |

근거: [사용자평가서](bodyguard/docs/final/user-evaluation.md) · [성능평가서](bodyguard/docs/final/performance-evaluation.md) · [LLM 설명 평가서](bodyguard/docs/final/llm-evaluation.md) · [기술보고서](bodyguard/docs/final/technical-report.md)

## 4. 주요 사용자

- **주 사용자:** 하루 4시간 이상 앉아서 공부하거나 일하는 대학생·사무직
- **보조 사용자:** 사용자의 기록을 참고 자료로 보는 보호자·의료진

## 5. 범위

| 포함 | 제외 |
| --- | --- |
| 웹캠 실시간 자세 인식 웹 MVP | 의학적 진단·질환 판정 |
| 3D 목각 인형 시범·내 동작 표시 | 카메라 영상 저장·외부 전송 |
| 스트레칭 5종 코칭과 단계별 유지 판정 | 네이티브 앱(iOS·Android), 모바일 브라우저 |
| 스트레칭 기록, 자세 요약·변화 보기 | 자체 포즈 모델 학습 |
| 로컬 LLM 코칭 설명(AI 요약·AI 코치) | 상용 운영·유료 결제, 웨어러블 연동 |

**범위 변경 이력**

| 날짜 | 변경 | 이유 |
| --- | --- | --- |
| 2026-09-29 | 앉은 자세 실시간 모니터링 → 스트레칭 코칭 중심으로 전환 | 팀 결정 |
| 2026-10-11 | 자세 알림, PDF 리포트, LLM 요약, 변화 탐지(PyOD)를 첫 출시 이후로 이월 | 출시 범위 조정. PyOD는 사용자 한 명의 기록이 적어 이상 탐지의 근거를 만들 수 없음 |
| 2026-11-29 | Blender 남녀 아바타 → mannequin.js 목각 인형 | 코드로 관절을 바로 돌릴 수 있음(PR #214) |
| 2026-11-29 | Google 로그인 화면에서 제거 | PR #216 |
| 2026-11-29~12-01 | 자세 기록(1분 요약)·알림 설정 메뉴 제거 | 운영 화면에서 데이터를 만드는 기능이 없음 |
| 2026-12-01 | 로컬 LLM 코칭 설명(AI 요약·AI 코치) 구현 | PR #225 |
| 2026-12-02 | 자세 요약·자세 변화 구현, 팔 교차 어깨 늘이기 제외(6 → 5개) | PR #228, #231 |

## 6. 주요 기능

- **계정:** 이메일 가입(6자리 인증 코드), 로그인·로그아웃, 비밀번호 재설정, 기본 정보(모두 선택), 회원 탈퇴
- **홈 `/start`:** 목각 인형이 고른 동작을 미리 보여 줍니다. 동작 5개 중 하나와 세트 수(1~5), 인형 모양(기본형·여성형)을 고르고, 이어서 하기로 최근 동작을 다시 시작합니다
- **동작 5개:** 목 옆으로 기울이기, 어깨 으쓱하기, 팔 위로 뻗기, 옆구리 늘이기, 깍지 끼고 위로 뻗기
- **코칭 `/coach/:motion`:** 정면 기준 맞추기 → 단계별 5초 유지(링 표시) → 처음 자세로 복귀 → 다음 단계. 자세가 어긋나면 교정 안내 문구를 보여 줍니다
- **결과 카드:** 단계별 결과, 자세 요약(최대 도달·흔들림·교정 안내 시간), "이렇게 해 보세요" 조언, AI 요약, 기록 저장
- **스트레칭 기록 `/records`:** 일간·주간·기간별 목록과 상세, 기간 단위 삭제
- **변화 보기 `/changes`:** 최근 14일 날짜별 시간, 이번 주·지난 주 비교, 동작별 자세 변화와 조언
- **AI 코치 `/coach-notes`:** 최근 14일 기록과 자세 요약을 로컬 LLM이 쉬운 말로 정리합니다

AI 요약·AI 코치는 팀 노트북에서 돌아가는 로컬 LLM(Ollama + Gemma 4 E4B-it QAT)을 씁니다. 서버는 기록으로 만든 집계 숫자만 보내고, 답의 숫자·단위·동작 이름·금지어를 검사합니다. 노트북이 꺼져 있거나 8초 안에 답이 오지 않으면 규칙으로 만든 기본 요약을 보여 줍니다.

판정 기준은 팀이 정한 값이며 화면에 "검증 중인 후보"로 표시합니다. 보이지 않는 관절로는 통과시키지 않습니다.

## 7. 오픈소스 활용

| 오픈소스 | 용도 | 라이선스 | 수정·확장 |
| --- | --- | --- | --- |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 1.0.1 | 브라우저 안 자세 추정(pose_landmarker_lite) | Apache-2.0 | Web Worker 추론, 다음 프레임 미리 받기, 각도 계산·기준 맞추기·5동작 단계별 판정 |
| [Three.js](https://github.com/mrdoob/three.js) 0.186 | 3D 렌더링 | MIT | 관절 좌표를 인형 관절로 옮기는 리타게팅 |
| [mannequin.js](https://github.com/boytchev/mannequin.js) 5.2.3 | '나'·'시범' 목각 인형 | GPL-3.0 | 저장소 사본 4곳 수정([MODIFICATIONS.md](bodyguard/frontend/src/vendor/mannequin-js/MODIFICATIONS.md)), Issue #39 등록 |
| [Ollama](https://github.com/ollama/ollama) + Gemma 4 E4B-it QAT | 로컬 LLM 코칭 설명 | MIT / Apache-2.0 | 서버의 사실 검사, 토큰 게이트 연동. 서비스와 함께 배포하지 않음 |

비교·선정 과정은 OSS 조사 및 선정 보고서에, 라이선스·보안 점검은 [라이선스·보안 체크리스트](bodyguard/docs/final/license-security-checklist.md)에 있습니다.

## 8. 시스템 구성

```text
브라우저 (데스크톱 Chrome)
  웹캠 → MediaPipe Pose Landmarker(Web Worker) → 동작별 판정(순수 TS)
       → 목각 인형 2개(Three.js + mannequin.js) · 안내 문구 · 유지 링
       (영상·관절 좌표는 여기서 끝)
        │  기록 요약·좌표 없는 자세 요약만 (HTTPS, 같은 주소의 /api)
        ▼
Vercel ─ /api/*  → FastAPI (Python)  ─→  Neon PostgreSQL
       │                  └─ 집계 숫자만 → 팀 노트북 로컬 LLM (토큰 게이트)
       └ 그 밖    → React 정적 파일
```

| 영역 | 기술 |
| --- | --- |
| 웹 | React 19, TypeScript 6, Vite 8, React Router 8, Tailwind CSS 4 |
| 3D | Three.js, mannequin.js 5.2.3 |
| 포즈 추정 | MediaPipe Tasks Vision (브라우저, Web Worker) |
| 서버 | FastAPI, Python 3.14, uv |
| DB | PostgreSQL (로컬 18, 운영 Neon), SQLAlchemy, Alembic, psycopg 3 |
| AI 설명 | Ollama + Gemma 4 E4B-it QAT (팀 노트북) |
| 테스트 | Vitest, Playwright, pytest |
| 배포 | Vercel (화면 + API 한 프로젝트), Neon |

## 9. 마일스톤

| 주 | 한 일 |
| --- | --- |
| 1~3W | 문제 정의, 프로젝트 계획서, 요구사항 정의, OSS 비교·선정 |
| 4~5W | 화면 설계, 서비스 방향 전환(스트레칭 코칭), 계정·코칭 엔진·기록 API |
| 6~8W | MediaPipe Web Worker, 아바타, 기록 조회, 시스템 설계서, 중간발표 |
| 9~12W | Figma 화면, 포즈 추론 비교 실험, 미리보기 배포, 아바타 정렬 |
| 13~14W | 목각 인형 전환, Vercel 운영 배포, 변화 보기, 로컬 LLM AI 요약·AI 코치, 자세 요약·변화, 사용자 테스트 10명·개선 반영, 성능 개선(14.8 → 25.0fps), 판정 실측, OSS Issue 등록 |
| 15W | 최종 발표(2026-12-09) |

## 10. 팀 구성 및 역할

| 팀원 | 역할 | 주요 일 |
| --- | --- | --- |
| 허윤 | OSS / Backend, 3D / Rendering | 경쟁 서비스 분석, 3D 아바타(Three.js·mannequin.js), API 서버, 계정·보안, 데이터베이스, 예산 관리 |
| 이성수 | Frontend, AI / Data | 일정·범위 관리, UI/UX 설계, 화면 개발, 배포·운영, 자세 인식·성능 개선, 스트레칭 판정, 로컬 LLM 코칭, 성능·판정 실측 |
| 공동 | | 문제 정의, 요구사항 정의, OSS 조사·선정, 라이선스, OSS Issue 등록, 시스템 설계, 자동 테스트, 사용자 테스트, 설명서, 발표 |

GitHub는 팀 공동 계정으로 사용했습니다. 작업은 `codex/*` 브랜치와 Pull Request로 관리하며 `main`에 직접 푸시하지 않습니다.

## 11. 저장소 구성

```text
.
├── README.md            이 문서 (프로젝트 계획서)
├── LICENSE              MIT (BODYGUARD 코드)
├── vercel.json          Vercel 배포 설정 (화면·API 두 서비스)
├── docs/                주차별 과목 제출 기록 (과거 기록 보존)
└── bodyguard/           개발 폴더
    ├── frontend/        React 웹, Vitest·Playwright 테스트
    ├── backend/         FastAPI API, Alembic 마이그레이션, pytest
    ├── docs/            개발 문서 (요구사항·설계·API·설치·사용자 안내)
    │   └── final/       최종 평가서·기술보고서·라이선스·보안·AI 윤리 점검
    ├── compose.yaml     로컬 PostgreSQL 18
    ├── design-prototypes/  화면 시안
    └── pages-preview/   이전 아바타 검수 페이지 빌드 (과거 기록)
```

## 12. 로컬 실행

필요한 것: Node 24 이상, pnpm 12, uv, Docker(또는 PostgreSQL 18), 데스크톱 Chrome. 처음부터 따라 하는 절차는 [로컬 환경 구축](bodyguard/docs/reproduce.md)에 있습니다.

```bash
cd bodyguard
docker compose up -d db                     # PostgreSQL 18 (127.0.0.1:55439)

cd backend
uv sync --locked
# 환경 변수 설정은 bodyguard/docs/reproduce.md 참고
uv run alembic upgrade head
uv run uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-proxy-headers --no-access-log

cd ../frontend                              # 다른 터미널
pnpm install
pnpm dev                                    # http://localhost:5173, /api는 127.0.0.1:8000으로 전달
```

## 13. 테스트

```bash
cd bodyguard/frontend && pnpm test          # Vitest (151개 파일, 2,356개 시험)
cd bodyguard/frontend && pnpm test:e2e      # Playwright, 설치된 Chrome + 가짜 카메라
cd bodyguard/backend && BODYGUARD_TEST_DATABASE_URL=... uv run pytest   # 625개 시험, 격리 시험 DB 필요
```

## 14. 문서

| 문서 | 내용 |
| --- | --- |
| [최종 문서](bodyguard/docs/final/) | 기술보고서, 사용자평가서, 성능평가서, LLM 설명 평가서, 라이선스·보안 체크리스트, AI 윤리 점검표 |
| [bodyguard/README.md](bodyguard/README.md) | 개발 폴더 안내 |
| [로컬 환경 구축](bodyguard/docs/reproduce.md) | 새 개발자가 같은 환경을 만드는 절차 |
| [API 명세](bodyguard/docs/api.md) · [openapi.json](bodyguard/docs/openapi.json) | 엔드포인트 표와 OpenAPI 원본 |
| [사용자 안내서](bodyguard/docs/user-manual.md) | 서비스 사용법 |
| [배포](bodyguard/docs/deploy-vercel.md) | Vercel + Neon 배포 절차 |
| [요구사항](bodyguard/docs/prd.md) · [설계](bodyguard/docs/design.md) · [ADR](bodyguard/docs/adr/) | 무엇을, 어떻게, 왜 |
| [AGENTS.md](bodyguard/AGENTS.md) | 작업 규칙 |
| [AI 윤리 점검표](bodyguard/docs/final/ai-ethics-checklist.md) | 대한민국 AI 윤리원칙·자율점검표 기준 점검 |
| [주차별 제출 기록](docs/) | 착수·중간 시점의 차터·OSS 조사·PRD 등 (과거 기록) |

## 15. 라이선스

- BODYGUARD 코드는 [MIT 라이선스](LICENSE)를 따릅니다.
- 목각 인형은 [mannequin.js](https://github.com/boytchev/mannequin.js) 5.2.3(Pavel Boytchev, GPL-3.0)입니다. 빌드된 앱은 GPL-3.0 구성요소를 포함하므로 앱 전체는 GPL-3.0 조건으로 배포되며, 이 공개 저장소가 대응 소스입니다. 배포된 사이트에는 `/licenses/` 아래에 고지 파일을 함께 싣습니다.
- 제3자 구성요소 목록: [bodyguard/THIRD_PARTY_NOTICES.md](bodyguard/THIRD_PARTY_NOTICES.md)

## 16. AI 도구 활용

- **사용 도구:** OpenAI Codex(GPT-6 계열), Anthropic Claude Code(Claude Opus 5.5)
- **사용 범위:** 기능 구현과 자동 시험 작성, 리팩터링, 개발·최종 문서 작성, PR 검토, 결함 원인 분석. 작업은 Story마다 브랜치와 PR로 나눴고, 무엇을 시켰고 무엇이 바뀌었는지는 PR 본문에 남겼습니다. 에이전트 규칙은 [AGENTS.md](bodyguard/AGENTS.md)에 있습니다.
- **팀이 직접 한 일:** 문제 정의, 범위·우선순위·출시 결정, 실제 웹캠 성능·판정 실측, 사용자 테스트(10명), 운영 계정 설정과 비밀값 입력, AI가 만든 코드·문서의 검토와 실행 확인
- **책임:** AI는 도구이며 저자가 아닙니다. 결과물에 대한 책임은 팀에 있습니다. 비밀값은 AI 도구에 입력하지 않았습니다.
- **의견·문제 신고:** 이 저장소의 [Issues](https://github.com/HSU-OAS/bodyguard/issues)로 받습니다.
- 자세한 내용: [기술보고서 13절](bodyguard/docs/final/technical-report.md#13-ai-도구-활용-방식) · [AI 윤리 점검표](bodyguard/docs/final/ai-ethics-checklist.md)

# BODYGUARD

웹캠 하나로 스트레칭 자세를 코칭하는 웹 서비스입니다. 화면의 목각 인형 두 개 중 하나는 내 움직임을 따라 하고, 다른 하나는 시범 동작을 보여 줍니다. 단계마다 자세를 5초 유지하면 다음으로 넘어가고, 끝난 뒤 저장하면 수행 기록이 계정에 남습니다.

카메라 영상과 관절 좌표는 브라우저 안에서만 처리합니다. 서버에는 계정 정보와 기록 요약(동작, 시작·종료 시각, 완료 여부, 관찰 시간, 반복 수)만 저장합니다.

| 항목 | 내용 |
| --- | --- |
| 서비스 주소 | https://bodyguard-black.vercel.app |
| 이용 환경 | 데스크톱 Chrome + 웹캠 (모바일 브라우저는 지원하지 않음) |
| 계정 | 이메일 가입 후 이용. 가입 때 메일로 받은 6자리 코드를 입력합니다. 공용 테스트 계정은 두지 않습니다 |
| 팀 | UHI · 한성대학교 오픈소스 AI·SW 융합 프로젝트 26-2 |
| AI 접근 / 서비스 유형 | 딥러닝(사전 학습된 MediaPipe 포즈 모델) / Web |
| 범위 | 웰니스 목적의 스트레칭 안내. 질환을 진단하거나 치료하지 않습니다 |

## 주요 기능

- **계정**: 이메일 가입(6자리 인증 코드), 로그인·로그아웃, 비밀번호 재설정 메일, 기본 정보(닉네임·나이·키·몸무게·성별, 모두 선택), 알림 설정 저장, 회원 탈퇴(메일 코드로 본인 확인)
- **홈 `/start`**: 남색 무대 가운데 목각 인형이 고른 동작을 미리 보여 줍니다. 왼쪽에는 이어서 하기(최근 동작 다시 시작)와 메뉴(스트레칭 기록·변화 보기·AI 코치·내 계정·도움말), 오른쪽에서 동작 6개 중 하나와 세트 수(1~5)를 고릅니다
- **동작 6개**: 목 옆으로 기울이기, 어깨 으쓱하기, 팔 위로 뻗기, 옆구리 늘이기, 팔 교차 어깨 늘이기, 깍지 끼고 위로 뻗기
- **코칭 `/coach/:motion`**: 정면 기준 맞추기 → 단계별 5초 유지(링 표시) → 처음 자세로 복귀 → 다음 단계. 왼쪽 아래 카메라 창, 일시정지·끝내기 버튼. 끝나면 단계별 결과를 보고 기록을 저장합니다
- **스트레칭 기록 `/records`**: 일간·주간·직접 고른 기간의 기록 목록과 상세, 기간 단위 삭제
- **변화 보기 `/changes`**: 최근 14일 날짜별 스트레칭 시간 막대와 최근 7일 대 그 전 7일 비교
- **자세 기록 `/posture-records`**: 앉은 자세 1분 요약을 조회·삭제하는 화면. 이 요약을 만드는 측정 흐름이 서비스에 없어 메뉴에서는 뺐습니다(내 계정에서만 진입)

아직 없는 것: AI 코치(홈 메뉴에 "준비 중"으로 표시, 로컬 LLM 설명 기능은 설계만 됨), 실제 알림 발송(설정 저장만 됨), PDF 리포트, Google 로그인(화면에서 제거, 서버 경로는 설정하지 않아 꺼져 있음).

동작 판정 기준은 팀이 정한 후보 값이며 화면에도 "검증 중 후보 판정"으로 표시합니다. 실제 사용자·기기 조건별 정확도는 측정하지 않았습니다.

## 구성

```text
브라우저 (데스크톱 Chrome)
  웹캠 → MediaPipe Pose Landmarker(Web Worker) → 동작별 판정(순수 TS)
       → 목각 인형 2개(Three.js + mannequin.js) · 안내 문구 · 유지 링
       (영상·관절 좌표는 여기서 끝)
        │  기록 요약만 (HTTPS, 같은 주소의 /api)
        ▼
Vercel ─ /api/*  → FastAPI (Python)  ─→  Neon PostgreSQL
       └ 그 밖    → React 정적 파일
```

| 영역 | 기술 |
| --- | --- |
| 웹 | React 19, TypeScript, Vite, React Router, Tailwind CSS |
| 3D | Three.js, mannequin.js 5.2.3 (GPL-3.0) |
| 포즈 추정 | MediaPipe Tasks Vision (브라우저, Web Worker) |
| 서버 | FastAPI, Python 3.14, uv |
| DB | PostgreSQL (로컬 18, 운영 Neon), SQLAlchemy, Alembic, psycopg 3 |
| 메일 | Gmail SMTP (가입·비밀번호 재설정·탈퇴 코드) |
| 테스트 | Vitest, Playwright, pytest |
| 배포 | Vercel (화면 + API 한 프로젝트), Neon (Vercel Marketplace) |

## 저장소 구성

```text
.
├── README.md            이 문서
├── LICENSE              MIT (BODYGUARD 코드)
├── vercel.json          Vercel 배포 설정 (화면·API 두 서비스)
├── docs/                과목 제출 문서
└── bodyguard/           개발 폴더
    ├── frontend/        React 웹, Vitest·Playwright 테스트
    ├── backend/         FastAPI API, Alembic 마이그레이션, pytest
    ├── docs/            개발 문서 (요구사항·설계·API·설치·사용자 안내)
    ├── compose.yaml     로컬 PostgreSQL 18
    ├── design-prototypes/  화면 시안
    └── pages-preview/   이전 아바타 검수 페이지 빌드
```

## 로컬 실행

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

## 테스트

```bash
cd bodyguard/frontend && pnpm test          # Vitest (143개 파일, 2,308개 시험)
cd bodyguard/frontend && pnpm test:e2e      # Playwright, 설치된 Chrome + 가짜 카메라
cd bodyguard/backend && BODYGUARD_TEST_DATABASE_URL=... uv run pytest   # 격리 시험 DB 필요
```

## 문서

| 문서 | 내용 |
| --- | --- |
| [bodyguard/README.md](bodyguard/README.md) | 개발 폴더 안내 |
| [로컬 환경 구축](bodyguard/docs/reproduce.md) | 새 개발자가 30분 안에 같은 환경을 만드는 절차 |
| [API 명세](bodyguard/docs/api.md) · [openapi.json](bodyguard/docs/openapi.json) | 엔드포인트 표와 OpenAPI 원본 |
| [사용자 안내서](bodyguard/docs/user-manual.md) | 서비스 사용법 |
| [배포](bodyguard/docs/deploy-vercel.md) | Vercel + Neon 배포 절차 |
| [요구사항](bodyguard/docs/prd.md) · [설계](bodyguard/docs/design.md) · [ADR](bodyguard/docs/adr/) | 무엇을, 어떻게, 왜 |
| [AGENTS.md](bodyguard/AGENTS.md) | 작업 규칙 |
| [과목 제출 문서](docs/) | 차터·PRD·라이선스 점검 등 |

## 팀

| 팀원 | 역할 |
| --- | --- |
| 허윤 | 팀장 · OSS · Backend · 3D Rendering |
| 이성수 | PM · Frontend · AI · Data |

작업은 `codex/*` 브랜치와 Pull Request로 관리하며 `main`에 직접 푸시하지 않습니다.

## 라이선스

- BODYGUARD 코드는 [MIT 라이선스](LICENSE)를 따릅니다.
- 목각 인형은 [mannequin.js](https://github.com/boytchev/mannequin.js) 5.2.3(Pavel Boytchev, GPL-3.0)입니다. 빌드된 앱은 GPL-3.0 구성요소를 포함하므로 앱 전체는 GPL-3.0 조건으로 배포되며, 이 공개 저장소가 대응 소스입니다. 배포된 사이트에는 `/licenses/mannequin-js.txt`로 고지를 함께 싣습니다.
- 제3자 구성요소 목록: [bodyguard/THIRD_PARTY_NOTICES.md](bodyguard/THIRD_PARTY_NOTICES.md)

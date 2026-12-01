# Vercel + Neon 배포 절차

화면(React)과 서버(FastAPI)는 Vercel 프로젝트 하나에서 같은 주소로 나간다. DB(PostgreSQL)는 Vercel 마켓플레이스로 연결한 Neon에 둔다.

- 운영 주소: https://bodyguard-black.vercel.app
- Vercel 프로젝트: `ggofficialkr-5048/bodyguard`, Production 브랜치 `main` (PR #214·#215로 병합, 2026-11-29)
- 함수 지역: Singapore (`sin1`) — Neon DB와 같은 지역

```
https://bodyguard-black.vercel.app
  ├─ /api/*  → FastAPI (bodyguard/backend, app.vercel:app)
  └─ 그 밖   → 화면 (bodyguard/frontend 빌드 결과 dist, 화면 경로는 index.html)
FastAPI → Neon PostgreSQL (DATABASE_URL, pooler)
```

설정 파일: 저장소 루트 `vercel.json`, 진입점 `backend/app/vercel.py`, 빌드 단계 마이그레이션 `backend/app/build_migrate.py`(`backend/pyproject.toml`의 `[tool.vercel.scripts]`).

## 환경 변수 (Vercel → Settings → Environment Variables, Production)

| 이름 | 종류 | 값 |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` 등 | Neon 연결 시 자동 | 손대지 않는다 |
| `BODYGUARD_ENVIRONMENT` | Config | `production` |
| `BODYGUARD_ORIGIN` | Config | `https://bodyguard-black.vercel.app` |
| `BODYGUARD_SECURITY_KEY` | Secret | `python3 -c "import secrets;print(secrets.token_urlsafe(48))"` |
| `BODYGUARD_SMTP_USERNAME` | Secret | 인증 메일을 보내는 Gmail 주소 |
| `BODYGUARD_SMTP_PASSWORD` | Secret | 그 Gmail의 앱 비밀번호 |
| `DEMO_ACCOUNT_EMAIL` | Secret(선택) | 시연용 시험 계정 이메일. 실제로 없는 주소여도 된다(예: `demo@example.com`). 메일 인증 없이 만들어진다 |
| `DEMO_ACCOUNT_PASSWORD` | Secret(선택) | 시험 계정 비밀번호(8~128자). 값을 바꿔 다시 배포하면 비밀번호가 바뀌고 기존 로그인은 풀린다 |

서버는 `DATABASE_URL`을 읽어 `BODYGUARD_DATABASE_URL`(`postgresql+psycopg://`)과 `BODYGUARD_DATABASE_POOLED=true`로 맞춘다(`app/platform_database.py`). DB 비밀번호를 손으로 옮기지 않는다.

## 배포

- `main`에 병합(push)하면 Production 배포가 만들어진다. 다른 브랜치는 Preview로 배포된다.
- Production 빌드는 FastAPI 의존성 설치 뒤 `python -m app.build_migrate`로 `alembic upgrade head`를 한 번 실행한다(직접 연결 `DATABASE_URL_UNPOOLED`). 실패하면 빌드가 실패하고 이전 배포가 계속 나간다. Preview 빌드는 DB를 건드리지 않는다.
- 되돌리기: Deployments에서 이전 배포 → **Instant Rollback**. DB 변경은 되돌리지 않는다.

## 확인 (2026-11-29)

| 항목 | 결과 |
|---|---|
| `/`, `/login`, `/coach/neck`, `/records` 직접 진입 | 200 |
| `/assets/*` 캐시 | `public, max-age=31536000, immutable` |
| `/mediapipe/*`, `/models/*` 캐시 | `public, max-age=86400` |
| `/api/v1/health/live` | 200 |
| 틀린 로그인 | 401 (DB까지 닿음, 테이블 생성 확인) |
| `/api/v1/health/ready` | 200 — pooler에서는 시작 인자 대신 트랜잭션 안에서 읽기 전용·시간 제한을 건다(PR #216). Neon은 PostgreSQL 18 |
| 가입 메일 실제 도착, 웹캠 코칭 → 기록 저장 | 사람이 직접 확인 필요 |

## 제약

- Preview 배포 주소는 `BODYGUARD_ORIGIN`과 달라 로그인이 막힌다. 확인은 운영 주소로 한다.
- Vercel 가져오기 화면은 `/`가 든 브랜치 이름을 폴더로 읽는다. 첫 가져오기에 같은 커밋의 `vercel-deploy` 브랜치를 썼다.
- Google 로그인은 화면에서 제거했다(이메일 회원가입만).
- 로컬 LLM 설명(FR-21)은 아래 세 변수를 넣어야 켜진다. 없으면 "기본 요약"만 나간다(오류 아님).

| 변수 | 값 | 비고 |
|---|---|---|
| `BODYGUARD_LLM_URL` | 팀 노트북 Ollama 앞의 HTTPS 주소 (예: Cloudflare Tunnel 또는 Tailscale Funnel) | 운영은 HTTPS만 허용 |
| `BODYGUARD_LLM_TOKEN` | 32자 이상 임의 값 (Sensitive) | 서버가 `Authorization: Bearer`로 보낸다. 통로 앞에서 이 값을 검사해야 한다 |
| `BODYGUARD_LLM_MODEL` | `gemma4:e4b-it-qat` | |

  Ollama(포트 11434)를 인증 없이 인터넷에 그대로 열지 않는다. 자세한 구성은 `docs/llm-plan.md` 3장, 평가는 `docs/final/llm-evaluation.md`.

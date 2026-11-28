# Vercel + Supabase 배포 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 한 Vercel 주소에서 화면과 FastAPI를 제공하고 Supabase PostgreSQL에 저장해, 교수님이 가입부터 기록 저장까지 쓸 수 있게 한다.

**Architecture:** 저장소 루트 `vercel.json`의 services로 `frontend`(Vite 빌드)와 `backend`(FastAPI)를 한 프로젝트에 둔다. `/api/*`만 backend로 보낸다. DB는 Supabase transaction pooler로 연결한다.

**Tech Stack:** FastAPI·SQLAlchemy·Alembic·psycopg 3(Python 3.14, uv), React·Vite(pnpm 12.6), Vercel Services, Supabase

**Spec:** `docs/superpowers/specs/2026-11-29-vercel-supabase-deploy-design.md`

## Global Constraints

- 화면과 `/api`는 같은 주소. backend는 `/api/v1/...` 경로를 그대로 받는다
- 인증·보안 미들웨어(`backend/app/main.py` `boundaries`)·판정 로직은 바꾸지 않는다
- 비밀값은 Vercel 환경 변수 화면과 git 제외 파일에만. 저장소·대화에 남기지 않는다
- 커밋에 `Co-Authored-By`·"Generated with" 금지, `main` 직접 push 금지 (AGENTS.md)

## Review Focus

1. 화면 경로 직접 진입·새로고침이 404가 아니다 → Task 4 확인 1
2. pooler 연결에서 같은 SQL을 6번 넘게 실행해도 prepared statement 오류가 없다 → Task 2 시험
3. 로그인 횟수 제한이 모든 사용자를 한 IP로 묶지 않는다 → Task 4 확인 3
4. 응답 뒤 보내는 비밀번호 재설정 메일이 도착한다 → Task 4 확인 2
5. 배포 직후 옛 `index.html`이 남지 않는다 → Task 3 헤더

---

### Task 1: 코칭 브랜치 전체 리뷰 마무리
- [ ] 새 리뷰어로 `14ffedd6..HEAD` 전체 리뷰(정확성·보안·NFR-02 데이터 경계·GPL 고지)
- [ ] 지적 사항마다 시험 먼저 추가 후 수정
- [ ] `frontend: pnpm test && pnpm build`, `backend: uv run pytest -q` 통과
- [ ] 커밋 `fix(web): 코칭 브랜치 리뷰 지적 반영`

### Task 2: pooled DB 연결 설정 (`codex/vercel-deploy` 브랜치 시작)

**Files:** Modify `backend/app/config.py`, `backend/app/main.py:172-174`; Test `backend/tests/test_database_pooled.py`

**Interfaces:**
- Produces: `Settings.database_pooled: bool = False` (`BODYGUARD_DATABASE_POOLED`)
- Produces: `app.db_engine.make_engine(settings) -> Engine` — pooled면 `poolclass=NullPool`, `connect_args={"prepare_threshold": None}`, 아니면 기존과 같은 `pool_pre_ping=True`; 둘 다 `hide_parameters=True`
- `create_app`은 `engine`이 없을 때 `make_engine(config)` 사용

- [ ] 실패 시험: `test_pooled_engine_uses_nullpool_and_no_prepare`(엔진 pool 종류, 연결의 `prepare_threshold is None`), `test_default_engine_unchanged`, `test_pooled_repeated_query_no_prepared_statement`(로컬 DB에서 같은 SELECT 10회)
- [ ] `uv run pytest tests/test_database_pooled.py -q` FAIL 확인 → 구현 → 전체 `uv run pytest -q && uv run ruff check . && uv run mypy app` 통과
- [ ] 커밋 `feat(api): 서버리스 pooler용 DB 연결 설정 추가`

### Task 3: Vercel 설정과 진입점

**Files:** Create `vercel.json`(저장소 루트), `bodyguard/backend/app/vercel.py`, `bodyguard/docs/deploy-vercel.md`

**Interfaces:**
- `app/vercel.py`: `from app.main import create_app` / `app = create_app()`
- `vercel.json`: `services.frontend` = `{root: "bodyguard/frontend/", installCommand: "pnpm install --frozen-lockfile", buildCommand: "pnpm build", outputDirectory: "dist", headers: /assets/(.*) → "public, max-age=31536000, immutable"; /(mediapipe|models)/(.*) 와 *.glb → "public, max-age=86400"; /index.html → "no-cache"}`, `services.backend` = `{root: "bodyguard/backend/", entrypoint: "app.vercel:app"}`; `rewrites`: `/api/(.*)` → backend, 그 밖 → frontend(SPA는 `index.html`로)
- `docs/deploy-vercel.md`: Supabase 프로젝트 생성(서울 리전) → 연결 주소 두 개(6543 transaction, 5432 session) → 노트북 마이그레이션 명령 → Vercel 프로젝트 import(루트 그대로) → 환경 변수 표(`BODYGUARD_ENVIRONMENT=production`, `BODYGUARD_ORIGIN=https://<프로젝트>.vercel.app`, `BODYGUARD_SECURITY_KEY`, `BODYGUARD_DATABASE_URL=postgresql+psycopg://…:6543/postgres?sslmode=require`, `BODYGUARD_DATABASE_POOLED=true`, `BODYGUARD_SMTP_USERNAME`, `BODYGUARD_SMTP_PASSWORD`) → 되돌리기(Vercel Instant Rollback)

- [ ] `python -c "import app.vercel"`이 환경 변수 없이 실패하고, 로컬 개발 값으로는 성공하는지 확인
- [ ] `frontend: pnpm build` 결과 `dist/index.html`, `dist/assets`, 모델 파일 존재 확인
- [ ] 커밋 `feat(deploy): Vercel 한 주소 배포 설정 추가`

### Task 4: push·연결·배포·확인
- [ ] 두 브랜치 push (사용자 승인 하에)
- [ ] 사용자: Supabase 프로젝트, Vercel import, 환경 변수 입력, git 제외 파일에 session pooler 주소 저장
- [ ] 노트북에서 `uv run alembic upgrade head` (session pooler)
- [ ] 실제 주소 확인: 1) `/coach/neck-side` 새로고침 2) 가입·재설정 메일 도착 3) 다른 IP 로그인이 막히지 않음 4) 웹캠 코칭 → 기록 저장 → 기록 화면 5) DB가 비밀번호 없이 안 열림
- [ ] 메일이 막히면 HTTPS 메일 API 경로를 추가하는 작업을 사용자와 정한다
- [ ] 교수님 안내문, TRD 11장·PG-27 갱신 메모

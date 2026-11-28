# Vercel + Supabase 배포 절차

화면(React)과 서버(FastAPI)는 Vercel 프로젝트 하나에서 같은 주소로 나간다. DB(PostgreSQL)는 Supabase에 둔다. 설계는 `docs/superpowers/specs/2026-11-29-vercel-supabase-deploy-design.md`.

```
https://<프로젝트>.vercel.app
  ├─ /api/*  → FastAPI (bodyguard/backend, app.vercel:app)
  └─ 그 밖   → 화면 (bodyguard/frontend 빌드 결과 dist)
FastAPI → Supabase PostgreSQL (transaction pooler :6543)
```

설정 파일: 저장소 루트 `vercel.json`, 진입점 `backend/app/vercel.py`.

## 1. Supabase 프로젝트

1. Supabase에서 새 프로젝트를 만든다. 리전은 서울(Northeast Asia, Seoul). DB 비밀번호는 비밀번호 관리자에만 저장한다.
2. 프로젝트 화면의 **Connect**에서 주소 두 개를 확인한다.
   - **Transaction pooler** (포트 6543): Vercel 서버용
   - **Session pooler** (포트 5432): 노트북에서 테이블을 만들 때(마이그레이션)용
3. 두 주소 모두 앞부분 `postgresql://`를 `postgresql+psycopg://`로 바꾸고 끝에 `?sslmode=require`를 붙인다.

## 2. 테이블 만들기 (노트북에서 한 번)

Session pooler 주소를 git에 올라가지 않는 파일(예: `backend/.env.supabase`, `.gitignore` 확인)에 넣고 실행한다.

```bash
cd bodyguard/backend
set -a; source .env.supabase; set +a     # BODYGUARD_DATABASE_URL=<session pooler 주소>
BODYGUARD_ENVIRONMENT=development BODYGUARD_ORIGIN=http://localhost:5173 \
BODYGUARD_SECURITY_KEY=$(python3 -c "import secrets;print(secrets.token_urlsafe(48))") \
uv run alembic upgrade head
```

## 3. Vercel 프로젝트

1. Vercel에서 **Add New → Project**로 `HSU-OAS/bodyguard`를 가져온다. Root Directory는 비워 둔다(저장소 루트의 `vercel.json`이 화면·서버를 나눈다).
2. Production 브랜치를 배포할 브랜치로 지정한다(병합 전에는 `codex/vercel-deploy`).
3. **Settings → Environment Variables (Production)** 에 넣는다.

| 이름 | 값 |
|---|---|
| `BODYGUARD_ENVIRONMENT` | `production` |
| `BODYGUARD_ORIGIN` | `https://<프로젝트>.vercel.app` (끝에 `/` 없이) |
| `BODYGUARD_SECURITY_KEY` | `python3 -c "import secrets;print(secrets.token_urlsafe(48))"` 결과 |
| `BODYGUARD_DATABASE_URL` | Transaction pooler 주소 (`postgresql+psycopg://…:6543/postgres?sslmode=require`) |
| `BODYGUARD_DATABASE_POOLED` | `true` |
| `BODYGUARD_SMTP_USERNAME` | 팀 Gmail 주소 |
| `BODYGUARD_SMTP_PASSWORD` | 팀 Gmail 앱 비밀번호 |

4. 다시 배포(Redeploy)한다.

## 4. 배포 후 확인

1. `https://<프로젝트>.vercel.app/api/v1/health/ready` → `{"status":"ready"}`
2. 가입 → 인증 메일 도착 → 로그인 → 홈
3. `/coach/neck` 주소를 새로 고쳐도 화면이 열린다
4. 실제 웹캠으로 코칭 → 기록 저장 → 기록 화면
5. 비밀번호 재설정 메일이 도착한다

메일이 오지 않으면 Vercel 함수 로그에서 메일 발송 오류를 확인한다(코드·주소는 로그에 남지 않는다).

## 되돌리기

Vercel **Deployments**에서 이전 배포를 골라 **Instant Rollback**. DB 테이블 변경은 되돌리지 않으므로 마이그레이션이 든 배포는 따로 확인한다.

## 제약

- Supabase 무료: 1주 동안 쓰지 않으면 일시정지된다. 시연 전에 대시보드에서 상태를 확인한다. DB 500MB.
- 미리보기(Preview) 배포 주소는 `BODYGUARD_ORIGIN`과 달라 로그인이 막힌다. 확인은 Production 주소로 한다.
- 로컬 LLM·Google 로그인은 아직 연결하지 않았다.

# 로컬 환경 구축

새 개발자가 저장소를 받아 **30분 안에** 화면·API·DB를 모두 띄우고, 로그인해서 코칭과 기록 저장까지 확인하는 절차다. 위에서부터 그대로 따라 하면 된다.

2026-11-29에 macOS(Apple Silicon)에서 아래 명령을 실제로 실행해 확인했다. 확인 결과는 각 단계 끝과 [마지막 절](#확인-기록-2026-11-29)에 적었다. Linux도 같은 명령으로 동작해야 하지만 직접 확인하지 않았다. Windows는 WSL2를 권장하며 역시 확인하지 않았다.

| 단계 | 예상 시간 |
|---|---|
| 1. 도구 설치 확인 | 5분 (이미 있으면 1분) |
| 2. 저장소 받기 | 1분 |
| 3. DB 띄우기 | 2분 (이미지 처음 받을 때) |
| 4. 백엔드 설정·실행 | 5분 |
| 5. 프런트엔드 설치·실행 | 5분 (모델 약 56MB 첫 다운로드 포함) |
| 6. 계정 만들기 | 3분 |
| 7. 코칭·기록 확인 | 3분 |
| 8. 테스트 | 5분 |

---

## 1. 필요한 도구

| 도구 | 버전 | 근거 | 확인 명령 |
|---|---|---|---|
| Node.js | 24 이상 | `frontend/package.json`의 `engines.node: ">=24"` | `node --version` |
| pnpm | 12 (고정 `pnpm@12.6.0`) | `frontend/package.json`의 `packageManager` | `pnpm --version` |
| uv | 최신 (확인 0.11.3) | 백엔드 의존성·가상환경 | `uv --version` |
| Python | 3.14 | `backend/pyproject.toml`의 `requires-python = ">=3.14,<3.15"`. 없으면 uv가 받아 준다 | `uv run python --version` |
| Docker + Compose | Docker Desktop 등 | `compose.yaml`의 PostgreSQL 18 | `docker compose version` |
| Google Chrome | 데스크톱 최신 | 카메라·WebGL·Playwright `channel: 'chrome'` | — |
| 웹캠 | 노트북 내장 또는 USB | 코칭 확인용 (없으면 7단계만 건너뛴다) | — |

pnpm이 없으면 `npm install -g pnpm@12` 로 설치하거나, 아래 `pnpm` 대신 `npx pnpm@12.6.0`을 쓴다. Docker 대신 직접 설치한 PostgreSQL 18을 쓸 수도 있다([3-B](#3-b-docker-없이-postgresql-18을-직접-쓸-때)).

## 2. 저장소 받기

```bash
git clone https://github.com/HSU-OAS/bodyguard.git
cd bodyguard/bodyguard        # 개발 폴더. 이하 모든 경로는 여기 기준
```

## 3. DB 띄우기

```bash
docker compose up -d db
docker compose ps             # db가 healthy가 될 때까지 몇 초 기다린다
```

`compose.yaml`은 PostgreSQL 18을 **127.0.0.1:55439**에 띄운다. 역할·DB 이름은 `bodyguard_test`, 인증은 `trust`(로컬 전용)다.

개발용 DB를 따로 하나 만든다. 백엔드 테스트(pytest)는 `bodyguard_test` DB의 테이블을 매번 비우기 때문에, 개발 데이터를 같은 DB에 두면 테스트를 돌릴 때마다 사라진다.

```bash
docker compose exec db createdb -U bodyguard_test bodyguard_dev
```

### 3-B. Docker 없이 PostgreSQL 18을 직접 쓸 때

PostgreSQL 18 서버가 127.0.0.1에서 돌고 있다면, 같은 이름의 역할과 DB 두 개를 만들고 아래 주소의 포트만 바꾸면 된다.

```bash
createuser -h 127.0.0.1 -p 5432 -s bodyguard_test
createdb   -h 127.0.0.1 -p 5432 -U bodyguard_test bodyguard_test
createdb   -h 127.0.0.1 -p 5432 -U bodyguard_test bodyguard_dev
```

## 4. 백엔드

### 4-1. 의존성

```bash
cd backend
uv sync --locked
```

### 4-2. 환경 변수

설정은 `app/config.py`의 `Settings`가 `BODYGUARD_` 접두사 환경 변수에서만 읽는다. **앱은 `.env` 파일을 자동으로 읽지 않는다.** 변수 이름은 `backend/.env.example`에 있다.

| 변수 | 필수 | 로컬 값 | 설명 |
|---|---|---|---|
| `BODYGUARD_ENVIRONMENT` | 예 (기본값 `production`) | `development` | `development`는 Origin이 localhost·127.0.0.1·::1일 때만 기동한다. `production`은 HTTPS Origin과 메일 설정이 없으면 기동을 거부한다 |
| `BODYGUARD_ORIGIN` | 예 | `http://localhost:5173` | 브라우저 주소와 **정확히** 같아야 한다. 모든 POST의 `Origin` 헤더를 이 값과 비교한다 |
| `BODYGUARD_DATABASE_URL` | 예 | `postgresql+psycopg://bodyguard_test@127.0.0.1:55439/bodyguard_dev` | `postgresql+psycopg://`로 시작해야 한다 |
| `BODYGUARD_SECURITY_KEY` | 예 | 아래 명령으로 생성 | 43자 이상. 세션·CSRF·코드 HMAC 키 |
| `BODYGUARD_SMTP_USERNAME` | 메일 쓸 때 | Gmail 주소 | 가입·재설정·탈퇴 메일 발신자 |
| `BODYGUARD_SMTP_PASSWORD` | 메일 쓸 때 | Gmail 앱 비밀번호 | [6-A](#6-a-gmail-앱-비밀번호로-실제-가입-흐름-쓰기) |
| `BODYGUARD_DATABASE_POOLED` | 아니오 | 비움 | 운영(Neon pooler)에서만 `true` |
| `BODYGUARD_GOOGLE_CLIENT_ID` / `_SECRET` | 아니오 | 비움 | 화면에서 Google 로그인을 없앴으므로 쓰지 않는다. 둘 중 하나만 넣으면 기동을 거부한다 |

`.env.example`을 복사해 쓰고 셸에 읽어 들이는 방법이 가장 간단하다. `.env`는 `.gitignore`에 들어 있어 커밋되지 않는다.

```bash
cp .env.example .env
python3 -c "import secrets;print(secrets.token_urlsafe(48))"   # 출력값을 BODYGUARD_SECURITY_KEY에 붙인다
# .env에서 BODYGUARD_DATABASE_URL 끝의 DB 이름을 bodyguard_dev로 바꾼다
set -a; source .env; set +a                                     # 새 터미널마다 다시 실행
```

`.env`에 넣은 Gmail 앱 비밀번호와 보안 키는 절대 커밋하지 않는다.

### 4-3. 마이그레이션과 실행

```bash
uv run alembic upgrade head     # 0001_accounts … 0009_optional_profile
uv run alembic current          # 0009_optional_profile (head)
uv run uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-proxy-headers --no-access-log
```

다른 터미널에서 확인한다.

```bash
curl http://127.0.0.1:8000/api/v1/health/live     # {"status":"alive"}
curl http://127.0.0.1:8000/api/v1/health/ready    # {"status":"ready"}
```

개발 모드에서는 http://127.0.0.1:8000/docs 에서 Swagger UI를 볼 수 있다(운영에서는 꺼져 있다).

- 서버 시작 때 마이그레이션은 자동으로 돌지 않는다. 새 마이그레이션을 받으면 `alembic upgrade head`를 다시 실행한다
- 8000번 포트는 바꾸지 않는다. Vite 개발 서버가 `/api`를 `http://127.0.0.1:8000`으로 고정해 전달한다(`frontend/vite.config.ts`)
- `Invalid BODYGUARD configuration; check required variables`가 나오면 4-2의 변수를 다시 확인한다. 보안상 어떤 값이 틀렸는지는 출력하지 않는다

## 5. 프런트엔드

새 터미널에서:

```bash
cd frontend
pnpm install
pnpm dev
```

`pnpm dev`는 먼저 `scripts/prepare-assets.mjs`를 실행해 MediaPipe WASM을 `public/mediapipe/`에 복사하고, 포즈·손·얼굴 모델 다섯 개(약 56MB)를 Google 저장소에서 `public/models/`로 받는다. 처음 한 번만 받고, 둘 다 `.gitignore`에 들어 있다.

Chrome에서 **http://localhost:5173** 을 연다. `127.0.0.1:5173`으로 열면 Origin이 `BODYGUARD_ORIGIN`과 달라 로그인·가입이 403으로 막힌다. `localhost`는 HTTPS가 아니어도 카메라를 켤 수 있다.

## 6. 계정 만들기

가입은 이메일로 6자리 코드를 받아야 끝난다. **메일을 가짜로 성공시키는 개발 모드는 없다.** SMTP 변수가 비어 있으면 가입 요청이 503 `메일을 보내지 못했습니다. 다시 시도해 주세요.`로 끝나고, 비밀번호 재설정 요청도 503이다. 둘 중 하나를 고른다.

### 6-A. Gmail 앱 비밀번호로 실제 가입 흐름 쓰기

1. 메일을 보낼 Google 계정에 2단계 인증을 켠다
2. https://myaccount.google.com/apppasswords 에서 앱 비밀번호(16자)를 만든다
3. `.env`의 `BODYGUARD_SMTP_USERNAME`에 그 Gmail 주소, `BODYGUARD_SMTP_PASSWORD`에 앱 비밀번호를 넣고 `set -a; source .env; set +a` 후 백엔드를 다시 시작한다
4. http://localhost:5173/signup 에서 이메일·비밀번호(15~128자)를 넣고 **인증 코드 받기** → 받은 코드를 넣고 **인증하고 시작하기**

메일은 `smtp.gmail.com:465`(TLS)로 보낸다(`app/main.py`의 `smtp_mail`). 같은 이메일로는 가입·재발송이 시간당 5회, 같은 IP는 20회로 제한된다. 비밀번호 재설정 메일의 링크는 `BODYGUARD_ORIGIN` 기준(`http://localhost:5173/password/reset#token=…`)이다.

### 6-B. 메일 없이 로컬 DB에 바로 계정 넣기

메일 설정 없이 화면을 확인하려면 **로컬 개발 DB에만** 인증된 계정을 직접 넣는다. `backend/`에서, 4-2의 환경 변수를 읽어 둔 터미널에서 실행한다.

```bash
uv run python - <<'PY'
# 로컬 개발 DB 전용: 메일 인증 없이 확인된 이메일 계정을 하나 만든다.
import os, uuid
from datetime import UTC, datetime
from sqlalchemy import create_engine, insert
from app.db import users
from app.security import passwords

email = "dev@example.com"
password = "local-dev-password-123"   # 15~128자, 원하는 값으로 바꾼다
now = datetime.now(UTC)
with create_engine(os.environ["BODYGUARD_DATABASE_URL"]).begin() as connection:
    connection.execute(insert(users).values(
        id=str(uuid.uuid4()), email=email,
        password_hash=passwords.hash(password),
        email_verified_at=now, created_at=now,
    ))
print("created", email)
PY
```

http://localhost:5173/login 에서 이 이메일·비밀번호로 로그인한다. 운영 DB에는 절대 실행하지 않는다. 이 방법으로 만든 계정도 탈퇴·비밀번호 재설정은 메일이 필요하다.

## 7. 코칭과 기록 확인

1. 로그인하면 홈 `/start`가 열린다(6-A로 처음 가입했다면 기본 정보 화면 → **나중에 하기**)
2. 오른쪽에서 **목 옆으로 기울이기**를 누르고 아래 **목 옆으로 기울이기 시작하기**
3. 코칭 화면의 **목 옆으로 기울이기 시작하기** → Chrome 카메라 권한 허용
4. 정면을 보고 잠시 기다리면 기준이 잡히고, 머리를 옆으로 기울여 링이 다 찰 때까지 5초 유지
5. 끝나면 **기록 저장** → **저장한 기록 보기**로 `/records/<id>` 확인. **변화 보기**(`/changes`)에도 오늘 막대가 생긴다

웹캠이 없으면 이 단계는 건너뛴다. 카메라 흐름 자체는 8단계의 Playwright(가짜 카메라)로 확인한다.

## 8. 테스트

### 프런트엔드

```bash
cd frontend
pnpm test            # Vitest. 카메라·서버 없이 판정·화면 로직 검사
pnpm check           # Biome
pnpm build           # 자산 준비 + tsc --noEmit + vite build + 라이선스 고지 검사
pnpm test:e2e        # Playwright, 설치된 Chrome + 가짜 카메라, 자체 5181 포트 서버
```

Chrome이 없으면 `pnpm exec playwright install chromium`으로 받고 `playwright.config.ts`의 `channel`을 지운다. 실제 API·DB를 쓰는 브라우저 시험(계정·기록·탈퇴 등)은 `backend/README.md`의 `uv run python -m tests.run_browser …`를 따른다.

### 백엔드

pytest는 실제 PostgreSQL을 쓴다. DB 이름과 역할이 모두 `bodyguard_test`이고 호스트가 loopback인 주소만 받으며, DB가 없으면 건너뛰지 않고 실패한다. 실행할 때마다 그 DB를 마이그레이션하고 테이블을 비운다.

```bash
cd backend
BODYGUARD_TEST_DATABASE_URL='postgresql+psycopg://bodyguard_test@127.0.0.1:55439/bodyguard_test' uv run pytest -q
uv run ruff check .
uv run mypy app
```

같은 시험 DB로 pytest나 브라우저 하네스를 동시에 두 개 돌리지 않는다(advisory lock으로 두 번째 실행이 실패한다).

`tests/test_withdrawal_data_probe.py`의 한 시험은 TCP 주소(`127.0.0.1:55439`)를 일부러 거부하고 "Refusing unowned test database"로 실패한다. 이 시험까지 통과시키려면 본인이 소유한 `/private/tmp/bodyguard-auth-test.XXXXXX/socket`(권한 700)의 Unix 소켓으로 PostgreSQL 18을 띄우고 `postgresql+psycopg://bodyguard_test@/bodyguard_test?host=<그 socket 폴더>`로 실행한다. 절차는 `backend/README.md`의 검증 절에 있다.

### API 타입 다시 만들기

백엔드 API를 바꿨으면 프런트 타입을 다시 생성한다. DB·SMTP·HTTP 서버는 필요 없다.

```bash
cd frontend && pnpm gen:api
```

OpenAPI 문서만 뽑으려면(`docs/openapi.json`을 이렇게 만들었다):

```bash
cd backend
BODYGUARD_ENVIRONMENT=development BODYGUARD_ORIGIN=http://localhost:5173 \
BODYGUARD_SECURITY_KEY="$(python3 -c 'import secrets;print(secrets.token_urlsafe(48))')" \
BODYGUARD_DATABASE_URL=postgresql+psycopg://x@localhost/x \
uv run python -c "from app.main import create_app; import json; print(json.dumps(create_app().openapi(), ensure_ascii=False, indent=2))" > ../docs/openapi.json
```

앱을 만드는 데 DB 연결은 필요 없다(엔진은 첫 요청 때 연결한다).

---

## 자주 막히는 곳

| 증상 | 원인 · 해결 |
|---|---|
| 가입·로그인 버튼을 누르면 "요청을 확인할 수 없습니다" (403) | 브라우저 주소가 `BODYGUARD_ORIGIN`과 다르다. `http://localhost:5173`으로 연다 |
| 가입하면 "메일을 보내지 못했습니다" (503) | SMTP 변수가 비었거나 앱 비밀번호가 틀렸다. 6-A 또는 6-B |
| 화면이 "연결을 확인해 주세요"에서 멈춤 | 백엔드가 8000번에서 돌고 있지 않다 |
| `health/ready`가 503 | 마이그레이션을 안 했거나 DB가 PostgreSQL 18이 아니다. `alembic upgrade head` |
| `pnpm dev`가 모델 다운로드에서 실패 | `storage.googleapis.com`에 접속할 수 있어야 한다. 네트워크 확인 후 다시 실행 |
| pytest가 "Set isolated BODYGUARD_TEST_DATABASE_URL" 로 실패 | 시험 DB 주소를 넣지 않았다. 일반 개발 DB 주소는 일부러 거부한다 |
| 코칭 화면에서 "카메라나 인식을 시작하지 못했어요" | Chrome 주소창 왼쪽 아이콘에서 카메라 권한을 허용하고, 다른 앱이 카메라를 쓰고 있지 않은지 확인 |

## 확인 기록 (2026-11-29)

macOS, Node 24.20.0, pnpm 12.16.1, uv 0.11.3, Python 3.14.7, PostgreSQL 18.6에서 실행했다. Docker 데몬이 꺼져 있어서 `docker compose up -d db` 대신 같은 역할·DB 이름의 PostgreSQL 18.6 임시 클러스터(127.0.0.1)를 썼다. compose 명령 자체는 이번에 실행하지 않았다.

| 명령 | 결과 |
|---|---|
| `uv sync --locked` | 54개 패키지 확인, 변경 없음 |
| `uv run alembic upgrade head` → `alembic current` | `0009_optional_profile (head)` |
| `uvicorn app.main:create_app --factory …` (개발 모드) | `health/live` 200 `alive`, `health/ready` 200 `ready`, `/docs`·`/openapi.json` 200 |
| SMTP 없이 `POST /api/v1/auth/signup` | 503 `메일을 보내지 못했습니다. 다시 시도해 주세요.` |
| Origin 헤더 없이 POST | 403 `요청을 확인할 수 없습니다.` |
| 6-B 스크립트 → `POST /auth/login` → `GET /me` | 200, 본인 id·email |
| `POST /records/stretch` → `GET /records/stretch` | 201 저장, 목록에 1건 |
| SMTP 없이 `POST /auth/password/forgot` | 503 `메일 연결을 확인할 수 없습니다. 다시 시도해 주세요.` |
| OpenAPI 내보내기 (DB 없는 주소) | 성공, 경로 33개 |
| `pnpm build` | 성공 (약 6초). `sets-*.js` 716KB 청크 크기 경고만 있음 |
| `pnpm test` | 143개 파일, 2,308개 통과 (약 11초) |
| `uv run pytest -q` (TCP 시험 DB) | 579개 중 578개 통과, 1개 실패(`test_withdrawal_data_probe.py::test_private_sql_counts_and_server_readonly`, 약 3분). 이 시험은 아래 Unix 소켓 시험 DB에서만 통과한다 |

`pnpm dev` 화면 접속, 실제 Gmail 발송, 실제 웹캠 코칭, `pnpm test:e2e`는 이번 확인에서 실행하지 않았다.

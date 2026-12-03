# BODYGUARD 라이선스·보안 체크리스트

- 과목: 한성대학교 오픈소스 AI·SW 융합 프로젝트 (2026-2) · 팀 UHI (허윤, 이성수)
- 작성일: 2026-11-29 · 갱신: 2026-12-03 · 기준 코드: `main` 89ce6fa6 (PR #235 병합)
- 다시 확인한 것(2026-12-03): 운영 화면의 CSP, 화면의 오픈소스 고지 링크, 운영 `/licenses/` 파일, 요청 횟수 제한의 IP 처리, 의존성 취약점 검사(`pnpm audit --prod`, `uv audit --no-dev`), 로컬 LLM 연결. 그 밖의 라이선스 조회 결과는 2026-11-29 실행 값이다
- 표시: ✅ 확인함 · ⚠️ 부분 충족 또는 보완 필요 · ❌ 미충족

이 문서는 팀이 코드와 실행 결과로 확인한 항목이다. **법무 검토나 배포 승인이 아니다.** 빌드 고지 검사 스크립트도 스스로 `"distributionApproved": false`, `"fullArtifactInventoryVerified": false`를 출력한다(4절).

---

## 1. 오픈소스 구성요소 목록

### 1.1 사용자 브라우저로 배포되는 것 (프런트엔드)

버전은 `bodyguard/frontend/pnpm-lock.yaml`로 설치된 값(`pnpm list --depth 0 --json`), 라이선스는 각 `node_modules/<패키지>/package.json`의 `license` 값이다. "번들 포함"은 빌드가 만든 `dist/licenses/bundled-packages.json` 기준이다(2026-12-03 빌드, 운영 `/licenses/bundled-packages.json`과 같음).

| 구성요소 | 버전 | 라이선스 | 쓰임 | 번들 포함 | 의무 | 상태 |
|---|---|---|---|---|---|---|
| mannequin.js | 5.2.3 (저장소에 사본) | GPL-3.0 | 홈·코칭의 목각 인형(나·시범) | ✅ `sets-*.js` | 소스 제공, 라이선스 전문 동봉, 수정 내역 표시, 앱 전체 GPL-3.0 조건 배포 | ✅ 사본·전문·수정 내역: `bodyguard/frontend/src/vendor/mannequin-js/` (`LICENSE`, `MODIFICATIONS.md`) · 운영 `/licenses/mannequin-js.txt` 200(2026-12-03) · 홈 하단 "오픈소스 안내" 링크(2.3절) |
| Three.js | 0.186.1 | MIT | 3D 무대 렌더링 | ✅ | 저작권·허가 고지 | ✅ `dist/licenses/bundled-js.json`에 전문 |
| React / React DOM | 19.3.0 | MIT | 화면 | ✅ | 고지 | ✅ 위와 같음 |
| scheduler | 0.28.0 | MIT | React 내부 | ✅ | 고지 | ✅ 위와 같음 |
| React Router | 8.5.3 | MIT | 화면 이동 | ✅ | 고지 | ✅ 위와 같음 |
| Tailwind CSS | 4.3.3 | MIT | 스타일 | ✅ CSS | 고지 | ✅ `dist/licenses/tailwindcss.txt` |
| MediaPipe Tasks Vision (JS·WASM) | 1.0.1 | Apache-2.0 | 브라우저 안 자세 추정(Web Worker) | ✅ `nativeInference.worker-*.js`, `mediapipe/wasm/*` | 라이선스 전문·NOTICE 동봉, 변경 표시 | ✅ 빌드가 `dist/licenses/mediapipe.txt`에 공식 저장소(google-ai-edge/mediapipe) `LICENSE` 원문과 배포 파일 설명(워커 청크·`/mediapipe/wasm/`, 수정 없음)을 넣는다. 원문 사본: `bodyguard/frontend/src/vendor/mediapipe/LICENSE`. 빌드 고지 검사가 설치된 패키지 버전·`Apache-2.0` 표기와 파일 내용을 대조한다(`scripts/check-build-notices.ts`, 2026-12-03). npm 패키지에는 LICENSE 파일이 없고, 공식 저장소에는 NOTICE 파일이 없다(2026-12-03 GitHub API로 확인) |
| MediaPipe 포즈 모델 `pose_landmarker_lite.task` | float16/1 | Apache-2.0 (`scripts/prepare-assets.mjs` 주석·모델 출처) | 코칭 추론 모델 | ✅ `/models/` | 고지 | ✅ `dist/licenses/mediapipe.txt`에 `/models/` 파일이 MediaPipe 공식 배포본(수정 없음)임을 적는다. 무결성은 `frontend/src/pose/ownedModelAssets.ts`의 해시로 확인 |
| @react-three/fiber / drei | 9.8.1 / 10.7.8 | MIT / MIT | 개발 시제품 `Skeleton3D.tsx`만 사용 | ❌ 운영 번들 미포함 | 번들에 없으므로 배포 고지 의무 없음 | ✅ 개발 의존성으로 옮김(2026-12-03) |

`pnpm licenses list --prod --json`(2026-11-29) 결과 운영 의존성 66개: MIT 57 · Apache-2.0 5 · ISC 3 · BSD-3-Clause 1. 개발 의존성 포함 전체 187개: MIT 159 · Apache-2.0 12 · ISC 7 · MIT OR Apache-2.0 2 · BSD-2-Clause 2 · BSD-3-Clause 2 · MPL-2.0 2 · Python-2.0 1. **GPL·AGPL 계열 npm 패키지는 없다**(mannequin.js는 npm 의존성이 아니라 저장소 사본이다).

### 1.2 서버에서만 실행되는 것 (백엔드)

버전은 `bodyguard/backend/uv.lock`(`uv export --no-dev`), 라이선스는 설치된 패키지 메타데이터(`License-Expression`·`License`·분류자)다.

| 구성요소 | 버전 | 라이선스 | 쓰임 | 의무 | 상태 |
|---|---|---|---|---|---|
| FastAPI | 0.141.1 | MIT | API 서버 | 고지 | ✅ |
| Starlette | 1.7.0 | BSD-3-Clause | FastAPI 기반 | 고지 | ✅ |
| Uvicorn | 0.54.0 | BSD-3-Clause | 로컬 ASGI 서버 | 고지 | ✅ |
| Pydantic / pydantic-settings | 2.13.5 / 2.15.0 | MIT | 입력 검증·설정 | 고지 | ✅ |
| SQLAlchemy / Alembic | 2.1.1 / 1.20.0 | MIT | DB 접근·마이그레이션 | 고지 | ✅ |
| psycopg / psycopg-binary | 3.3.6 | LGPL-3.0-only | PostgreSQL 드라이버 | 수정 없이 동적 사용 시 LGPL 고지. 서버에서만 실행하고 배포하지 않음 | ✅ 수정하지 않음 |
| pwdlib / argon2-cffi | 0.3.1 / 25.1.0 | MIT | 비밀번호 해시(argon2) | 고지 | ✅ |
| aiosmtplib | 5.1.3 | MIT | 인증 메일 발송(Gmail SMTP) | 고지 | ✅ |
| email-validator | 2.3.0 | Unlicense | 이메일 형식 검사 | 없음 | ✅ |
| Authlib / joserfc | 1.9.1 / 1.8.0 | BSD-3-Clause | Google 로그인(화면에서 제거, 서버 경로는 설정 없을 때 꺼짐) | 고지 | ✅ 라이선스 · ✅ joserfc 취약점 해결(3.3절) |
| httpx2 | 2.13.1 | BSD-3-Clause | Google 토큰 요청용 HTTP 클라이언트 | 고지 | ✅ |
| cryptography | 50.0.2 | Apache-2.0 OR BSD-3-Clause | 암호 기본 기능(의존성) | 고지 | ✅ |

설치된 Python 배포판 54개를 메타데이터로 훑은 결과 AGPL·GPL(LGPL 제외) 선언은 없었다(2026-11-29, `uv run --frozen python`으로 `importlib.metadata` 조회).

### 1.3 외부 서비스 (코드 배포가 아님)

| 서비스 | 쓰임 | 확인할 조건 | 상태 |
|---|---|---|---|
| Vercel (Services) | 화면·API 호스팅, 함수 지역 sin1 | 팀 Pro 요금제 이용 조건 | ✅ `bodyguard/docs/deploy-vercel.md` |
| Neon PostgreSQL (무료, 싱가포르) | 계정·기록 저장 | 무료 한도, 백업 | ✅ 시점 복구(무료 요금제 보존 6시간) 확인: 2026-12-03 Neon 콘솔에서 같은 날 16:00(KST) 시점으로 복구한 브랜치를 만들고, 테이블 14개(앱 13개 + `alembic_version`, 마이그레이션 0010)와 테이블별 행 수가 운영 `main`과 같음을 읽기 전용 쿼리로 확인한 뒤 시험 브랜치를 지웠다. 운영 `main`은 바꾸지 않았다 |
| Gmail SMTP (팀 계정 앱 비밀번호) | 6자리 인증 코드 메일 | 발송 한도 | ✅ 비밀번호는 Vercel 환경 변수에만 |
| Tailscale Funnel | 운영 FastAPI에서 팀 노트북 LLM으로 가는 HTTPS 연결 | 이용 조건 | ✅ 토큰은 Vercel 환경 변수(Secret)에만 |

### 1.4 팀 노트북에서만 실행되는 것 (로컬 LLM)

| 구성요소 | 버전 | 라이선스 | 쓰임 | 상태 |
|---|---|---|---|---|
| Ollama | 0.40.19 | MIT | 모델 실행기(Vulkan) | ✅ 배포하지 않음. 노트북에서만 실행 |
| Gemma 4 E4B-it QAT (`gemma4:e4b-it-qat`) | — | Apache-2.0 | AI 요약·AI 코치 문장 생성 | ✅ 배포하지 않음. 외부 모델 API를 쓰지 않아 사용자 기록이 제3자 모델로 가지 않음 |

---

## 2. 라이선스 판단

### 2.1 GPL-3.0(mannequin.js)이 앱 전체에 주는 영향

- mannequin.js는 브라우저로 내려가는 JS 번들(`sets-*.js`)에 Three.js·동작 정의와 함께 묶인다. 사용자에게 JS를 전달하는 것은 "전달(convey)"에 해당하므로, **빌드된 웹 앱은 GPL-3.0 조건으로 배포**한다고 정했다(`bodyguard/THIRD_PARTY_NOTICES.md` "앱 전체의 배포 조건").
- 대응 소스: 공개 저장소(HSU-OAS/bodyguard)가 소스다. 저장소의 팀 코드는 MIT(`LICENSE`)이며, MIT는 GPL-3.0과 호환된다.
- 수정 표시: GPL-3.0 5조 a항에 맞춰 수정 4곳과 날짜를 `MODIFICATIONS.md`에 적고, 고친 줄마다 `// BODYGUARD 수정 N` 주석을 달았다.
- 서버(FastAPI)는 mannequin.js를 쓰지 않는다. 서버 코드에는 GPL 영향이 없다.

### 2.2 AGPL을 피한 이유

AGPL은 네트워크로 서비스만 해도 소스 제공 의무가 생긴다. 서버에 AGPL 구성요소를 넣으면 서버 운영 방식까지 묶이므로 쓰지 않았다. 1.1·1.2절 조회 결과 npm·Python 의존성에 AGPL 선언이 없다. 이전 Blender 아바타 시제품 작업에서도 MPFB core 에셋(CC0)과 플러그인 소스(GPL/AGPL)를 구분하고 "제3자 에셋 미확인 상태에서는 배포하지 않는다"고 정했다(`bodyguard/docs/avatar-production.md` 30행). 현재 출시판 아바타는 이 Blender 에셋이 아니라 mannequin.js다.

### 2.3 고지가 사용자에게 닿는가

| 항목 | 상태 | 근거 |
|---|---|---|
| 저장소 루트 고지 문서 | ✅ | `bodyguard/THIRD_PARTY_NOTICES.md` |
| 빌드 결과물 고지 파일 | ✅ | `dist/licenses/` — `bundled-js.json`, `bundled-packages.json`, `mannequin-js.txt`, `mediapipe.txt`, `tailwindcss.txt` |
| 빌드 고지 자동 검사 | ✅ | `frontend/scripts/check-build-notices.ts`(Vite 플러그인으로 빌드 때 실행). 2026-11-29 임시 dist에 대해 `node --experimental-strip-types scripts/check-build-notices.ts <dist>` exit 0 |
| 화면에서 고지로 가는 길 | ✅ | 홈(`/start`) 하단 "오픈소스 안내" 링크가 공개 저장소의 `bodyguard/THIRD_PARTY_NOTICES.md`를 연다(`frontend/src/pages/StageHomePage.tsx`). 빌드 결과의 `/licenses/` 파일로 바로 가는 링크는 없다 |
| MediaPipe(Apache-2.0) 고지 | ✅ | 1.1절. `dist/licenses/mediapipe.txt`에 Apache-2.0 전문과 배포 파일·모델 출처를 넣고, 고지 검사 범위를 MediaPipe 워커·wasm·모델 고지까지 넓혔다(검사 출력의 `scope`, 2026-12-03) |
| 배포물 전체 라이선스 대조 | ✅ | 2026-12-03 빌드 결과 27개 파일을 하나씩 출처와 대조했다. 앱 코드와 mannequin.js(`sets-*.js`, GPL-3.0, `mannequin-js.txt`), 번들된 npm 5개(react·react-dom·react-router·scheduler·three, MIT, `bundled-js.json`에 원문), Tailwind CSS(MIT, `tailwindcss.txt`), MediaPipe 추론 워커·`/mediapipe/` 7개·`/models/` 공식 모델 5개(Apache-2.0, `mediapipe.txt`), 고지 파일 5개, 자체 문서 `brand/README.md`. 출처를 모르는 파일은 없다. `bodyguard/docs/stage5-license-inventory-runbook.md`(2026-10)의 원문 미확인 항목 중 MediaPipe는 12-03에 고지를 넣었고, 나머지(@react-three/fiber·draco3d·maath·stats-gl·Biome·Rolldown)는 개발용으로만 설치되어 배포물에 없다 | `vite build` 결과 파일 목록, 운영 `/licenses/bundled-packages.json`(2026-12-03) |

---

## 3. 보안 체크리스트

### 3.1 인증·세션·요청 보호

| # | 항목 | 상태 | 확인 내용 | 근거 |
|---|---|---|---|---|
| S1 | 비밀번호 저장 | ✅ | argon2(pwdlib `PasswordHash.recommended()`). 평문·가역 저장 없음. 길이 8~128자 | `backend/app/security.py`, `main.py` `Credentials` |
| S2 | 계정 존재 여부 숨김 | ✅ | 없는 이메일도 더미 해시로 검증해 응답 시간을 맞추고, 실패 문구를 하나로 통일("이메일 또는 비밀번호를 확인해 주세요."). 비밀번호 재설정은 계정 유무와 무관하게 같은 202 | `main.py` `login`, `deliver_reset` |
| S3 | 이메일 인증 | ✅ | 6자리 코드(`secrets.randbelow`), 10분 유효, 가입·재전송 횟수 제한 | `security.py` `code()`, `main.py` |
| S4 | 세션 | ✅ | 서버 저장 세션, 쿠키에는 무작위 토큰만, DB에는 SHA-256 해시만. 로그인 8시간·30분 무활동 만료, 로그인 시 세션 교체, 비밀번호 변경 시 `credentials_version`으로 기존 세션 무효화 | `main.py` `new_session`, `session`, `rotate` |
| S5 | 쿠키 속성 | ✅ | 운영 응답에서 확인: `__Host-bodyguard_session=…; HttpOnly; Max-Age=600; Path=/; SameSite=lax; Secure` | 2026-11-29 `curl -D - https://bodyguard-black.vercel.app/api/v1/auth/csrf` |
| S6 | CSRF | ✅ | 모든 상태 변경 경로가 POST이고, POST마다 미들웨어가 `Origin` 헤더 일치 + `X-CSRF-Token`(세션 토큰의 HMAC, 64자, 상수 시간 비교)을 검사 | `main.py` `boundaries`, `protect`; 경로 목록 `grep -n "@app\." app/*.py` |
| S7 | 요청 횟수 제한 | ✅ | 로그인: 이메일당 10회·IP당 30회/15분. 메일(가입·재전송·재설정): 이메일당 5회·IP당 20회/1시간. PostgreSQL 행 잠금으로 원자적 집계. IP는 운영(Vercel)에서 `X-Forwarded-For`의 첫 값을 쓴다. Vercel은 이 헤더를 실제 사용자 공인 IP로 덮어쓰고 외부에서 보낸 값은 넘기지 않는다(Vercel 문서 "Request headers"). Vercel 밖(로컬·자체 서버)에서는 헤더를 믿지 않고 연결 상대 주소만 쓴다(2026-12-03) | `security.py` `client_address`, `quota`; `main.py` `peer_of`; `tests/test_client_address.py` |
| S8 | 입력 검증·오류 노출 | ✅ | Pydantic `extra="forbid"`, `strict=True`. 검증 오류에 입력값(비밀번호·코드)을 되돌려주지 않고 "입력 형식을 확인해 주세요."만 반환 | `main.py` `validation_error` |
| S9 | 본인 데이터만 접근 | ✅ | 기록·프로필·설정 조회와 삭제가 세션의 `user_id`로만 범위를 정한다. 기록 일괄 삭제는 서명된 미리보기(10분)와 확인 문자열이 필요 | `backend/app/records.py`, `profiles.py`, `withdrawal.py` |
| S10 | 회원 탈퇴 | ✅ | 메일 확인 코드 후 계정과 기록 삭제(cascade) | `backend/app/withdrawal.py` |

### 3.2 전송·헤더·비밀값·운영

| # | 항목 | 상태 | 확인 내용 | 근거 |
|---|---|---|---|---|
| S11 | HTTPS 전용 | ✅ | 운영 응답 `strict-transport-security: max-age=63072000; includeSubDomains; preload`. 운영 설정은 `https` origin이 아니면 서버가 시작되지 않음 | `curl -sI` 2026-11-29, `backend/app/config.py` |
| S12 | API 응답 헤더 | ✅ | 모든 API 응답에 `Cache-Control: no-store`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` | `main.py` `boundaries`, 운영 `curl -D -` |
| S13 | 화면(HTML) 보안 헤더·CSP | ✅ | 루트 `vercel.json` frontend `headers`: `X-Frame-Options: DENY`(클릭재킹 방지), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. CSP는 빌드가 HTML `<meta http-equiv="Content-Security-Policy">`로 넣는다: `default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; … object-src 'none'; base-uri 'self'`. 운영 화면 콘솔에서 MediaPipe의 구글 로그 전송(`odml.pa.googleapis.com`)이 이 CSP에 막힌 것을 확인했다. 메타 태그 CSP라 `frame-ancestors`는 쓸 수 없고 `X-Frame-Options`가 그 역할을 한다 | `frontend/scripts/sdk-network-policy.ts`, 2026-12-03 `curl -s https://bodyguard-black.vercel.app/login` |
| S14 | 운영에서 API 문서 비공개 | ✅ | 운영 환경에서 `/docs`, `/openapi.json` 끔 | `main.py` `FastAPI(docs_url=None …)` |
| S15 | 비밀값 보관 | ✅ | DB 주소, 세션 서명 키(32바이트 이상 강제), Gmail 앱 비밀번호는 Vercel 환경 변수에만. 설정 클래스가 `SecretStr`로 감싸고 시험 설정으로는 서버가 뜨지 않음. Neon 주소는 연동이 넣은 `DATABASE_URL`을 코드가 옮겨 쓰므로 사람이 복사하지 않음 | `config.py`, `platform_database.py`, `bodyguard/docs/deploy-vercel.md` |
| S16 | DB 접근 | ✅ | SQLAlchemy 표현식만 사용(문자열 SQL 조합 없음), 엔진 `hide_parameters=True`. pooler 연결은 `NullPool`·prepared statement 끔. 마이그레이션은 운영 빌드에서 직접 연결로 한 번만 실행하고 실패하면 배포가 멈춤 | `db_engine.py`, `build_migrate.py` |
| S17 | 준비 점검 | ✅ | 읽기 전용 트랜잭션·시간 제한(1초)으로 스키마·권한만 확인. 운영에서 2026-11-29 04:35:51 KST 배포 이후 `{"status":"ready"}` 200(그 직전 04:35:24에는 503) | `readiness.py`, `curl` |
| S18 | 로그에 좌표·비밀값 없음 | ✅ | 프런트 운영 코드에 `console.log/info/debug` 없음(`grep -rn "console\.\(log\|info\|debug\)" frontend/src`, 시험·vendor 제외 0건). 백엔드 로그는 실패 사실 2줄뿐("Password recovery delivery failed" 등). PKCE 값을 DEBUG로 찍는 Authlib 로거와 URL·헤더를 찍을 수 있는 httpx2/psycopg 로거를 끔 | `main.py` 185~189행, `readiness.py` |
| S19 | 영상·좌표 외부 전송 없음 | ✅ | `MediaRecorder`, `toDataURL`, `toBlob` 사용 없음(`grep`). 코칭 20초 동안 네트워크 요청 10건 모두 같은 출처 GET, 본문 0B. 서버 기록 입력은 8개 요약 필드만 받고 그 외 필드는 거부(`extra="forbid"`). 자세 요약은 8KB 이하 JSON이며 좌표·모르는 필드는 422로 거부 | `performance-evaluation.md` 6절, `records.py` `StretchInput`, `form_summaries.py` |
| S21 | 로컬 LLM 연결 | ✅ | LLM에는 서버가 DB에서 만든 집계 사실만 보낸다(이름·이메일·계정 ID·기록 ID·좌표·영상 없음). 운영에서 LLM 주소를 설정하면 HTTPS와 32자 이상 토큰이 있어야 서버가 시작된다. 노트북 쪽 게이트는 토큰이 맞는 `POST /api/chat`만 받는다(32KB, 분당 60회, 저장소 밖 스크립트). 계정당 시간당 30회 제한. 생성 문장은 저장하지 않는다 | `backend/app/config.py`, `backend/app/explain.py`, [LLM 설명 평가서](llm-evaluation.md) |
| S20 | 봇·과다 요청 | ✅ | 프로젝트에는 Vercel이 모든 배포에 켜 두는 DDoS 자동 완화만 있다. 사용자 규칙 0개, 봇 보호 꺼짐, 공격 모드 꺼짐이고 11-26~12-03 방화벽 설정 변경 기록이 없다. 11-29에 스크립트(`curl`)가 받은 403은 이 자동 완화의 챌린지다(방화벽 기록상 최근 30일 챌린지 210건 모두 DDoS 자동 완화). 챌린지는 브라우저가 자바스크립트를 실행해 자동으로 통과하고, 자바스크립트를 실행하지 못하는 스크립트만 막힌다(Vercel 문서). 사용자 테스트(12-02, 10명)를 포함한 최근 3일은 허용 2.8천 건, 챌린지·거부 0건 | Vercel 프로젝트 방화벽 화면·감사 기록(2026-12-03 확인), [방화벽 개념](https://vercel.com/docs/vercel-firewall/firewall-concepts), [DDoS 완화](https://vercel.com/docs/vercel-firewall/ddos-mitigation) |

### 3.3 의존성 취약점 검사

2026-12-03 검사에서 새 보안 공지가 나온 패키지를 모두 고친 버전으로 올렸다. 올린 뒤 다시 검사한 결과는 아래와 같다.

```text
$ cd bodyguard/frontend && pnpm audit --prod      # pnpm 12.6.0, 운영 의존성
No known vulnerabilities found
$ cd bodyguard/frontend && pnpm audit             # 개발·시험 도구 포함
No known vulnerabilities found
$ cd bodyguard/backend && uv audit --no-dev       # 실험 기능
Found no known vulnerabilities and no adverse project statuses in 42 packages
$ cd bodyguard/backend && uv audit                # 개발 의존성 포함
Found no known vulnerabilities and no adverse project statuses in 57 packages
```

| 패키지 | 이전 | 지금 | 공지(요약) | 고친 방법 |
|---|---|---|---|---|
| react-router | 8.4.0 | 8.5.3 | SSR 경로 목록 확장 서비스 거부(GHSA-2rq8-3rm6-2w8f), turbo-stream 프로토타입 오염(GHSA-qhgm-jj2j-75wj) | 직접 의존성 갱신 |
| cross-spawn | 7.0.6 | 7.1.2 | Windows 배치 파일 실행 시 명령 주입(GHSA-ghv9-86vm-4v8m) | `frontend/pnpm-workspace.yaml` `overrides`로 고정. 운영 번들에 없는 `@react-three/drei`·`@react-three/fiber`는 개발 의존성으로 옮김(개발 시제품 `/dev/measure`만 사용) |
| vite | 8.3.1 | 8.4.1 | 개발 서버 파일 노출·교차 출처 실행 등(6건) | 개발 의존성 갱신 |
| happy-dom | 20.14.5 | 21.0.4 | SSRF, 쿠키 범위 등(3건) | 개발 의존성 갱신 |
| vitest·@vitest/mocker | 5.0.2 | 5.1.2 | 수동 mock 등록 코드 주입 등(2건) | 개발 의존성 갱신 |
| js-yaml · source-map-js · ws | 4.x · 1.2.x · 8.x | 4.3.2 · 1.3.0 · 8.23.1 | CPU 과다 사용·서비스 거부 | `overrides`로 고정(도구의 하위 의존성) |
| joserfc | 1.7.5 | 1.8.0 | Compact JWS 크기 검사 전 메모리 할당(GHSA-9pg5-8c7x-5hfx) | `uv lock --upgrade-package joserfc` |

갱신 뒤 프런트 단위 시험 151개 파일 2,354건, 백엔드 pytest 621건, 브라우저 자세 코칭 핵심 흐름(F01~F04) 4건, 운영 빌드와 빌드 고지 검사가 모두 통과했다(2026-12-03). `pip-audit`는 설치되어 있지 않아 `uv audit`으로 대신했다.

---

## 4. 요약

| 영역 | ✅ | ⚠️ | ❌ |
|---|---|---|---|
| 라이선스 | GPL 사본·수정 내역·빌드 고지·고지 검사, MediaPipe Apache-2.0 전문 동봉(12-03), AGPL 없음, 홈의 오픈소스 안내 링크, 로컬 LLM 구성요소는 배포하지 않음, 배포물 27개 파일 출처 대조(12-03) | — | — |
| 인증·세션 | argon2, 서버 세션, `__Host-` 쿠키, CSRF, 입력 검증, 본인 범위, Vercel 실제 사용자 IP 기준 횟수 제한(12-03) | — | — |
| 전송·운영 | HTTPS+HSTS, API no-store, 비밀값 환경 변수, 마이그레이션 게이트, 준비 점검, HTML CSP(메타 태그)와 기본 보안 헤더 3종, LLM 연결 토큰 게이트, Vercel DDoS 자동 완화(브라우저 사용자 영향 없음 확인, 12-03) | — | — |
| 개인정보 | 영상·좌표 외부 전송 없음(네트워크 기록), 기록 8개 필드와 좌표 없는 자세 요약만 저장, LLM에는 집계 사실만, 로그에 좌표 없음 | — | — |
| 의존성 | 운영·개발 npm, 백엔드 모두 알려진 취약점 0건(2026-12-03 갱신 후 재검사) | — | — |

### 보완 순서(제안)

1. ~~react-router 8.5.1 이상, joserfc 1.7.6, vite 8.3.3 이상으로 갱신. 운영 번들에 없는 `@react-three/drei`·`@react-three/fiber` 의존성 정리~~ — 2026-12-03 반영(3.3절).
2. ~~MediaPipe Apache-2.0 전문과 모델 출처를 `dist/licenses/`에 추가하고, 고지 검사 범위를 넓힘~~ — 2026-12-03 반영.
3. ~~Vercel에서 `request.client.host` 값 확인. 프록시 IP라면 Vercel이 넣는 신뢰 가능한 헤더를 쓰도록 바꿈~~ — 2026-12-03 반영(S7, Vercel이 덮어쓰는 `X-Forwarded-For` 사용).
4. ~~Neon 백업·복구 시험~~ — 2026-12-03 시점 복구 확인(1.3절 Neon 행). 서비스를 이어 간다면 보존 기간(무료 6시간)을 유료 요금제나 정기 덤프로 늘린다.

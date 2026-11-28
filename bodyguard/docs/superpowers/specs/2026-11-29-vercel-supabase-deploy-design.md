# Vercel + Supabase 배포 설계 (2026-11-29)

## 왜

교수님이 자기 컴퓨터에서 직접 가입·로그인해 홈 → 코칭 → 기록 저장까지 써 볼 수 있어야 한다(사용자 결정). 수업 최종 제출물 요건 "Docker Image, Web URL, 또는 설치형 App"(1주차 OT p25) 중 Web URL을 채운다. 최종 발표 12/08~12/12(마일스톤 v1.0).

## 바꾸지 않는 것

- 서버 FastAPI, DB PostgreSQL(SQLAlchemy·Alembic), 화면 React·Vite·Three.js (TRD v1.0 5장)
- 동일 출처 HTTPS로 화면과 `/api` 제공 (TRD v1.0 11장)
- 인증·보안 미들웨어·판정 로직
- 로컬 LLM·Google 로그인은 이번 범위 밖 (LLM은 실패 시 기본 안내, TRD 9장)

## 올릴 장소 (사용자 결정 2026-11-29)

| 무엇 | 어디 |
|---|---|
| 화면(React 빌드) + FastAPI | **Vercel** (팀 유료 계정), 한 프로젝트·한 주소 |
| PostgreSQL | **Supabase** |

## 구성

```
브라우저 ── https://<프로젝트>.vercel.app
             vercel.json services
             ├─ frontend: bodyguard/frontend → pnpm build → dist   (/ 이하 전부)
             └─ backend : bodyguard/backend  → app.vercel:app      (/api/* , 경로 그대로 전달)
                                │ Supabase transaction pooler :6543 (IPv4, SSL)
                          Supabase PostgreSQL
```

- **진입점:** 기존 `create_app()`은 그대로 두고 `backend/app/vercel.py`에 `app = create_app()` 한 줄 모듈을 둔다. 시험 코드는 이 모듈을 불러오지 않는다.
- **DB 연결:** Supabase는 서버리스에 transaction pooler(6543)를 권장하고, 이 모드는 prepared statement를 지원하지 않는다. 설정 `BODYGUARD_DATABASE_POOLED=true`일 때만 SQLAlchemy `NullPool` + psycopg `prepare_threshold=None`으로 연결한다. 로컬은 지금과 같다.
- **마이그레이션:** Vercel 빌드에서 돌리지 않는다. 사용자가 Supabase 연결 주소를 git 제외 파일에 넣으면 노트북에서 `alembic upgrade head`를 session pooler(5432)로 한 번 실행한다.
- **캐시:** `/assets/*`는 1년 immutable, 모델·wasm·GLB는 1일, `index.html`은 매번 확인. API 응답은 기존 미들웨어대로 `no-store`.
- **메일:** 우선 지금 Gmail SMTP 그대로 배포해 본다. Vercel이 SMTP를 막거나 응답 뒤 보내는 비밀번호 재설정 메일이 끊기면 그때 HTTPS 메일 API 경로를 추가한다(사용자와 정함).
- **비밀값:** `BODYGUARD_SECURITY_KEY`, DB 주소, Gmail 앱 비밀번호는 Vercel 환경 변수 화면에서 사용자가 직접 넣는다. 저장소·대화에 남기지 않는다.

## 무료·요금 제약

- Supabase 무료: 1주 동안 활동이 없으면 일시정지, DB 500MB, 무료 프로젝트 2개. 발표 전 상태 확인.
- Vercel Pro: Python 함수 기본 실행 300초, 압축 해제 500MB 번들.

## 배포 후 꼭 확인할 것

1. 화면 주소 직접 진입·새로고침(`/coach/neck-side`, `/records`)이 화면을 연다
2. 가입 인증 메일과 비밀번호 재설정 메일이 실제로 도착한다
3. 로그인 횟수 제한이 실제 접속자 IP 기준으로 동작한다(Vercel `x-forwarded-for`)
4. 웹캠·모델 로딩, 코칭 → 기록 저장 → 기록 화면
5. Supabase DB가 비밀번호·SSL 없이 열리지 않는다

## 순서

1. 끊겼던 `codex/form-coach-mannequin` 전체 리뷰를 마치고 지적 사항을 고친다(공개 전 필수)
2. 그 위 `codex/vercel-deploy` 브랜치: `vercel.json`, `app/vercel.py`, pooled DB 설정, 배포 문서
3. 로컬 PostgreSQL로 pooled 설정 시험, 프런트 빌드 확인
4. push → 사용자가 Supabase 프로젝트·Vercel 프로젝트 연결·환경 변수 입력 → 마이그레이션 → 배포
5. 위 "꼭 확인할 것" 5개 → 교수님 안내문, TRD 11장·PG-27 갱신 메모

## 확인할 사람

- WBS 7.5(컨테이너·재현)는 허윤 담당. 이 설계를 공유한다.

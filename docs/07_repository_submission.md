# 형상관리 및 테스트 URL 제출 안내

확인일: 2026-12-03 · 팀: UHI · 프로젝트: BODYGUARD

## 최종 제출값 (2026-12-03)

[수업 형상관리 표](https://docs.google.com/spreadsheets/d/1rhlkvuK0nsFdw1uiZlTyhJmVGplxwAFyeO7jU1Q0w7M/edit)의 **UHI 행**에 들어 있는 값이다.

| 열 | 값 |
| --- | --- |
| 팀명 | UHI |
| Url | https://github.com/HSU-OAS/bodyguard |
| README 등록 | 등록 ([README](../README.md)를 프로젝트 계획서 구성으로 작성) |
| Test URL | https://bodyguard-black.vercel.app/ |
| AI접근 | `4.딥러닝` (사전 학습된 MediaPipe 포즈 모델) |
| 서비스유형 | Web |
| 기타 | 시연용 시험 계정. 계정 정보는 표의 UHI 행에 있다 |

운영 서비스는 데스크톱 Chrome과 웹캠으로 이용한다. 이메일로 새로 가입하거나, 시연용 시험 계정으로 로그인한다. 사용 방법은 [사용자 안내서](../bodyguard/docs/user-manual.md)에 있다.

## 저장소 구성과 제출 근거 (최종)

| 요구 항목 | 실제 저장 위치 |
| --- | --- |
| README를 Project Charter로 구성 | [README](../README.md): 문제·목적·목표와 결과·사용자·범위·기능·오픈소스·구성·마일스톤·팀 역할·라이선스 |
| 문서 | [최종 문서](../bodyguard/docs/final/) · [개발 문서](../bodyguard/docs/) · [주차별 제출 기록](./) |
| 소스 | [React 웹](../bodyguard/frontend/src/) · [FastAPI API](../bodyguard/backend/app/) |
| 기타 | [MIT 라이선스](../LICENSE) · [제3자 고지](../bodyguard/THIRD_PARTY_NOTICES.md) · [mannequin.js 수정 내역](../bodyguard/frontend/src/vendor/mannequin-js/MODIFICATIONS.md) |

---

아래는 2026-11-12 공개 검수본(GitHub Pages) 시점의 기록이다. 지금의 Test URL은 위 운영 주소이며, 검수본은 이전 아바타 시제품이다.

## 2026-11-12 당시 입력값

| 열 | 입력값 |
| --- | --- |
| Test URL | https://hsu-oas.github.io/bodyguard/ — ID: 불필요 / Password: 불필요 |
| 기타 | 웹캠·후보 아바타 검수용 시제품. 전체 서비스는 개발 중. |

## 당시 테스트 페이지 사용 방법

2026-11-12 공개 검수본 교체 후 아래 흐름으로 이용한다. ID와 Password는 필요 없다.

1. 노트북 브라우저에서 [테스트 URL](https://hsu-oas.github.io/bodyguard/)을 연다.
2. Figma 홈에서 동작을 고른 뒤 `웹캠 체험`을 누른다. 연결된 세 후보는 마우스를 올리거나 키보드로 영상을 미리 볼 수 있다.
3. 남성·여성 아바타와 전신·상반신·자세히 중 보기 범위를 고른다. 기본은 몸·머리 추종이며 손가락 상세 추적은 선택할 수 있다.
4. `웹캠 시작`을 누르고 브라우저 카메라 권한을 허용한다. 첫 실행에서는 모델 다운로드·준비를 기다려야 한다.
5. 어깨와 팔이 보이게 조정하고 천천히 움직여 추종 후보를 확인한다. 정면을 보고 `정면 맞추기`를 사용할 수 있다.
6. 끝나면 `웹캠 종료`를 누른다. BODYGUARD 로고로 홈에 돌아갈 수 있다.

홈의 인체는 정지 시안이며 검수 화면 오른쪽은 중립 자세다. 동작별 올바른 시범·잘못된 부위 판정·로그인·기록 저장을 시연하는 전체 서비스는 아니다. [배포 후 실제 확인 결과](../bodyguard/docs/review/pages-deployment-20261112/README.md) · [검수본 설명](../bodyguard/pages-preview/README.md)

## 당시 저장소 구성과 제출 근거

| 요구 항목 | 실제 저장 위치 |
| --- | --- |
| README를 Project Charter로 구성 | [README](../README.md): 문제·대상·목표·범위·현재 상태·기술·팀 역할·라이선스 |
| 문서 | [과목 산출물](./) · [개발 요구사항·설계·Story](../bodyguard/docs/) |
| 소스 | [React 웹](../bodyguard/frontend/src/) · [FastAPI API](../bodyguard/backend/app/) |
| 이미지 | [공개 검수본 접속 화면](images/public-preview-20261112.png) · [Blender 검수 이미지](../bodyguard/assets/blender/review/) |
| 기타 | [MIT 라이선스](../LICENSE) · [Blender 원본](../bodyguard/assets/blender/) · [E2E 안내](06_e2e_test_guide.md) |

기존 실행 경로를 유지하므로 `sorc`라는 이름의 복제 폴더는 만들지 않는다. 공개 검수본의 빌드 코드는 [pages-preview](../bodyguard/pages-preview/)에 있다. 검수 이미지와 모델 후보를 최종 외형이나 출시 승인 증거로 사용하지 않는다.

## 공개 교체 전 확인 결과

아래는 같은 날 교체 배포 전의 접속 확인 기록이다. 교체 후 확인은 위 외부 검증 기록에 구분해 보존한다.

| 확인 | 2026-11-12 결과 |
| --- | --- |
| 공개 저장소 비로그인 접속 | 인증 정보 없는 HTTP 요청에서 200. GitHub 저장소 정보도 `isPrivate: false` |
| 테스트 URL 접속 | 인증 정보 없는 HTTP 요청에서 200 |
| 브라우저 초기 화면 | Chrome 비로그인 새 컨텍스트에서 페이지와 JavaScript 로드, `웹캠 시작` 버튼과 보기 선택 표시. 페이지 오류·실패 요청 없음 |
| ID·Password 요구 | 공개 검수본은 로그인 입력 없이 이용. 초기 화면의 비밀번호 입력 필드 0개 |
| 실제 사람 웹캠·추종·자세 판정 | 이번 제출 점검에서는 미실행. 카메라를 시작하거나 영상을 수집하지 않음 |
| 공유표 입력 | 팀이 직접 입력하기로 함. 이번 작업에서 현재 셀 값 확인·수정 및 입력 완료 확인은 하지 않음 |

[접속 화면](images/public-preview-20261112.png)과 [브라우저 확인 결과](images/public-preview-20261112.json)를 함께 보존한다. 카메라를 시작하기 전의 대기 화면이며, 아바타 표시나 실제 추종·판정 성공을 입증하는 스크린샷이 아니다.

AI 분류의 근거는 MediaPipe 사전 학습 모델을 통한 신체 추정이다. 동작 코칭은 별도의 규칙을 사용한다. Codex 등의 개발 보조 도구 사용을 제품의 에이전트형 AI 기능으로 분류하지 않는다. 실제 동작별 정확도와 전체 출시 기준 통과는 별도 검증 대상이다.

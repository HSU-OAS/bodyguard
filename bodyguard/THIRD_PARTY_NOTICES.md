# 제3자 구성요소 고지

BODYGUARD 웹 앱이 포함하거나 사용하는 제3자 구성요소입니다. BODYGUARD 자체 코드는 저장소 루트의 MIT 라이선스를 따릅니다.

## 앱 전체의 배포 조건

앱 번들에는 GPL-3.0 구성요소(mannequin.js)가 들어 있습니다. 그래서 빌드된 앱은 **GPL-3.0 조건으로 배포**됩니다. 이 공개 저장소가 대응 소스이며, 받는 사람은 GPL-3.0에 따라 소스를 받아 고치고 다시 배포할 수 있습니다. 저장소의 BODYGUARD 코드는 MIT로 남습니다(MIT는 GPL-3.0과 호환).

## 구성요소

| 구성요소 | 버전 | 저작권자 | 라이선스 | 출처 | 비고 |
|---|---|---|---|---|---|
| mannequin.js | 5.2.3 | Pavel Boytchev | GPL-3.0 | https://github.com/boytchev/mannequin.js (npm `mannequin-js@5.2.3`) | 사본과 GPL 전문, 수정 내역: `frontend/src/vendor/mannequin-js/` (`LICENSE`, `MODIFICATIONS.md`) |
| Three.js | 0.186.x | three.js authors | MIT | https://github.com/mrdoob/three.js | npm 의존성 |
| React · React DOM | 19.3.x | Meta Platforms, Inc. and affiliates | MIT | https://github.com/facebook/react | npm 의존성 |
| React Router | 8.x | Remix Software Inc. | MIT | https://github.com/remix-run/react-router | npm 의존성 |
| MediaPipe Tasks Vision | 1.0.x | MediaPipe Authors | Apache-2.0 | https://github.com/google-ai-edge/mediapipe | Apache-2.0 전문 사본: `frontend/src/vendor/mediapipe/LICENSE`. 배포 사이트의 `/licenses/mediapipe.txt`에 함께 실음. 모델과 해시: `frontend/src/pose/ownedModelAssets.ts` |
| Tailwind CSS | 4.3.x | Tailwind Labs, Inc. | MIT | https://github.com/tailwindlabs/tailwindcss | 빌드된 CSS에 포함. 배포 사이트의 `/licenses/tailwindcss.txt`에 라이선스 전문을 실음 |

번들에 들어간 그 밖의 npm 패키지와 라이선스 전문은 배포 사이트의 `/licenses/bundled-js.json`에 빌드가 자동으로 모아 싣습니다. 서버 쪽 구성요소(FastAPI, Pydantic, Starlette, SQLAlchemy 등)는 사용자에게 배포하지 않으며, 라이선스는 [라이선스·보안 체크리스트](docs/final/license-security-checklist.md)에 정리했습니다.

빌드 결과물의 JS 고지 검사는 `frontend/scripts/check-build-notices.ts`가 맡습니다. 이 목록은 팀이 확인한 주요 항목이며 최종 법무 검토는 아닙니다.

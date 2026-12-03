# mannequin.js 수정 내역

- 원본: mannequin.js 5.2.3, Pavel Boytchev, GPL-3.0 (npm `mannequin-js@5.2.3`, https://github.com/boytchev/mannequin.js)
- 가져온 날: 2026-11-29
- 고친 날: 2026-11-29 (아래 1~4번 모두, 가져올 때 함께 고침)
- 가져온 범위: `src/`의 `bodies/ organs/ shapes/ globals.js scene.js font.js mannequin.js`. `editor/`, `importmap.js`는 가져오지 않았다.
- 라이선스 전문: 같은 폴더의 `LICENSE`(원본 패키지의 파일 그대로)

GPL-3.0 5조 a항에 따라 고친 곳과 날짜를 적는다. 고친 줄에는 `// BODYGUARD 수정 N` 주석을 달았다.

| # | 파일 | 원본 동작 | 바꾼 동작 | 이유 |
|---|---|---|---|---|
| 1 | `scene.js` | 모듈을 불러오면 `<link rel="icon">`을 `<head>`에 넣음 | 넣지 않음 | 앱 파비콘을 덮어쓰고 없는 그림을 요청함 |
| 2 | `scene.js` | 모듈을 불러오면 viewport `<meta>`(확대 금지)를 넣음 | 넣지 않음 | 앱의 viewport 설정을 바꾸고 확대를 막아 접근성을 해침 |
| 3 | `scene.js` | 모듈을 불러오면 전체 화면 WebGL 캔버스와 렌더 루프를 만듦(`initStage()`) | `stage = null`, 만들지 않음 | 앱이 자기 캔버스로 직접 렌더함. 전체 화면 캔버스가 클릭을 가로챘음 |
| 4 | `bodies/Mannequin.js` | 생성자에서 라이브러리 장면에 `scene.add(this)` | 장면이 있을 때만 추가 | 3번 때문에 장면이 없을 수 있음 |

`mannequin.d.ts`, `mannequin.test.ts`, 이 문서는 BODYGUARD가 더한 파일이다.

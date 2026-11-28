# 목각 인형 코칭 핵심 이식 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HTML 시안(목각 인형 아바타, 아바타 중심 코칭 화면, 6동작 판정, 남색 무대 홈)을 기존 React 앱으로 옮긴다. 로그인 → 홈 → 코칭 → 결과 저장 → 기록까지 로컬에서 끝까지 동작하게 한다.

**Architecture:**
- 판정은 `stretch/form/`의 순수 TypeScript다. 거울 화면 좌표 → 측정값 → 동작별 결과로 이어진다.
- 아바타는 `avatar/mannequinRig.ts`(월드 공간 회전 리그)와 `avatar/mannequinStage.ts`(무대)다. 화면 평면 각도만으로 움직인다.
- 코칭 화면은 기존 소유 자원(`createOwnedPlaybackResources`), 워커 추론(lite), 세션 엔진(`useRecordedPlayback`), 기록 저장을 그대로 쓴다.

**Tech Stack:** React 19.3 · TypeScript 6.0 · Vite 8 · Three.js 0.186 · MediaPipe Tasks Vision 1.0(워커) · mannequin.js 5.2.3(GPL-3.0, 벤더 사본) · Vitest 5 + happy-dom · Playwright · Biome 2

**Spec:** `bodyguard/docs/superpowers/specs/2026-11-29-form-coach-design.md` (v3). 시안 원본: 스크래치 `feel/`의 `avatar.js`, `app.js`, `home.js`, `index.html`, `home.html`.

**이 계획의 범위:** 설계 문서 7절의 1~5단계. 6단계(화면 디자인 완성), 7~8단계(배포), 9단계(로컬 LLM)는 이 계획이 끝난 뒤 각각 별도 계획으로 쓴다.

## Global Constraints

- 한국어만 쓴다. 진단·질환 표현을 쓰지 않는다(ADR-0008).
- 영상·관절 좌표는 브라우저 밖으로 보내지 않는다. 서버에는 기존 기록 API의 결과 요약값만 보낸다(ADR-0003). 좌표를 로그에 찍지 않는다.
- 브라우저 저장소(localStorage·IndexedDB)에 기록을 남기지 않는다.
- `posture/`, `stretch/`는 DOM·Three·MediaPipe를 import하지 않는다(ADR-0012).
- 판정 수치는 `frontend/src/posture/thresholds.ts` 한곳에 모은다.
- 새 코드에는 근거 FR 주석을 남긴다(예: `// FR-S-02 …`).
- 애매하거나 가려진 자세는 통과시키지 않는다(constitution P3).
- 커밋: 한국어 메시지, 한 커밋 한 목적, 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. 브랜치는 `codex/form-coach-mannequin`, main에 직접 푸시하지 않는다.
- 각 Task 끝: `pnpm test`, `pnpm typecheck`, `pnpm check`를 `bodyguard/frontend`에서 실행해 모두 통과한다.
- 아바타 공통 상수: 휴식 팔 각도 L = −108°, R = −72°(화면 각도, 0 = 화면 오른쪽, 반시계 +). 유지 시간 5000 ms. 기준 측정 30 프레임.

## Review Focus

1. **노트북 앞에 앉아 팔꿈치·엉덩이가 화면 밖일 때**: '나' 아바타는 숨지 않고 팔을 내린 자세로 있어야 한다. 팔이 필요한 동작은 "팔 전체가 보이게" 안내를 띄우고, 절대 good으로 판정하지 않는다. → Task 3 `measure.test.ts`, Task 4 e2e
2. **MediaPipe가 한 프레임 좌우 라벨을 뒤집어 어깨선 각도가 ±180° 근처일 때**: '350°' 같은 값이 나오지 않고 판정이 튀지 않아야 한다(래핑과 원형 평균). → Task 3 `baseline.test.ts`
3. **기준 측정 중에 사용자가 움직일 때**: 흔들리는 동안은 기준이 잡히지 않고, 기준 없이는 판정이 시작되지 않아야 한다. → Task 3 `baseline.test.ts`
4. **코칭 중 탭을 숨기거나 카메라 권한이 거부될 때**: 카메라가 꺼지고 세션이 정리되며, 중간 결과가 '완료'로 저장되지 않아야 한다. → Task 4 `FormCoachPage.test.tsx`
5. **느린 노트북에서 첫 인식이 오래 걸릴 때**: lite 모델과 기존 응답 제한 안에서 "준비 중"이 보이고 세션이 끊기지 않아야 한다. 이전에 heavy 모델로 '인식 오류'가 난 문제의 재발 방지. → Task 4(추론 설정 테스트)

---

### Task 1: mannequin.js 벤더 사본과 GPL 고지

**Files:**
- Create: `frontend/src/vendor/mannequin-js/` — 5.2.3 `src/`의 `bodies/ organs/ shapes/ globals.js scene.js font.js mannequin.js` 원본 사본(npm `mannequin-js@5.2.3`)
- Create: `frontend/src/vendor/mannequin-js/LICENSE`(GPL-3.0 전문), `MODIFICATIONS.md`, `mannequin.d.ts`
- Create: `bodyguard/THIRD_PARTY_NOTICES.md`
- Modify: `bodyguard/README.md`(라이선스 절), `frontend/biome.json`(`!**/src/vendor` 제외)
- Test: `frontend/src/vendor/mannequin-js/mannequin.test.ts`

**Interfaces:**
- Produces: `import { Male, Female } from '../vendor/mannequin-js/mannequin.js'`. 두 클래스 모두 `THREE.Group`이고, 관절 `torso neck head l_arm l_elbow l_wrist r_arm r_elbow r_wrist`가 `THREE.Object3D`이다(`mannequin.d.ts`에 선언).

- [ ] **Step 1: 실패하는 테스트**
  `// @vitest-environment happy-dom`. `new Male()`을 만든 뒤 다음을 확인한다.
  - `document.querySelectorAll('canvas').length === 0`
  - `document.head.querySelector('link[rel="icon"]') === null`
  - `male.l_arm` / `male.r_wrist` / `male.head`가 `isObject3D === true`
- [ ] **Step 2:** `pnpm vitest run src/vendor/mannequin-js` → FAIL(모듈 없음)
- [ ] **Step 3: 사본 + 수정 3곳**
  - `scene.js`: `var stage = initStage( );` → `var stage = null;`
  - `scene.js`: 파비콘 `link`·viewport `meta` 주입 블록 제거
  - `bodies/Mannequin.js`: `scene.add( this );` → `if ( scene ) scene.add( this );`
  - 각 위치에 `// BODYGUARD 수정:` 주석을 단다. `MODIFICATIONS.md`에 원본 버전·날짜·세 수정과 이유를 적는다.
- [ ] **Step 4: 고지**
  - `THIRD_PARTY_NOTICES.md`: mannequin.js(Pavel Boytchev, GPL-3.0), 버전, 출처 URL, "이 앱(번들)은 GPL-3.0 구성요소를 포함하므로 앱 전체는 GPL-3.0 조건으로 배포된다. 저장소의 우리 코드는 MIT"
  - README 라이선스 절에 같은 문장과 링크를 넣는다.
- [ ] **Step 5:** 테스트 통과, `pnpm typecheck`, `pnpm check` 통과
- [ ] **Step 6: Commit** `chore(vendor): mannequin.js 5.2.3 벤더 사본과 GPL 고지 추가`

### Task 2: 목각 인형 리그·카메라 포즈 변환·무대

**Files:**
- Create: `frontend/src/avatar/formPose.ts` (순수: 타입, `demoPose`, `cameraPose`)
- Create: `frontend/src/avatar/mannequinRig.ts`
- Create: `frontend/src/avatar/mannequinStage.ts`
- Test: `frontend/src/avatar/formPose.test.ts`, `frontend/src/avatar/mannequinRig.test.ts`

**Interfaces:**
- Produces(`formPose.ts`):
  - `type ArmPose = { upper: number; lower: number; upperZ: number; lowerZ: number }` (라디안, 화면 각도. Z는 0~0.95, 화면 쪽으로 나온 정도)
  - `type FormPose = { torso: number; head: number; riseL: number; riseR: number; armL: ArmPose; armR: ArmPose }` (L/R = 화면 쪽. head는 화면 절대 기울기)
  - `type DemoPoseInput = { torso?: number /*deg*/; head?: number /*deg*/; shrug?: number /*rad*/; armL?: number | Partial<ArmPose>; armR?: number | Partial<ArmPose> }`
  - `demoPose(p: DemoPoseInput): FormPose`. 빠진 팔은 휴식 각도(L −108°/아래팔 −114°, R −72°/−66°)로, 숫자 팔은 위·아래팔 같은 각도로 채운다.
  - `type CameraView = { tiltDeg: number; leanDeg: number; rise: { left: number; right: number } | null; points: Partial<Record<11|12|13|14|15|16, {x:number;y:number}>>; lengths: { left?: {upper:number;lower:number}; right?: {upper:number;lower:number} } | null }`
  - `cameraPose(v: CameraView): FormPose`
    - torso = leanDeg, head = torso + tiltDeg
    - riseL/R = max(0, rise) × 1.6
    - 팔 각도 = `atan2(-(b.y−a.y), b.x−a.x)`. Z = 길이가 기준의 0.92배 미만일 때 `sqrt(1−(len/full)²)`, 아니면 0. 점이 없으면 휴식 자세
- Produces(`mannequinRig.ts`): `loadMannequinRig(kind: 'male' | 'female' = 'male', height = 1.72): MannequinRig`
  - `MannequinRig = { root: THREE.Group; apply(p: FormPose): void; joints: { neck; shoulderL; shoulderR; handL; handR: THREE.Object3D } }`
  - 동작: 높이 정규화, 정면 맞춤(`atan2(across.z, across.x)`), 바닥 정렬, 0 길이·NaN 법선을 (0,1,0)으로 교체
  - 회전 규칙(시안 `loadRig`): `월드 목표 = delta · restWorld`, `local = parentWorld⁻¹ · 목표`, 부모 먼저
  - 척추 `[['torso',1]]`, 목 `[['neck',0.45],['head',1]]`, 화면 왼쪽 = 인형의 `r_*`, 오른쪽 = `l_*`
- Produces(`mannequinStage.ts`):
  - `createMannequinStage(canvas: HTMLCanvasElement, opts: { mode: 'pair' | 'single'; sway?: boolean }): MannequinStage`
  - `MannequinStage = { setMe(v: CameraView): void; setDemo(p: DemoPoseInput): void; highlight(me: Highlight, demo?: Highlight): void; setLeftCover(share: number): void; celebrate(): void; render(): void; dispose(): void }`
  - `type Highlight = { head?: Mark; shoulders?: Mark; armScreenLeft?: Mark; armScreenRight?: Mark }`, `type Mark = 'idle' | 'ok' | 'warn' | 'bad'`
  - 무대: 남색 그라데이션, 받침대, 그리드, 빛 번짐 0.55/0.35/0.96, 아바타 간격 X = 0.78(pair)·0(single), 카메라 맞춤(fov 28, 위 2.45·아래 −0.12, 왼쪽 가림 이동). 매 프레임 각도 이징 0.3
  - `renderPoseThumbnails(poses: DemoPoseInput[], size: number): Promise<HTMLCanvasElement[]>`: 텍스처 이미지가 준비될 때까지 최대 3000 ms 대기한 뒤 찍는다

- [ ] **Step 1: `formPose.test.ts` 실패 테스트**
  - `demoPose({})`: armL.upper ≈ −108°, armR.upper ≈ −72°, torso 0
  - `demoPose({ armL: -π/2 })`: upper·lower 둘 다 −90°
  - `cameraPose`: 11(400,300) → 13(395,420) → 15(392,540) 이면 armL.upper ≈ −92°
  - 길이 120인데 기준 upper 200이면 upperZ ≈ 0.8
  - 13이 없으면 armL이 휴식 각도
  - tiltDeg 20, leanDeg 10 → head = 30°, torso = 10°(라디안)
- [ ] **Step 2: `mannequinRig.test.ts` 실패 테스트** (happy-dom, WebGL 불필요)
  - `apply(demoPose({ armR: θ }))` 후 `joints.shoulderR → handR`의 월드 XY 각도가 θ ±1°. θ ∈ {−72, 0, 45, 90}
  - armL에 180−θ를 줘도 같은 결과
  - `apply(demoPose({ head: 30 }))` 후 neck→head 위쪽 벡터가 화면 왼쪽(−X)으로 기운다
  - 모든 메시 법선이 유한하고 길이 > 0
- [ ] **Step 3:** 두 테스트 FAIL 확인
- [ ] **Step 4:** `formPose.ts`, `mannequinRig.ts` 구현 → 통과
- [ ] **Step 5:** `mannequinStage.ts` 구현(시안 `avatar.js`의 무대·마커·카메라 맞춤·단일 모드·흔들림·썸네일). WebGL은 Task 4·5의 e2e 화면으로 검증한다
- [ ] **Step 6:** test / typecheck / check 통과
- [ ] **Step 7: Commit** `feat(avatar): 목각 인형 리그와 아바타 무대 추가`

### Task 3: 판정 규칙(6동작)·측정·기준

**Files:**
- Modify: `frontend/src/posture/thresholds.ts` — `FORM_THRESHOLDS` 추가
- Create: `frontend/src/stretch/form/types.ts`, `measure.ts`, `baseline.ts`, `motions.ts`, `testFrames.ts`(테스트 전용 좌표 생성기)
- Test: `frontend/src/stretch/form/measure.test.ts`, `baseline.test.ts`, `motions.test.ts`

**Interfaces:**
- Produces(`types.ts`):
  - `type FormMotionId = 'neck' | 'shrug' | 'overhead' | 'side' | 'cross' | 'clasp'`
  - `type ScreenPoint = { x: number; y: number; v: number }`
  - `type ScreenFrame = Partial<Record<0|7|8|11|12|13|14|15|16, ScreenPoint>>` (거울 화면 픽셀, y 아래)
  - `type Arm = { s; e; w: ScreenPoint; length: number; upDeg: number; elbowDeg: number }`
  - `type Measure = { w: number; neck; head: {x,y}; up: {x,y}; side: { left: {x,y}; right: {x,y} }; shoulderDeg: number; tiltDeg: number; earSpan: number; gap: { left: number; right: number }; arms: { left: Arm | null; right: Arm | null } }`
  - `type Baseline = { shoulderDeg: number; gap: { left: number; right: number }; len: { left: {upper:number;lower:number} | null; right: … | null } }`
  - `type Check = '' | 'ok' | 'warn' | 'bad'`, `type Tone = 'idle' | 'ok' | 'warn' | 'bad'`
  - `type FormResult = { good: boolean; checks: [Check, Check, Check]; values: [string, string, string]; coach: { kind: 'ok' | 'warn' | 'bad'; main: string; sub: string }; head: Tone; shoulders: Tone; arm: Tone; armSide: 'left' | 'right' | 'both'; otherArm: Tone | null; gauge?: number }`
  - `type FormStep = { id: string; label: string; demo: string }`
  - `type FormMotion = { id: FormMotionId; title: string; frame: string; tip: string; steps: FormStep[]; checks: [string, string, string]; evaluate(m: Measure, step: FormStep, b: Baseline): FormResult; returned(m: Measure, step: FormStep, b: Baseline): boolean; demo(f: number, step: FormStep): DemoPoseInput /* 타입만 import */ }`
- Produces(`measure.ts`):
  - `measure(frame: ScreenFrame, minVisibility = 0.55): Measure | null`. 0·7·8·11·12 중 하나라도 없거나 v < 0.55면 null. 팔은 13–16의 v ≥ 0.5일 때만
  - `createSmoother(k = 0.45): (f: ScreenFrame | null) => ScreenFrame | null`
  - `wrapDeg(d: number): number`
- Produces(`baseline.ts`):
  - `createBaselineCollector(frames = 30): { push(m: Measure): Baseline | null; reset(): void; progress(): number }`
  - 안정 조건: |tilt| < 8°, 보이는 팔은 upDeg ≥ 120. 흔들리면 0부터 다시 센다
  - 어깨 각도는 원형 평균, 팔 길이는 보인 프레임 평균
- Produces(`motions.ts`): `FORM_MOTIONS: Record<FormMotionId, FormMotion>`. 값·문구는 시안 `app.js`의 `MOTIONS`와 같고, 수치는 `FORM_THRESHOLDS`에서 읽는다
  - neck: TARGET 30 · MIN 18 · MAX 45 · NEUTRAL 8 · SHOULDER 6
  - shrug: TARGET 0.07 · SYM 0.045 · HEAD 10
  - overhead: UP 30 · ELBOW 150 · TRUNK 10
  - side: MIN 12 · MAX 35 · TARGET 22
  - cross: ACROSS 0.25 · 팔꿈치 −0.25…0.45 · 어깨 들림 0.05
  - clasp: 위 30 · 손 간격 0.7 · 팔꿈치 145 · 몸 8
- Produces(`testFrames.ts`): `screenFrame(p: { tilt?: number; lean?: number; shrug?: number; armL?: number /*deg 화면*/; armR?: number; hideArms?: boolean; flipLabels?: boolean }): ScreenFrame` — 어깨폭 200px 기준 생성기

- [ ] **Step 1: `measure.test.ts` 실패 테스트**
  - 정면 프레임: tiltDeg ≈ 0, shoulderDeg ≈ 0
  - `tilt: 25` → tiltDeg ≈ 25(사용자 왼쪽 +)
  - `hideArms` → `arms.left === null`, 측정값 자체는 null이 아님
  - 귀 v = 0.3 → null
  - `flipLabels` → `|wrapDeg(shoulderDeg − 180)| < 5`
- [ ] **Step 2: `baseline.test.ts` 실패 테스트**
  - 같은 정면 30번 → Baseline 반환, 29번째까지 null
  - 15번째에 tilt 20 → 다시 30번 필요
  - 어깨각이 179°와 −179°를 번갈아 → `|wrapDeg(shoulderDeg − 180)| < 2` (평균 0이 아님)
  - 팔이 안 보인 프레임만 있으면 `len.left === null`
- [ ] **Step 3: `motions.test.ts` 실패 테스트** (각 동작, 정면 기준 b로)
  - neck: tilt 25 / 왼쪽 단계 → good. tilt −25 → coach.main '반대 방향이에요'. 어깨 각 +10 → good false·checks[2] 'bad'. tilt 50 → '조금만 덜 기울여요'
  - shrug: 양쪽 rise 0.08 → good. 한쪽만 → '양쪽 어깨를 같이 올려요'. tilt 15 → '고개는 그대로 두세요'
  - overhead: armL 90°(위) / 왼팔 단계 → good. 양팔 위 → '반대쪽 팔은 내려 두세요'. hideArms → good false·'왼팔 전체가 보이게 해 주세요'
  - side: lean 20 + armR 위 / 왼쪽 단계 → good. lean −10 → '반대 방향이에요'. armR 아래 → '오른팔을 머리 위로 쭉 뻗어요'
  - cross: 왼쪽 손목이 목 중심 +0.4w, 팔꿈치 어깨 높이 → good. 손목이 같은 쪽 → good false
  - clasp: 양팔 위·손 간격 0.3w·머리 위 → good. lean 12 → '몸이 한쪽으로 기울었어요'
  - 공통: `flipLabels` 프레임에서 어떤 동작도 good이 아니고, 값 문자열에 '3'으로 시작하는 세 자리 각도(예: 350°)가 없다
  - 공통: 모든 coach 문구에 '진단', '질환', '치료'가 없다
- [ ] **Step 4:** 세 테스트 FAIL 확인
- [ ] **Step 5:** `FORM_THRESHOLDS`와 measure/baseline/motions 구현 → 통과
- [ ] **Step 6:** test / typecheck / check 통과. `stretch/form/`에 `three`·`document`·`@mediapipe` import가 없는지 확인: `grep -rn "three\|document\|@mediapipe" src/stretch/form` → 결과 없음
- [ ] **Step 7: Commit** `feat(stretch): 6가지 스트레칭 판정 규칙과 기준 측정 추가`

### Task 4: 코칭 화면(아바타 중심)·세션·기록 저장

**Files:**
- Create: `frontend/src/coach/overlay.ts` — 카메라 창 2D 안내(고스트 머리, 각도 호, 점선 팔, 높이 막대, 점선 원)
- Create: `frontend/src/coach/formPlayback.ts` — 소유 자원 묶음(시안 + `neckWorkspacePlayback.ts` 패턴)
- Create: `frontend/src/pages/FormCoachPage.tsx`, `FormCoachPage.css`
- Modify: `frontend/src/App.tsx` — `/coach/:motion` 경로(SessionGate 안, 개발 전용 가드 없음)
- Test: `frontend/src/coach/formPlayback.test.ts`, `frontend/src/pages/FormCoachPage.test.tsx`, `frontend/e2e/formcoach.spec.ts`

**Interfaces:**
- Consumes: Task 2 `createMannequinStage`, `cameraPose`; Task 3 `FORM_MOTIONS`, `measure`, `createSmoother`, `createBaselineCollector`; 기존 `createOwnedPlaybackResources`, `openCamera`/`closeCamera`, `createWorkerPoseInference`, `createVideoPoseSource`, `useRecordedPlayback`, `createCoaching`
- Produces:
  - `createFormPlayback(input: PlaybackInput, opts: { motion: FormMotionId; camera(ctx): Promise<HTMLCanvasElement>; stage(ctx): Promise<HTMLCanvasElement>; session(): …; onView(v: FormView): void }): RecordedPlayback & { align(): boolean }`
  - `FormView = { phase: 'calibrate' | 'hold' | 'return'; progress: number; result: FormResult | null; step: FormStep }`
  - 결과 분류: 기준 전이나 측정 null이면 `'unobservable'`, good이면 `'target'`, `returned` 참이면 `'returned'`/`'start'`, 그 밖은 `'moving'`
  - 추론 설정: `{ model: 'lite', face: false, hands: false }`
  - 세션 계획: `{ motionId: '<id>', version: 'form-candidate-v1', source: 'direct', steps: motion.steps.map(s => ({ id: s.id, kind: 'hold', targetMs: 5000 })), maxFrameAgeMs: 600, maxFrameGapMs: 600 }`

- [ ] **Step 1: `formPlayback.test.ts` 실패 테스트**
  - `createWorkerPoseInference`를 모의하고, 호출 설정이 `model: 'lite'`인지 확인한다(Review Focus 5)
  - 기준 전 프레임은 `'unobservable'`로 보고된다
  - 반환 객체를 `close()` 하면 카메라 dispose가 1번 호출된다
- [ ] **Step 2: `FormCoachPage.test.tsx` 실패 테스트** (`formPlayback`·`mannequinStage` 모의, 기존 `NeckCoachingRun.test.tsx` 방식)
  - `/coach/side`에서 제목 '옆구리 늘이기'가 보이고 단계 칩 '왼쪽' '오른쪽'이 있다
  - 알 수 없는 `/coach/xyz`는 홈(`/start`)으로 안내한다
  - `document.visibilityState = 'hidden'` 이벤트 → 세션 cancel 호출, '결과 저장' 버튼이 없다(Review Focus 4)
  - 완료 스냅숏이면 '시험 기록 저장' 대신 '기록 저장' 버튼이 있고, 누르면 기록 저장 후 `/records/<id>` 링크가 보인다
- [ ] **Step 3:** FAIL 확인
- [ ] **Step 4:** `overlay.ts`, `formPlayback.ts`, `FormCoachPage.tsx` 구현
  - 배치: 아바타 중심(무대 전체, 카메라 창 왼쪽 아래 26vw, 누르면 맞바꿈, 아래 안내 바 + 체크 3개, 위 단계 칩·유지 링)
  - 시작 전 덮개에 "영상은 이 브라우저 안에서만 처리되며 저장·전송되지 않습니다"
  - '검증 중 후보 판정' 작은 표기를 유지한다
- [ ] **Step 5:** 단위 테스트 통과
- [ ] **Step 6: `e2e/formcoach.spec.ts`** — 기존 e2e의 로그인·가짜 워커 방식으로
  - 로그인 → `/coach/neck` → 정면 프레임으로 기준 측정 → 왼쪽 25° 6초 → 정면 → 오른쪽 25° 6초 → 정면 → '기록 저장' → `/records/<id>`에 기록이 있다
  - 팔꿈치·엉덩이를 화면 밖으로 둔 프레임에서도 '나' 아바타 canvas의 중앙 픽셀이 배경색과 다르다(Review Focus 1)
- [ ] **Step 7:** `pnpm test:e2e e2e/formcoach.spec.ts` 통과, test / typecheck / check 통과
- [ ] **Step 8: Commit** `feat(web): 아바타 중심 스트레칭 코칭 화면과 기록 저장 연결`

### Task 5: 남색 무대 홈과 `/start` 연결

**Files:**
- Create: `frontend/src/pages/StageHomePage.tsx`, `StageHomePage.css`
- Modify: `frontend/src/App.tsx` — `/start` → `<SessionGate><StageHomePage /></SessionGate>`
- Test: `frontend/src/pages/StageHomePage.test.tsx`

**Interfaces:**
- Consumes: Task 2 `createMannequinStage({ mode: 'single', sway: true })`, `renderPoseThumbnails`; Task 3 `FORM_MOTIONS`(`demo(1, steps[0])`로 썸네일, `demo(f, steps[0])`로 미리보기)
- Produces: 홈 → `/coach/<id>` 이동

- [ ] **Step 1: 실패 테스트** (무대 모의)
  - 카드 6개가 FORM_MOTIONS 순서로 있다
  - 처음에는 CTA '동작을 선택해 주세요'(disabled)
  - '옆구리' 카드를 누르면 CTA '옆구리 늘이기 시작하기'(enabled)가 되고, 누르면 경로가 `/coach/side`
  - 메뉴: '스트레칭 기록' → `/records`, '변화 보기' → `/records`, 'AI 코치'는 '준비 중' 표시이며 이동하지 않는다
  - 인사 영역에 로그인한 사용자의 표시 이름이 있다. 연속 일수·이번 주 시간은 기존 기록 집계 API 값이고, 실패하면 숨긴다
- [ ] **Step 2:** FAIL 확인
- [ ] **Step 3:** 구현(시안 `home.html`/`home.js`: 왼쪽 메뉴 패널, 오른쪽 3열 그리드, 접기 탭, 가운데 단일 인형)
- [ ] **Step 4:** 테스트 통과
- [ ] **Step 5: 실제 앱 확인**
  - 로컬 개발 서버 + 백엔드 + 임시 DB에서 로그인 → 홈 → 카드 → 코칭 → 결과 저장 → 기록까지 직접 진행하고 화면을 캡처한다
  - 1280×760, 1512×920 두 크기에서 패널이 인형과 겹치지 않는다
- [ ] **Step 6:** test / typecheck / check / test:e2e 통과
- [ ] **Step 7: Commit** `feat(web): 목각 인형 무대 홈 화면과 동작 선택 연결`

---

## 다음 계획(이 계획 완료 후 작성)

- **화면 완성**: 로그인·가입·비밀번호·기록·계정 화면을 남색 디자인으로 맞춤
- **배포**: 한 주소 서비스(정적 화면 + API), 배포 설정, 운영 DB 마이그레이션, github.io 입구 교체. 사용자가 호스팅·DB 계정과 비밀값을 준비한다
- **로컬 LLM 보조**: "AI 코치 한마디", 집계 숫자만

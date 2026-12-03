// FR-S-01·FR-S-02 스트레칭 6동작의 화면 평면 판정과 안내 문구. 순수 계산(ADR-0012).
// 수치는 FORM_THRESHOLDS 한곳에서 읽는다. 보이지 않는 팔은 절대 통과시키지 않는다(P3).
import { FORM_THRESHOLDS as T } from '../../posture/thresholds'
import { leanDeg, riseOf } from './measure'
import type {
  Amount,
  Arm,
  Baseline,
  Check,
  FormMotion,
  FormMotionId,
  FormResult,
  FormStep,
  Measure,
  Tone,
} from './types'

const rad = (d: number) => (d * Math.PI) / 180
const lerp = (a: number, b: number, f: number) => a + (b - a) * f
const pct = (v: number) => `${Math.round(Math.max(0, v) * 100)}%`
const n0 = (v: number) => Math.abs(v).toFixed(0)
const reach = (a: Arm) => `${Math.max(0, 180 - a.upDeg).toFixed(0)}°`
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y)

type Say = { kind: 'ok' | 'warn' | 'bad'; main: string; sub: string }
const say = (kind: Say['kind'], main: string, sub: string): Say => ({ kind, main, sub })
const HOLD = say('ok', '좋아요, 그대로 유지하세요', '천천히 숨을 내쉬어요')

function result(
  good: boolean,
  checks: [Check, Check, Check],
  values: [string, string, string],
  coach: Say,
  tones: Partial<Pick<FormResult, 'head' | 'shoulders' | 'arm' | 'otherArm' | 'armSide'>>,
): FormResult {
  return {
    good,
    checks,
    values,
    coach,
    head: tones.head ?? 'idle',
    shoulders: tones.shoulders ?? 'idle',
    arm: tones.arm ?? 'idle',
    armSide: tones.armSide ?? 'both',
    otherArm: tones.otherArm ?? null,
  }
}

const SIDE_STEPS: FormStep[] = [
  { id: 'left', label: '왼쪽', demo: '왼쪽으로 기울이기' },
  { id: 'right', label: '오른쪽', demo: '오른쪽으로 기울이기' },
]
// 세트를 반복하면 id가 right-2처럼 붙는다 (sets.ts)
const sideOf = (step: FormStep): 'left' | 'right' =>
  step.id === 'right' || step.id.startsWith('right-') ? 'right' : 'left'
const otherSide = (side: 'left' | 'right'): 'left' | 'right' => (side === 'left' ? 'right' : 'left')
const armName = (side: 'left' | 'right') => (side === 'left' ? '왼팔' : '오른팔')
const armDown = (a: Arm | null) => !a || a.upDeg >= T.armDownDeg
const SEE_ARM = '한 발 뒤로 물러나 손끝까지 화면에 들어오게 해요'

const neck: FormMotion = {
  id: 'neck',
  title: '목 옆으로 기울이기',
  frame: '머리와 양쪽 어깨가 화면에 보이게 앉아 주세요.',
  tip: '머리 위 초록 구간까지 기울이고 유지하면 됩니다.',
  steps: SIDE_STEPS,
  checks: ['기울이는 방향', '기울기 정도', '어깨는 내려놓기'],
  evaluate(m, step, b) {
    const c = T.neck
    const dir = sideOf(step) === 'left' ? 1 : -1
    const tilt = m.tiltDeg * dir
    const sd = leanDeg(m, b)
    const shoulderOk = Math.abs(sd) <= c.shoulderDeg
    const wrongDir = tilt < -T.neutralDeg
    const inRange = tilt >= c.minDeg && tilt <= c.maxDeg
    const tooFar = tilt > c.maxDeg
    const moving = tilt > T.neutralDeg
    const checks: [Check, Check, Check] = [
      wrongDir ? 'bad' : moving ? 'ok' : '',
      inRange ? 'ok' : tooFar ? 'bad' : moving ? 'warn' : '',
      shoulderOk ? 'ok' : 'bad',
    ]
    const values: [string, string, string] = [
      '',
      `${Math.max(0, tilt).toFixed(0)}° / ${c.minDeg}–${c.maxDeg}°`,
      `${n0(sd)}°`,
    ]
    const shoulders: Tone = shoulderOk ? 'ok' : 'bad'
    const good = inRange && shoulderOk
    if (wrongDir)
      return result(
        good,
        checks,
        values,
        say('bad', '반대 방향이에요', `${step.label} 어깨 쪽으로 귀를 내려 주세요`),
        { head: 'bad', shoulders },
      )
    if (!shoulderOk)
      return result(
        good,
        checks,
        values,
        say('bad', '어깨가 따라 올라갔어요', '어깨는 아래로 툭 내려놓고 머리만 기울여요'),
        { head: 'warn', shoulders },
      )
    if (tooFar)
      return result(
        good,
        checks,
        values,
        say('bad', '조금만 덜 기울여요', '당기는 느낌이 편안한 정도면 충분해요'),
        { head: 'bad', shoulders },
      )
    if (inRange) return result(good, checks, values, HOLD, { head: 'ok', shoulders })
    return result(
      good,
      checks,
      values,
      say('warn', `${step.label}으로 천천히 기울여요`, '머리 위 초록 구간까지 기울여 보세요'),
      { head: moving ? 'warn' : 'idle', shoulders },
    )
  },
  returned: (m) => Math.abs(m.tiltDeg) < T.neutralDeg,
  demo: (f, step) => ({ head: (sideOf(step) === 'left' ? 1 : -1) * T.neck.targetDeg * f }),
}

const shrug: FormMotion = {
  id: 'shrug',
  title: '어깨 으쓱하기',
  frame: '머리와 양쪽 어깨가 화면에 보이게 앉아 주세요.',
  tip: '양쪽 어깨를 귀 쪽으로 함께 올리고 유지하면 됩니다.',
  steps: [
    { id: 'set1', label: '1세트', demo: '어깨를 귀 쪽으로' },
    { id: 'set2', label: '2세트', demo: '어깨를 귀 쪽으로' },
  ],
  checks: ['양쪽 어깨 올리기', '양쪽 높이 맞추기', '머리는 그대로'],
  evaluate(m, _step, b) {
    const c = T.shrug
    const r = riseOf(m, b)
    const low = Math.min(r.left, r.right)
    const high = Math.max(r.left, r.right)
    const diff = high - low
    const started = low > c.target * c.startShare
    const up = low >= c.target
    // D-18: 차이 허용과 함께 낮은 쪽이 높은 쪽의 일정 비율 이상 올라갔는지 본다(한쪽만 올린 자세 거부)
    const sym = diff <= c.symmetry && low >= high * c.balance
    const headOk = Math.abs(m.tiltDeg) <= c.headDeg
    const armsOk = armDown(m.arms.left) && armDown(m.arms.right)
    const checks: [Check, Check, Check] = [
      up ? 'ok' : started ? 'warn' : '',
      sym ? (started ? 'ok' : '') : 'bad',
      headOk ? 'ok' : 'bad',
    ]
    const values: [string, string, string] = [
      pct(low / c.target),
      diff < 0.005 ? '같음' : (diff * 100).toFixed(0),
      `${n0(m.tiltDeg)}°`,
    ]
    const head: Tone = headOk ? 'ok' : 'bad'
    const good = up && sym && headOk && armsOk
    if (!headOk)
      return result(
        good,
        checks,
        values,
        say('bad', '고개는 그대로 두세요', '머리는 정면에 두고 어깨만 올려요'),
        { head, shoulders: 'warn' },
      )
    if (!armsOk)
      return result(
        good,
        checks,
        values,
        say('bad', '팔은 옆에 내려 두세요', '팔을 벌리지 말고 어깨만 위로 올려요'),
        { head, shoulders: 'warn' },
      )
    if (!sym && started)
      return result(
        good,
        checks,
        values,
        say('bad', '양쪽 어깨를 같이 올려요', '낮은 쪽 어깨를 조금 더 올려 보세요'),
        { head, shoulders: 'bad' },
      )
    if (up && sym)
      return result(
        good,
        checks,
        values,
        say('ok', '좋아요, 그대로 유지하세요', '귀와 어깨가 가까워진 느낌을 유지해요'),
        { head, shoulders: 'ok' },
      )
    return result(
      good,
      checks,
      values,
      say('warn', '어깨를 귀 쪽으로 올려요', '점선 원까지 양쪽 어깨를 함께 올려 보세요'),
      { head, shoulders: started ? 'warn' : 'idle' },
    )
  },
  returned: (m, _s, b) => {
    const r = riseOf(m, b)
    return Math.max(r.left, r.right) < T.shrug.returned
  },
  demo: (f) => ({ shrug: 0.32 * f }),
}

const overhead: FormMotion = {
  id: 'overhead',
  title: '팔 위로 뻗기',
  frame: '한 발 물러나 머리 위로 뻗은 손까지 화면에 들어오게 해 주세요.',
  tip: '점선 팔을 따라 한쪽 팔씩 귀 옆으로 쭉 뻗고 유지하면 됩니다.',
  steps: [
    { id: 'left', label: '왼팔', demo: '왼팔 위로 뻗기' },
    { id: 'right', label: '오른팔', demo: '오른팔 위로 뻗기' },
  ],
  checks: ['팔을 위로', '팔꿈치 펴기', '반대 팔·몸통 그대로'],
  evaluate(m, step, b) {
    const c = T.overhead
    const side = sideOf(step)
    const a = m.arms[side]
    const o = m.arms[otherSide(side)]
    const trunkOk = Math.abs(leanDeg(m, b)) <= c.trunkDeg
    const otherDown = !o || o.upDeg >= c.otherDownDeg
    const shoulders: Tone = trunkOk ? 'ok' : 'bad'
    if (!a)
      return result(
        false,
        ['', '', otherDown && trunkOk ? 'ok' : 'bad'],
        ['', '', ''],
        say('warn', `${step.label} 전체가 보이게 해 주세요`, SEE_ARM),
        { shoulders, armSide: side },
      )
    const upOk = a.upDeg <= c.upDeg
    const straight = a.elbowDeg >= c.elbowDeg
    const checks: [Check, Check, Check] = [
      upOk ? 'ok' : a.upDeg < 90 ? 'warn' : '',
      straight ? 'ok' : 'warn',
      otherDown && trunkOk ? 'ok' : 'bad',
    ]
    const values: [string, string, string] = [
      `${reach(a)} / ${180 - c.upDeg}°↑`,
      `${a.elbowDeg.toFixed(0)}°`,
      '',
    ]
    const good = upOk && straight && otherDown && trunkOk
    const tones = { shoulders, armSide: side, otherArm: otherDown ? null : ('bad' as Tone) }
    if (!otherDown)
      return result(
        good,
        checks,
        values,
        say('bad', '반대쪽 팔은 내려 두세요', `지금은 ${step.label} 차례예요`),
        { ...tones, arm: 'warn' },
      )
    if (!trunkOk)
      return result(
        good,
        checks,
        values,
        say('bad', '몸이 옆으로 기울었어요', '허리를 곧게 세우고 팔만 위로 뻗어요'),
        { ...tones, arm: 'warn' },
      )
    if (upOk && !straight)
      return result(
        good,
        checks,
        values,
        say('warn', '팔꿈치를 쭉 펴 주세요', '손끝으로 천장을 민다는 느낌으로요'),
        { ...tones, arm: 'warn' },
      )
    if (upOk)
      return result(
        good,
        checks,
        values,
        say('ok', '좋아요, 그대로 유지하세요', '옆구리가 길게 늘어나는 느낌을 유지해요'),
        { ...tones, arm: 'ok' },
      )
    return result(
      good,
      checks,
      values,
      say('warn', `${step.label}을 귀 옆으로 올려요`, '점선 팔을 따라 위로 쭉 뻗어 보세요'),
      { ...tones, arm: a.upDeg < 90 ? 'warn' : 'idle' },
    )
  },
  returned: (m, step) => armDown(m.arms[sideOf(step)]),
  demo: (f, step) =>
    sideOf(step) === 'left' ? { armL: rad(-108 - 162 * f) } : { armR: rad(-72 + 162 * f) },
}

const side: FormMotion = {
  id: 'side',
  title: '옆구리 늘이기',
  frame: '한 발 물러나 머리 위로 뻗은 손까지 화면에 들어오게 해 주세요.',
  tip: '한쪽 팔을 머리 위로 뻗은 채, 반대쪽으로 몸을 천천히 기울이면 됩니다.',
  steps: SIDE_STEPS,
  checks: ['팔 위로 뻗기', '옆으로 기울이기', '반대 팔 편하게'],
  evaluate(m, step, b) {
    const c = T.side
    const toward = sideOf(step)
    const sgn = toward === 'left' ? 1 : -1
    const raised = otherSide(toward)
    const v = leanDeg(m, b) * sgn
    const a = m.arms[raised]
    const o = m.arms[toward]
    const armUp = !!a && a.upDeg <= c.armUpDeg
    const otherOk = !o || o.upDeg >= c.otherDownDeg
    const wrong = v < -5
    const inRange = v >= c.minDeg && v <= c.maxDeg
    const tooFar = v > c.maxDeg
    const checks: [Check, Check, Check] = [
      armUp ? 'ok' : a && a.upDeg < 90 ? 'warn' : '',
      wrong || tooFar ? 'bad' : inRange ? 'ok' : v > 4 ? 'warn' : '',
      otherOk ? 'ok' : 'warn',
    ]
    const values: [string, string, string] = [
      a ? reach(a) : '',
      `${Math.max(0, v).toFixed(0)}° / ${c.minDeg}–${c.maxDeg}°`,
      '',
    ]
    const good = armUp && inRange && otherOk
    const name = armName(raised)
    const arm: Tone = armUp ? 'ok' : 'warn'
    const tones = { armSide: raised, arm }
    if (!a)
      return result(good, checks, values, say('warn', `${name} 전체가 보이게 해 주세요`, SEE_ARM), {
        armSide: raised,
      })
    if (!armUp)
      return result(
        good,
        checks,
        values,
        say('warn', `${name}을 머리 위로 쭉 뻗어요`, '팔을 귀 옆에 붙인다는 느낌으로요'),
        tones,
      )
    if (wrong)
      return result(
        good,
        checks,
        values,
        say('bad', '반대 방향이에요', `${step.label}으로 몸을 기울여 주세요`),
        { ...tones, shoulders: 'bad' },
      )
    if (tooFar)
      return result(
        good,
        checks,
        values,
        say('bad', '조금만 덜 기울여요', '옆구리가 당기는 정도면 충분해요'),
        { ...tones, shoulders: 'bad' },
      )
    if (inRange)
      return result(
        good,
        checks,
        values,
        say('ok', '좋아요, 그대로 유지하세요', '옆구리가 길게 늘어나는 느낌을 유지해요'),
        { ...tones, shoulders: 'ok' },
      )
    return result(
      good,
      checks,
      values,
      say('warn', `${step.label}으로 몸을 천천히 기울여요`, '머리 위 초록 구간까지 기울여 보세요'),
      { ...tones, shoulders: v > 4 ? 'warn' : 'idle' },
    )
  },
  returned: (m, _s, b) => Math.abs(leanDeg(m, b)) < T.side.returnedDeg,
  demo: (f, step) =>
    sideOf(step) === 'left'
      ? { torso: T.side.targetDeg * f, armR: rad(-72 + 202 * f) }
      : { torso: -T.side.targetDeg * f, armL: rad(-108 - 202 * f) },
}

const acrossOf = (m: Measure, side: 'left' | 'right') => {
  const a = m.arms[side]
  if (!a) return 0
  return (side === 'left' ? a.w.x - m.neck.x : m.neck.x - a.w.x) / m.w
}

const cross: FormMotion = {
  id: 'cross',
  title: '팔 교차 어깨 늘이기',
  frame: '머리와 양쪽 어깨, 팔꿈치가 보이게 앉아 주세요.',
  tip: '한쪽 팔을 가슴 앞으로 가로질러 반대 손으로 당기면 됩니다.',
  steps: [
    { id: 'left', label: '왼팔', demo: '왼팔 가슴 앞으로' },
    { id: 'right', label: '오른팔', demo: '오른팔 가슴 앞으로' },
  ],
  checks: ['팔을 가슴 앞으로', '팔꿈치 어깨 높이', '어깨 내리기'],
  evaluate(m, step, b) {
    const c = T.cross
    const s = sideOf(step)
    const a = m.arms[s]
    const shoulderOk = riseOf(m, b)[s] <= c.shoulderRise
    const shoulders: Tone = shoulderOk ? 'ok' : 'bad'
    if (!a)
      return result(
        false,
        ['', '', shoulderOk ? 'ok' : 'bad'],
        ['', '', ''],
        say(
          'warn',
          `${step.label} 전체가 보이게 해 주세요`,
          '팔꿈치와 손목이 화면에 들어오게 해요',
        ),
        { shoulders, armSide: s },
      )
    const x = acrossOf(m, s)
    const crossed = x >= c.across
    const ey = (a.e.y - m.neck.y) / m.w
    const elbowOk = ey >= c.elbowHigh && ey <= c.elbowLow
    const checks: [Check, Check, Check] = [
      crossed ? 'ok' : x > 0 ? 'warn' : '',
      elbowOk ? 'ok' : 'warn',
      shoulderOk ? 'ok' : 'bad',
    ]
    const values: [string, string, string] = [pct(x / c.across), '', '']
    const good = crossed && elbowOk && shoulderOk
    const tones = { shoulders, armSide: s }
    if (!shoulderOk)
      return result(
        good,
        checks,
        values,
        say('bad', '어깨가 따라 올라갔어요', '어깨는 아래로 내린 채 팔만 당겨요'),
        { ...tones, arm: 'warn' },
      )
    if (crossed && elbowOk)
      return result(
        good,
        checks,
        values,
        say('ok', '좋아요, 그대로 유지하세요', '어깨 뒤쪽이 늘어나는 느낌을 유지해요'),
        { ...tones, arm: 'ok' },
      )
    if (!crossed)
      return result(
        good,
        checks,
        values,
        say(
          'warn',
          `${step.label}을 가슴 앞으로 가로질러요`,
          '반대 손으로 팔꿈치를 몸 쪽으로 당겨 보세요',
        ),
        { ...tones, arm: x > 0 ? 'warn' : 'idle' },
      )
    return result(
      good,
      checks,
      values,
      say(
        'warn',
        ey > c.elbowLow ? '팔꿈치를 어깨 높이로 올려요' : '팔꿈치를 조금 내려요',
        '팔이 바닥과 나란하게요',
      ),
      { ...tones, arm: 'warn' },
    )
  },
  returned: (m, step) => acrossOf(m, sideOf(step)) < T.cross.returned,
  demo(f, step) {
    if (sideOf(step) === 'left')
      return {
        armL: {
          upper: rad(lerp(-108, -8, f)),
          lower: rad(lerp(-114, 2, f)),
          upperZ: 0.55 * f,
          lowerZ: 0.35 * f,
        },
        armR: {
          upper: rad(lerp(-72, -96, f)),
          lower: rad(lerp(-66, 158, f)),
          upperZ: 0.3 * f,
          lowerZ: 0.6 * f,
        },
      }
    return {
      armR: {
        upper: rad(lerp(-72, -172, f)),
        lower: rad(lerp(-66, -182, f)),
        upperZ: 0.55 * f,
        lowerZ: 0.35 * f,
      },
      armL: {
        upper: rad(lerp(-108, -84, f)),
        lower: rad(lerp(-114, 22, f)),
        upperZ: 0.3 * f,
        lowerZ: 0.6 * f,
      },
    }
  },
}

const clasp: FormMotion = {
  id: 'clasp',
  title: '양손 깍지 끼고 위로 뻗기',
  frame: '한 발 물러나 머리 위로 뻗은 손까지 화면에 들어오게 해 주세요.',
  tip: '두 손을 깍지 끼고 머리 위로 쭉 뻗어 유지하면 됩니다.',
  steps: [
    { id: 'set1', label: '1세트', demo: '깍지 끼고 위로' },
    { id: 'set2', label: '2세트', demo: '깍지 끼고 위로' },
  ],
  checks: ['양팔 위로', '손 모으기', '몸 곧게'],
  evaluate(m, _step, b) {
    const c = T.clasp
    const L = m.arms.left
    const R = m.arms.right
    const tilt = leanDeg(m, b)
    const level = Math.abs(tilt) <= c.levelDeg
    const shoulders: Tone = level ? 'ok' : 'bad'
    if (!L || !R)
      return result(
        false,
        ['', '', level ? 'ok' : 'bad'],
        ['', '', `${n0(tilt)}°`],
        say('warn', '양팔 전체가 보이게 해 주세요', SEE_ARM),
        { shoulders },
      )
    const worst = Math.max(L.upDeg, R.upDeg)
    const bothUp = worst <= c.upDeg
    const together = dist(L.w, R.w) / m.w <= c.handGap
    const above = Math.max(L.w.y, R.w.y) < m.head.y - c.aboveHead * m.w
    const straight = L.elbowDeg >= c.elbowDeg && R.elbowDeg >= c.elbowDeg
    const checks: [Check, Check, Check] = [
      bothUp ? 'ok' : worst < 90 ? 'warn' : '',
      together && above ? 'ok' : bothUp ? 'warn' : '',
      level ? 'ok' : 'bad',
    ]
    const values: [string, string, string] = [
      `${Math.max(0, 180 - worst).toFixed(0)}°`,
      '',
      `${n0(tilt)}°`,
    ]
    const good = bothUp && together && above && straight && level
    if (!level)
      return result(
        good,
        checks,
        values,
        say('bad', '몸이 한쪽으로 기울었어요', '허리를 곧게 세우고 양팔을 똑같이 올려요'),
        { shoulders, arm: 'warn' },
      )
    if (good)
      return result(
        good,
        checks,
        values,
        say('ok', '좋아요, 그대로 유지하세요', '손바닥으로 천장을 민다는 느낌으로요'),
        { shoulders, arm: 'ok' },
      )
    if (!bothUp)
      return result(
        good,
        checks,
        values,
        say('warn', '양팔을 머리 위로 쭉 뻗어요', '점선을 따라 두 팔을 함께 올려 보세요'),
        { shoulders, arm: worst < 90 ? 'warn' : 'idle' },
      )
    if (!together || !above)
      return result(
        good,
        checks,
        values,
        say('warn', '두 손을 머리 위에서 모아요', '깍지를 끼고 머리 바로 위로 올려요'),
        { shoulders, arm: 'warn' },
      )
    return result(
      good,
      checks,
      values,
      say('warn', '팔꿈치를 쭉 펴 주세요', '귀 옆에서 팔을 곧게 뻗어요'),
      { shoulders, arm: 'warn' },
    )
  },
  returned: (m) => armDown(m.arms.left) && armDown(m.arms.right),
  demo: (f) => ({ armL: rad(-108 - 172 * f), armR: rad(-72 + 172 * f) }),
}

export const FORM_MOTIONS: Record<FormMotionId, FormMotion> = {
  neck,
  shrug,
  overhead,
  side,
  cross,
  clasp,
}

/** 기록에 남길 동작 ID. 기존 동작 이름 목록(catalog/motionLabels)과 같은 ID를 쓴다 */
// FR-R-03 자세 요약(사용자 요청 2026-12-02): 판정과 같은 식으로 "얼마나 도달했나"를 숫자로 낸다.
// 좌표가 아니라 각도·비율 하나다. 관절이 안 보이면 null(지어내지 않는다).
export const FORM_AMOUNT: Record<
  FormMotionId,
  (m: Measure, step: FormStep, b: Baseline) => Amount | null
> = {
  neck: (m, step) => ({
    value: Math.max(0, m.tiltDeg * (sideOf(step) === 'left' ? 1 : -1)),
    unit: '°',
    goal: T.neck.minDeg,
    label: '머리 기울기',
    limit: 70,
  }),
  shrug: (m, _step, b) => {
    const r = riseOf(m, b)
    return {
      value: Math.max(0, (Math.min(r.left, r.right) / T.shrug.target) * 100),
      unit: '%',
      goal: 100,
      label: '어깨 올린 정도',
      limit: 400,
    }
  },
  overhead: (m, step) => {
    const a = m.arms[sideOf(step)]
    return a
      ? {
          value: 180 - a.upDeg,
          unit: '°',
          goal: 180 - T.overhead.upDeg,
          label: '팔 올린 각도',
          limit: 200,
        }
      : null
  },
  side: (m, step, b) => ({
    value: Math.max(0, leanDeg(m, b) * (sideOf(step) === 'left' ? 1 : -1)),
    unit: '°',
    goal: T.side.minDeg,
    label: '옆으로 기울기',
    limit: 70,
  }),
  cross: (m, step) =>
    m.arms[sideOf(step)]
      ? {
          value: Math.max(0, (acrossOf(m, sideOf(step)) / T.cross.across) * 100),
          unit: '%',
          goal: 100,
          label: '가슴 앞으로 당긴 정도',
          limit: 400,
        }
      : null,
  clasp: (m) =>
    m.arms.left && m.arms.right
      ? {
          value: 180 - Math.max(m.arms.left.upDeg, m.arms.right.upDeg),
          unit: '°',
          goal: 180 - T.clasp.upDeg,
          label: '팔 올린 각도',
          limit: 200,
        }
      : null,
}

export const FORM_RECORD_IDS: Record<FormMotionId, string> = {
  neck: 'neck-side',
  shrug: 'shoulder-shrug',
  overhead: 'arm-overhead',
  side: 'lateral-trunk',
  cross: 'cross-body-shoulder',
  clasp: 'overhead-clasp',
}

// 사용자 요청(2026-12-02): 팔 교차 어깨 늘이기는 서비스에서 뺀다.
// 판정 코드와 기록 ID는 남겨 예전 기록의 이름·자세 요약은 그대로 보인다.
export const RETIRED_FORM_MOTIONS: readonly FormMotionId[] = ['cross']

/** 홈에서 고르고 코칭을 시작할 수 있는 동작 */
export const SELECTABLE_FORM_MOTIONS = (Object.keys(FORM_MOTIONS) as FormMotionId[]).filter(
  (id) => !RETIRED_FORM_MOTIONS.includes(id),
)

export const isFormMotionId = (id: string | undefined): id is FormMotionId =>
  !!id && (SELECTABLE_FORM_MOTIONS as readonly string[]).includes(id)

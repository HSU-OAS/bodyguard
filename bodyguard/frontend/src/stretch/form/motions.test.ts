import { describe, expect, it } from 'vitest'
import { createBaselineCollector } from './baseline'
import { measure } from './measure'
import { FORM_MOTIONS } from './motions'
import { type FrameSpec, NECK, screenFrame } from './testFrames'
import type { Baseline, FormMotionId, Measure } from './types'

const baseline = (): Baseline => {
  const c = createBaselineCollector()
  let b: Baseline | null = null
  for (let i = 0; i < 30; i++) b = c.push(measure(screenFrame()) as Measure)
  if (!b) throw new Error('no baseline')
  return b
}
const B = baseline()
const judge = (id: FormMotionId, step: number, spec: FrameSpec) => {
  const motion = FORM_MOTIONS[id]
  const m = measure(screenFrame(spec))
  if (!m) throw new Error('unmeasurable frame')
  return motion.evaluate(m, motion.steps[step], B)
}

// 각 동작의 바른 자세(첫 단계)
const GOOD: Record<FormMotionId, FrameSpec> = {
  neck: { tilt: 25 },
  shrug: { shrug: 0.08 },
  overhead: { armL: 90 },
  side: { lean: 20, armR: 90 },
  cross: { at: { 13: { x: 430, y: 430 }, 15: { x: 480, y: 425 } } },
  clasp: { armL: 75, armR: 105 },
}
const IDS = Object.keys(GOOD) as FormMotionId[]

describe('FORM_MOTIONS catalogue', () => {
  it('lists the six motions in home order', () => {
    expect(Object.keys(FORM_MOTIONS)).toEqual([
      'neck',
      'shrug',
      'overhead',
      'side',
      'cross',
      'clasp',
    ])
    expect(FORM_MOTIONS.side.title).toBe('옆구리 늘이기')
    expect(FORM_MOTIONS.side.steps.map((s) => s.label)).toEqual(['왼쪽', '오른쪽'])
  })

  it.each(IDS)('%s accepts its correct posture', (id) => {
    expect(judge(id, 0, GOOD[id]).good).toBe(true)
  })

  it.each(IDS)('%s does not accept a neutral resting posture', (id) => {
    expect(judge(id, 0, {}).good).toBe(false)
  })

  it.each(IDS)('%s keeps the same verdict when every left/right label flips', (id) => {
    const flipped = judge(id, 0, { ...GOOD[id], flipLabels: true })
    expect(flipped.good).toBe(true)
    for (const v of flipped.values) expect(v).not.toMatch(/(^|[^\d])3\d\d°/)
  })

  it.each(IDS)('%s never uses diagnosis wording', (id) => {
    const specs: FrameSpec[] = [
      GOOD[id],
      {},
      { lean: 15 },
      { tilt: -30 },
      { hideArms: true },
      { tilt: 60 },
    ]
    for (const spec of specs) {
      for (const step of [0, 1]) {
        const r = judge(id, step, spec)
        expect(`${r.coach.main} ${r.coach.sub}`).not.toMatch(/진단|질환|치료/)
      }
    }
  })

  it.each(IDS)('%s demo starts at rest and reaches a pose', (id) => {
    const m = FORM_MOTIONS[id]
    expect(m.demo(0, m.steps[0])).toBeDefined()
    expect(m.demo(1, m.steps[0])).not.toEqual(m.demo(0, m.steps[0]))
  })
})

describe('neck', () => {
  it('accepts the right side on the second step', () => {
    expect(judge('neck', 1, { tilt: -25 }).good).toBe(true)
  })
  it('flags the opposite direction', () => {
    const r = judge('neck', 0, { tilt: -25 })
    expect(r.good).toBe(false)
    expect(r.coach.main).toBe('반대 방향이에요')
    expect(r.checks[0]).toBe('bad')
  })
  it('rejects shoulders that follow the head', () => {
    const r = judge('neck', 0, { lean: 15, tilt: 25 })
    expect(r.good).toBe(false)
    expect(r.checks[2]).toBe('bad')
    expect(r.coach.main).toBe('어깨가 따라 올라갔어요')
  })
  it('asks to ease off past the range', () => {
    expect(judge('neck', 0, { tilt: 60 }).coach.main).toBe('조금만 덜 기울여요')
  })
  it('counts the head as back when near upright', () => {
    const m = FORM_MOTIONS.neck
    expect(m.returned(measure(screenFrame({ tilt: 3 })) as Measure, m.steps[0], B)).toBe(true)
    expect(m.returned(measure(screenFrame({ tilt: 20 })) as Measure, m.steps[0], B)).toBe(false)
  })
})

describe('shrug', () => {
  it('asks for both shoulders when one lags', () => {
    const r = judge('shrug', 0, { shrug: { left: 0.12, right: 0.03 } })
    expect(r.good).toBe(false)
    expect(r.coach.main).toBe('양쪽 어깨를 같이 올려요')
  })
  it('keeps the head still', () => {
    expect(judge('shrug', 0, { shrug: 0.08, tilt: 15 }).coach.main).toBe('고개는 그대로 두세요')
  })
  // D-18 (판정 실측 2026-12-02): 한쪽 어깨를 크게 올리고 반대쪽이 조금 따라 올라가면 통과하던 오통과
  it('rejects one shoulder raised high while the other only follows a little', () => {
    const r = judge('shrug', 0, { shrug: { left: 0.12, right: 0.065 } })
    expect(r.good).toBe(false)
    expect(r.coach.main).toBe('양쪽 어깨를 같이 올려요')
    expect(judge('shrug', 0, { shrug: { left: 0.065, right: 0.12 } }).good).toBe(false)
  })
  it('still accepts both shoulders raised with a small natural difference', () => {
    expect(judge('shrug', 0, { shrug: { left: 0.09, right: 0.075 } }).good).toBe(true)
    expect(judge('shrug', 0, { shrug: { left: 0.075, right: 0.09 } }).good).toBe(true)
  })
})

describe('overhead', () => {
  it('accepts the right arm on the second step', () => {
    expect(judge('overhead', 1, { armR: 90 }).good).toBe(true)
  })
  it('wants the other arm down', () => {
    const r = judge('overhead', 0, { armL: 90, armR: 90 })
    expect(r.good).toBe(false)
    expect(r.coach.main).toBe('반대쪽 팔은 내려 두세요')
  })
  it('never passes an arm it cannot see', () => {
    const r = judge('overhead', 0, { hideArms: true })
    expect(r.good).toBe(false)
    expect(r.coach.main).toBe('왼팔 전체가 보이게 해 주세요')
  })
  it('wants the elbow straight', () => {
    expect(judge('overhead', 0, { armL: { upper: 90, lower: 140 } }).coach.main).toBe(
      '팔꿈치를 쭉 펴 주세요',
    )
  })
})

describe('side', () => {
  it('accepts the right side with the left arm raised', () => {
    expect(judge('side', 1, { lean: -20, armL: 90 }).good).toBe(true)
  })
  it('flags leaning the wrong way', () => {
    expect(judge('side', 0, { lean: -10, armR: 90 }).coach.main).toBe('반대 방향이에요')
  })
  it('asks to raise the arm first', () => {
    expect(judge('side', 0, { lean: 20 }).coach.main).toBe('오른팔을 머리 위로 쭉 뻗어요')
  })
})

describe('cross', () => {
  it('rejects a wrist that stays on its own side', () => {
    const r = judge('cross', 0, { at: { 13: { x: 330, y: 430 }, 15: { x: 340, y: 425 } } })
    expect(r.good).toBe(false)
  })
  it('accepts the right arm crossing on the second step', () => {
    const r = judge('cross', 1, {
      at: { 14: { x: NECK.x - 30, y: 430 }, 16: { x: NECK.x - 80, y: 425 } },
    })
    expect(r.good).toBe(true)
  })
  it('asks to bring a low elbow up', () => {
    const r = judge('cross', 0, { at: { 13: { x: 430, y: 540 }, 15: { x: 480, y: 530 } } })
    expect(r.coach.main).toBe('팔꿈치를 어깨 높이로 올려요')
  })
})

describe('clasp', () => {
  it('wants the body level', () => {
    expect(judge('clasp', 0, { armL: 75, armR: 105, lean: 12 }).coach.main).toBe(
      '몸이 한쪽으로 기울었어요',
    )
  })
  it('wants the hands together above the head', () => {
    expect(judge('clasp', 0, { armL: 90, armR: 90 }).coach.main).toBe('두 손을 머리 위에서 모아요')
  })
})

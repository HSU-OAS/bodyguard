import { describe, expect, it } from 'vitest'
import { createFormInsights } from './insights'
import type { Amount, FormStep } from './types'

const left: FormStep = { id: 'left', label: '왼쪽', demo: '' }
const right: FormStep = { id: 'right', label: '오른쪽', demo: '' }
const deg = (value: number): Amount => ({ value, unit: '°', goal: 18, label: '머리 기울기' })
const bad = (main: string) => ({ kind: 'bad' as const, main })

describe('createFormInsights', () => {
  it('summarises peak, held average, wobble and correction time per step without coordinates', () => {
    const i = createFormInsights()
    let at = 1000
    const tick = () => {
      at += 100
      return at
    }
    const add = (step: FormStep, k: number, v: number, good: boolean, cue: string | null = null) =>
      i.add(k, step, tick(), {
        amount: deg(v),
        good,
        cue: cue ? bad(cue) : { kind: 'ok', main: '좋아요' },
      })
    add(left, 0, 10, false)
    add(left, 0, 22, true)
    add(left, 0, 24, true)
    add(left, 0, 26, true)
    add(left, 0, 30, false, '어깨가 따라 올라갔어요')
    add(left, 0, 30, false, '어깨가 따라 올라갔어요')
    i.add(0, left, tick(), 'lost')
    add(right, 1, 15, true)
    add(right, 1, 16, true)
    const s = i.summary()
    expect(s).not.toBeNull()
    expect(s?.version).toBe('form-summary-v1')
    expect(s?.steps).toEqual([
      { label: '왼쪽', unit: '°', goal: 18, peak: 30, hold_avg: 24, wobble: 1.6, hold_ms: 300 },
      { label: '오른쪽', unit: '°', goal: 18, peak: 16, hold_avg: 15.5, wobble: 0.5, hold_ms: 200 },
    ])
    expect(s?.cues).toEqual([{ text: '어깨가 따라 올라갔어요', ms: 200 }])
    expect(s?.lost_ratio).toBeCloseTo(1 / 9, 3)
    // 좌표나 관절 이름은 들어가지 않는다.
    expect(JSON.stringify(s)).not.toMatch(/"x"|"y"|landmark|points/)
  })

  it('caps gaps so a stalled camera does not inflate time, and skips unmeasurable amounts', () => {
    const i = createFormInsights()
    i.add(0, left, 0, { amount: deg(20), good: true, cue: null })
    i.add(0, left, 5000, { amount: deg(21), good: true, cue: null })
    i.add(0, left, 5100, { amount: null, good: false, cue: null })
    const s = i.summary()
    expect(s?.steps[0].hold_ms).toBeLessThanOrEqual(200)
    expect(s?.steps[0].peak).toBe(21)
  })

  it('returns null when nothing was measured and forgets everything on reset', () => {
    const i = createFormInsights()
    expect(i.summary()).toBeNull()
    i.add(0, left, 0, { amount: deg(20), good: true, cue: null })
    i.reset()
    expect(i.summary()).toBeNull()
  })
})

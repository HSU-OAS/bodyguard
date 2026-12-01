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
      // 최대는 연속 3개 값의 최소 중 가장 큰 값(26), 값이 2개뿐인 오른쪽은 작은 값(15)
      { label: '왼쪽', unit: '°', goal: 18, peak: 26, hold_avg: 24, wobble: 1.6, hold_ms: 300 },
      { label: '오른쪽', unit: '°', goal: 18, peak: 15, hold_avg: 15.5, wobble: 0.5, hold_ms: 200 },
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
    expect(s?.steps[0].peak).toBe(20)
  })

  // 사용자 보고(2026-12-02): 목 기울기 최대가 170°로 저장됐다(인식이 한 프레임 튐).
  it('ignores one-frame spikes and impossible values for the peak', () => {
    const i = createFormInsights()
    let at = 0
    const add = (value: number) => {
      at += 33
      i.add(0, left, at, {
        amount: { value, unit: '°', goal: 18, label: '머리 기울기', limit: 70 },
        good: value >= 18 && value <= 45,
        cue: null,
      })
    }
    for (const v of [10, 20, 30, 31, 32, 170, 31, 30, 95, 96, 97, 30]) add(v)
    const s = i.summary()
    expect(s?.steps[0].peak).toBe(31)
    expect(s?.steps[0].hold_avg).toBeLessThan(40)
  })

  it('returns null when nothing was measured and forgets everything on reset', () => {
    const i = createFormInsights()
    expect(i.summary()).toBeNull()
    i.add(0, left, 0, { amount: deg(20), good: true, cue: null })
    i.reset()
    expect(i.summary()).toBeNull()
  })
})

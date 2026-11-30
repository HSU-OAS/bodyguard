import { describe, expect, it } from 'vitest'
import { createBaselineCollector } from './baseline'
import { measure, wrapDeg } from './measure'
import { screenFrame } from './testFrames'
import type { Measure } from './types'

const frontal = () => measure(screenFrame()) as Measure

describe('createBaselineCollector', () => {
  it('returns a baseline only after 30 steady frames', () => {
    const c = createBaselineCollector()
    for (let i = 0; i < 29; i++) expect(c.push(frontal())).toBeNull()
    const b = c.push(frontal())
    expect(b).not.toBeNull()
    expect(b?.shoulderDeg).toBeCloseTo(0, 5)
    expect(b?.len.left?.upper).toBeCloseTo(120, 3)
    expect(b?.len.left?.lower).toBeCloseTo(110, 3)
  })

  it('starts counting again when the user moves', () => {
    const c = createBaselineCollector()
    for (let i = 0; i < 15; i++) c.push(frontal())
    expect(c.progress()).toBeCloseTo(0.5, 5)
    expect(c.push(measure(screenFrame({ tilt: 20 })) as Measure)).toBeNull()
    expect(c.progress()).toBe(0)
    for (let i = 0; i < 29; i++) expect(c.push(frontal())).toBeNull()
    expect(c.push(frontal())).not.toBeNull()
  })

  it('does not count frames with an arm raised', () => {
    const c = createBaselineCollector()
    for (let i = 0; i < 40; i++)
      expect(c.push(measure(screenFrame({ armL: 90 })) as Measure)).toBeNull()
  })

  it('averages the shoulder angle around the circle near ±180°', () => {
    const c = createBaselineCollector()
    let b = null
    for (let i = 0; i < 30; i++) {
      b = c.push({ ...frontal(), shoulderDeg: i % 2 ? 179 : -179 })
    }
    expect(Math.abs(wrapDeg((b?.shoulderDeg ?? 0) - 180))).toBeLessThan(2)
  })

  it('leaves arm lengths empty when no arm was seen', () => {
    const c = createBaselineCollector()
    let b = null
    for (let i = 0; i < 30; i++) b = c.push(measure(screenFrame({ hideArms: true })) as Measure)
    expect(b).not.toBeNull()
    expect(b?.len.left).toBeNull()
    expect(b?.len.right).toBeNull()
  })

  it('reset clears progress', () => {
    const c = createBaselineCollector()
    for (let i = 0; i < 10; i++) c.push(frontal())
    c.reset()
    expect(c.progress()).toBe(0)
  })
})

describe('기준 맞추기가 안 되는 이유', () => {
  it('세는 중이면 steady, 고개가 기울면 head, 팔을 들면 arms', () => {
    const c = createBaselineCollector()
    expect(c.blocker()).toBe('none')
    c.push(frontal())
    expect(c.blocker()).toBe('none')
    c.push(measure(screenFrame({ tilt: 20 })) as Measure)
    expect(c.blocker()).toBe('head')
    c.push(measure(screenFrame({ armL: 90 })) as Measure)
    expect(c.blocker()).toBe('arms')
    c.push(frontal())
    expect(c.blocker()).toBe('none')
  })
})

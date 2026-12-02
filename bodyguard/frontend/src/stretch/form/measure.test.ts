import { describe, expect, it } from 'vitest'
import { createSmoother, measure, wrapDeg } from './measure'
import { screenFrame } from './testFrames'

describe('measure', () => {
  it('reads a level, upright frontal frame', () => {
    const m = measure(screenFrame())
    expect(m).not.toBeNull()
    expect(m?.tiltDeg).toBeCloseTo(0, 5)
    expect(m?.shoulderDeg).toBeCloseTo(0, 5)
    expect(m?.w).toBeCloseTo(200, 5)
  })

  it('reports a tilt toward the user left as positive', () => {
    expect(measure(screenFrame({ tilt: 25 }))?.tiltDeg).toBeCloseTo(25, 5)
    expect(measure(screenFrame({ tilt: -25 }))?.tiltDeg).toBeCloseTo(-25, 5)
  })

  it('measures neck tilt relative to the shoulder line', () => {
    const m = measure(screenFrame({ lean: 10, tilt: 20 }))
    expect(m?.shoulderDeg).toBeCloseTo(10, 5)
    expect(m?.tiltDeg).toBeCloseTo(20, 5)
  })

  it('keeps measuring when the arms are off-frame, with no arm data', () => {
    const m = measure(screenFrame({ hideArms: true }))
    expect(m).not.toBeNull()
    expect(m?.arms.left).toBeNull()
    expect(m?.arms.right).toBeNull()
  })

  it('drops an arm whose wrist is faint instead of guessing', () => {
    const m = measure(screenFrame({ faint: [15] }))
    expect(m?.arms.left).toBeNull()
    expect(m?.arms.right).not.toBeNull()
  })

  it('keeps faint arm points out of the measured points', () => {
    // MediaPipe는 화면 밖 관절도 낮은 가시성으로 지어낸 위치를 준다. 아바타가 그 점을 따라가면 안 된다.
    const m = measure(screenFrame({ faint: [13, 15] }))
    expect(m?.points[13]).toBeUndefined()
    expect(m?.points[15]).toBeUndefined()
    expect(m?.points[14]).toBeDefined()
  })

  it('refuses a frame whose ear is barely visible', () => {
    expect(measure(screenFrame({ faint: [7] }))).toBeNull()
  })

  it('reads arm elevation against the body up direction', () => {
    const m = measure(screenFrame({ armL: 90 }))
    expect(m?.arms.left?.upDeg).toBeCloseTo(0, 3)
    expect(m?.arms.left?.elbowDeg).toBeCloseTo(180, 3)
    expect(m?.arms.right?.upDeg).toBeGreaterThan(150)
  })

  it('undoes a frame where every left/right label is flipped', () => {
    const plain = measure(screenFrame({ tilt: 20, armL: 90 }))
    const flipped = measure(screenFrame({ tilt: 20, armL: 90, flipLabels: true }))
    expect(Math.abs(wrapDeg(flipped?.shoulderDeg ?? 999))).toBeLessThan(5)
    expect(flipped?.tiltDeg).toBeCloseTo(plain?.tiltDeg ?? 0, 5)
    expect(flipped?.arms.left?.upDeg).toBeCloseTo(plain?.arms.left?.upDeg ?? 0, 5)
  })
})

describe('wrapDeg', () => {
  it('folds any angle into [−180, 180)', () => {
    expect(wrapDeg(350)).toBe(-10)
    expect(wrapDeg(-190)).toBe(170)
    expect(wrapDeg(180)).toBe(-180)
  })
})

describe('createSmoother', () => {
  // NFR-01 실측(2026-12-02): 프레임이 2배로 늘어도 같은 시간에 같은 만큼만 따라간다.
  it('follows by elapsed time, so 30fps smooths like the 15fps it was tuned at', () => {
    const at15 = createSmoother()
    at15(screenFrame(), 0)
    const a = at15(screenFrame({ lean: 10 }), 1000 / 15)
    const at30 = createSmoother()
    at30(screenFrame(), 0)
    at30(screenFrame({ lean: 10 }), 1000 / 30)
    const b = at30(screenFrame({ lean: 10 }), 1000 / 15)
    expect(b?.[11]?.x).toBeCloseTo(a?.[11]?.x ?? Number.NaN, 6)
    expect(b?.[11]?.y).toBeCloseTo(a?.[11]?.y ?? Number.NaN, 6)
  })
  it('moves part of the way toward each new frame', () => {
    const smooth = createSmoother(0.5)
    smooth(screenFrame())
    const out = smooth(screenFrame({ lean: 10 }))
    const raw = screenFrame({ lean: 10 })
    const first = screenFrame()
    expect(out?.[11]?.y).toBeCloseTo(((first[11]?.y ?? 0) + (raw[11]?.y ?? 0)) / 2, 5)
  })

  it('forgets arm points that disappear', () => {
    const smooth = createSmoother()
    smooth(screenFrame())
    expect(smooth(screenFrame({ hideArms: true }))?.[13]).toBeUndefined()
  })

  it('starts over after a lost frame', () => {
    const smooth = createSmoother(0.5)
    smooth(screenFrame())
    expect(smooth(null)).toBeNull()
    expect(smooth(screenFrame({ lean: 10 }))?.[11]?.y).toBeCloseTo(
      screenFrame({ lean: 10 })[11]?.y ?? 0,
      5,
    )
  })
})

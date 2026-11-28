import { describe, expect, it } from 'vitest'
import { createBaselineCollector } from '../stretch/form/baseline'
import { measure } from '../stretch/form/measure'
import { FORM_MOTIONS } from '../stretch/form/motions'
import { type FrameSpec, screenFrame } from '../stretch/form/testFrames'
import type { Baseline, FormMotionId, Measure } from '../stretch/form/types'
import { drawOverlay } from './overlay'

/** 호출만 세는 2D 컨텍스트. 좌표가 유한한지도 확인한다 */
function recorder() {
  const calls: string[] = []
  const bad: string[] = []
  const ctx = new Proxy(
    {},
    {
      get:
        (_t, key: string) =>
        (...args: unknown[]) => {
          calls.push(key)
          if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) bad.push(key)
        },
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D
  return { ctx, calls, bad }
}
const B = (() => {
  const c = createBaselineCollector()
  let b: Baseline | null = null
  for (let i = 0; i < 30; i++) b = c.push(measure(screenFrame()) as Measure)
  return b as Baseline
})()
const POSES: FrameSpec[] = [
  {},
  { tilt: 25 },
  { lean: 20, armR: 90 },
  { hideArms: true },
  { shrug: 0.08 },
]

describe('drawOverlay', () => {
  it.each(Object.keys(FORM_MOTIONS) as FormMotionId[])(
    'draws %s guides with finite geometry',
    (id) => {
      const motion = FORM_MOTIONS[id]
      for (const spec of POSES)
        for (const step of motion.steps)
          for (const guide of [true, false]) {
            const m = measure(screenFrame(spec)) as Measure
            const { ctx, calls, bad } = recorder()
            drawOverlay(ctx, {
              m,
              b: B,
              motion,
              step,
              result: motion.evaluate(m, step, B),
              guide,
              now: 1000,
            })
            expect(calls).toContain('stroke')
            expect(bad).toEqual([])
          }
    },
  )

  it('shows the target ghost only while guiding', () => {
    const motion = FORM_MOTIONS.neck
    const m = measure(screenFrame()) as Measure
    const r = motion.evaluate(m, motion.steps[0], B)
    const on = recorder()
    const off = recorder()
    drawOverlay(on.ctx, { m, b: B, motion, step: motion.steps[0], result: r, guide: true, now: 0 })
    drawOverlay(off.ctx, {
      m,
      b: B,
      motion,
      step: motion.steps[0],
      result: r,
      guide: false,
      now: 0,
    })
    expect(on.calls.filter((c) => c === 'setLineDash').length).toBeGreaterThan(
      off.calls.filter((c) => c === 'setLineDash').length,
    )
  })
})

import { describe, expect, it } from 'vitest'
import { type CameraView, cameraPose, demoPose } from './formPose'

const deg = (r: number) => (r * 180) / Math.PI
const view = (over: Partial<CameraView> = {}): CameraView => ({
  tiltDeg: 0,
  leanDeg: 0,
  rise: null,
  points: {},
  lengths: null,
  ...over,
})

describe('demoPose', () => {
  it('fills missing arms with the relaxed rest angles', () => {
    const p = demoPose({})
    expect(deg(p.armL.upper)).toBeCloseTo(-108, 5)
    expect(deg(p.armL.lower)).toBeCloseTo(-114, 5)
    expect(deg(p.armR.upper)).toBeCloseTo(-72, 5)
    expect(deg(p.armR.lower)).toBeCloseTo(-66, 5)
    expect(p.torso).toBe(0)
  })

  it('uses one number for both arm segments', () => {
    const p = demoPose({ armL: -Math.PI / 2 })
    expect(deg(p.armL.upper)).toBeCloseTo(-90, 5)
    expect(deg(p.armL.lower)).toBeCloseTo(-90, 5)
    expect(p.armL.upperZ).toBe(0)
  })

  it('turns degrees for torso and head into radians, shrug into both shoulders', () => {
    const p = demoPose({ torso: 22, head: 30, shrug: 0.32 })
    expect(deg(p.torso)).toBeCloseTo(22, 5)
    expect(deg(p.head)).toBeCloseTo(30, 5)
    expect(p.riseL).toBe(0.32)
    expect(p.riseR).toBe(0.32)
  })
})

describe('cameraPose', () => {
  const arm = { 11: { x: 400, y: 300 }, 13: { x: 395, y: 420 }, 15: { x: 392, y: 540 } }

  it('reads the screen angle of each arm segment from y-down camera points', () => {
    const p = cameraPose(view({ points: arm }))
    expect(deg(p.armL.upper)).toBeCloseTo(-92.4, 0)
  })

  it('estimates how far a shortened segment points toward the viewer', () => {
    const p = cameraPose(view({ points: arm, lengths: { left: { upper: 200, lower: 120 } } }))
    // upper looks 120.1 long against 200 calibrated → z = sqrt(1 − 0.6²) ≈ 0.8
    expect(p.armL.upperZ).toBeCloseTo(0.8, 2)
    expect(p.armL.lowerZ).toBe(0)
  })

  it('keeps the rest arm when the elbow is not visible', () => {
    const p = cameraPose(view({ points: { 11: arm[11], 15: arm[15] } }))
    expect(deg(p.armL.upper)).toBeCloseTo(-108, 5)
    expect(deg(p.armR.upper)).toBeCloseTo(-72, 5)
  })

  it('places the head at the torso lean plus the neck tilt', () => {
    const p = cameraPose(view({ tiltDeg: 20, leanDeg: 10 }))
    expect(deg(p.torso)).toBeCloseTo(10, 5)
    expect(deg(p.head)).toBeCloseTo(30, 5)
  })

  it('lifts shoulders only upward, scaled by 1.6', () => {
    const p = cameraPose(view({ rise: { left: 0.1, right: -0.2 } }))
    expect(p.riseL).toBeCloseTo(0.16, 5)
    expect(p.riseR).toBe(0)
  })
})

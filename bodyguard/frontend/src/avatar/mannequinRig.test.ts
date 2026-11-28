// @vitest-environment happy-dom
import { Mesh, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { demoPose } from './formPose'
import { loadMannequinRig } from './mannequinRig'

const rad = (d: number) => (d * Math.PI) / 180
const screenAngle = (from: Vector3, to: Vector3) =>
  (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180
const world = (o: { getWorldPosition(v: Vector3): Vector3 }) => o.getWorldPosition(new Vector3())

describe('loadMannequinRig', () => {
  it.each([-72, 0, 45, 90])('points the screen-right arm at %i° on screen', (theta) => {
    const rig = loadMannequinRig()
    rig.apply(demoPose({ armR: rad(theta) }))
    const got = screenAngle(world(rig.joints.shoulderR), world(rig.joints.handR))
    expect(Math.abs(wrapDeg(got - theta))).toBeLessThan(1)
  })

  it.each([-72, 0, 45, 90])('mirrors the screen-left arm at 180 − %i°', (theta) => {
    const rig = loadMannequinRig()
    rig.apply(demoPose({ armL: rad(180 - theta) }))
    const got = screenAngle(world(rig.joints.shoulderL), world(rig.joints.handL))
    expect(Math.abs(wrapDeg(got - (180 - theta)))).toBeLessThan(1)
  })

  it('keeps the screen-left shoulder on the left of the screen-right one', () => {
    const rig = loadMannequinRig()
    rig.apply(demoPose({}))
    expect(world(rig.joints.shoulderL).x).toBeLessThan(world(rig.joints.shoulderR).x)
  })

  it('tilts the head toward screen-left for a positive head angle', () => {
    const rig = loadMannequinRig()
    rig.apply(demoPose({}))
    const head = rig.joints.head
    const restUp = new Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new Quaternion()))
    rig.apply(demoPose({ head: 30 }))
    const up = new Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new Quaternion()))
    expect(up.x - restUp.x).toBeLessThan(-0.3)
  })

  it('raises both shoulders for a shrug without turning the arms', () => {
    const rig = loadMannequinRig()
    rig.apply(demoPose({}))
    const restL = world(rig.joints.shoulderL)
    const restR = world(rig.joints.shoulderR)
    const restArm = screenAngle(restR, world(rig.joints.handR))
    rig.apply(demoPose({ shrug: 0.32 }))
    expect(world(rig.joints.shoulderL).y - restL.y).toBeGreaterThan(0.03)
    expect(world(rig.joints.shoulderR).y - restR.y).toBeGreaterThan(0.03)
    const arm = screenAngle(world(rig.joints.shoulderR), world(rig.joints.handR))
    expect(Math.abs(wrapDeg(arm - restArm))).toBeLessThan(1)
    rig.apply(demoPose({}))
    expect(world(rig.joints.shoulderL).y).toBeCloseTo(restL.y, 4)
  })

  it('stands on the floor at the requested height', () => {
    const rig = loadMannequinRig('male', 1.72)
    rig.apply(demoPose({}))
    expect(world(rig.joints.neck).y).toBeGreaterThan(1.3)
    expect(world(rig.joints.neck).y).toBeLessThan(1.72)
  })

  it('leaves no zero-length or non-finite normals', () => {
    const rig = loadMannequinRig()
    let checked = 0
    rig.root.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const n = o.geometry.getAttribute('normal')
      if (!n) return
      for (let i = 0; i < n.count; i++) {
        const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i))
        expect(Number.isFinite(l) && l > 1e-6).toBe(true)
        checked++
      }
    })
    expect(checked).toBeGreaterThan(0)
  })
})

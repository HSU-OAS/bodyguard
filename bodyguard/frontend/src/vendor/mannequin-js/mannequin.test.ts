// @vitest-environment happy-dom
// FR-A-03 아바타: 벤더 사본은 페이지에 부작용(전체 화면 캔버스·파비콘·viewport)을 남기지 않아야 한다.
import { describe, expect, it } from 'vitest'
import { Male } from './mannequin.js'

describe('vendored mannequin.js', () => {
  it('constructs a figure without touching the page', () => {
    const male = new Male()
    expect(document.querySelectorAll('canvas').length).toBe(0)
    expect(document.head.querySelector('link[rel="icon"]')).toBeNull()
    expect(document.head.querySelector('meta[name="viewport"]')).toBeNull()
    expect(male.isObject3D).toBe(true)
  })

  it('exposes the joints the rig drives', () => {
    const male = new Male()
    for (const joint of [
      male.torso,
      male.neck,
      male.head,
      male.l_arm,
      male.l_elbow,
      male.l_wrist,
      male.r_arm,
      male.r_elbow,
      male.r_wrist,
    ]) {
      expect(joint.isObject3D).toBe(true)
    }
  })
})

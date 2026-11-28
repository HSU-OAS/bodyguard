// FR-A-03·FR-S-03 목각 인형(mannequin.js) 리그. 화면 평면 포즈(FormPose)를 관절 회전으로 바꾼다.
// 각 관절을 자기 휴식 방향에서 "월드 공간"으로 돌린다: 월드 목표 = delta · restWorld,
// local = parentWorld⁻¹ · 목표. 부모 관절을 먼저 돌린다.
import { Box3, Group, type Mesh, type Object3D, Quaternion, Vector3 } from 'three'
import { Female, Male } from '../vendor/mannequin-js/mannequin.js'
import type { FormPose } from './formPose'

export type MannequinRig = {
  root: Group
  apply(p: FormPose): void
  joints: {
    neck: Object3D
    head: Object3D
    shoulderL: Object3D
    shoulderR: Object3D
    handL: Object3D
    handR: Object3D
  }
}

type JointName =
  | 'torso'
  | 'neck'
  | 'head'
  | 'l_arm'
  | 'l_elbow'
  | 'l_wrist'
  | 'r_arm'
  | 'r_elbow'
  | 'r_wrist'

const SPINE: [JointName, number][] = [['torso', 1]]
const NECK: [JointName, number][] = [
  ['neck', 0.45],
  ['head', 1],
]
// 보는 사람을 마주한 인형의 화면 왼쪽은 인형의 오른쪽(r_*)이다.
const SIDES = {
  L: { upper: 'r_arm', lower: 'r_elbow', hand: 'r_wrist' },
  R: { upper: 'l_arm', lower: 'l_elbow', hand: 'l_wrist' },
} as const satisfies Record<'L' | 'R', Record<'upper' | 'lower' | 'hand', JointName>>

const Z = new Vector3(0, 0, 1)
const MAX_TOWARD_VIEWER = 0.95
/** rise 1.0당 어깨를 올리는 거리(m). 시범 0.32 ≈ 4.5 cm */
const SHRUG_METERS_PER_UNIT = 0.14

/** 매개변수 곡면의 극점에 0 길이·NaN 법선이 생긴다. 그대로 두면 빛 번짐이 화면 전체를 검게 만든다 */
function sanitizeNormals(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    mesh.frustumCulled = false
    const n = mesh.geometry?.getAttribute('normal')
    if (!n) return
    for (let i = 0; i < n.count; i++) {
      const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i))
      if (!Number.isFinite(l) || l < 1e-6) n.setXYZ(i, 0, 1, 0)
    }
    n.needsUpdate = true
  })
}

export function loadMannequinRig(kind: 'male' | 'female' = 'male', height = 1.72): MannequinRig {
  const figure = kind === 'female' ? new Female() : new Male()
  sanitizeNormals(figure)
  const joint = (n: JointName): Object3D => figure[n]
  const wp = (o: Object3D) => o.getWorldPosition(new Vector3())

  // 정규화: 높이, 정면(인형 왼쪽이 +X), 발은 바닥, 가운데 정렬.
  figure.updateMatrixWorld(true)
  const h = new Box3().setFromObject(figure)
  figure.scale.multiplyScalar(height / (h.max.y - h.min.y))
  figure.updateMatrixWorld(true)
  const across = wp(joint(SIDES.R.upper)).sub(wp(joint(SIDES.L.upper)))
  figure.rotation.y += Math.atan2(across.z, across.x)
  figure.updateMatrixWorld(true)
  const box = new Box3().setFromObject(figure)
  figure.position.y -= box.min.y
  figure.position.x -= (box.min.x + box.max.x) / 2
  figure.position.z -= (box.min.z + box.max.z) / 2
  const holder = new Group()
  holder.add(figure)
  holder.updateMatrixWorld(true)

  // 원점에서의 휴식 데이터: 월드 회전, 팔 마디는 3D 휴식 방향.
  const rest = new Map<JointName, { b: Object3D; q: Quaternion; dir: Vector3 | null }>()
  const record = (name: JointName, end?: JointName) => {
    const b = joint(name)
    const dir = end ? wp(joint(end)).sub(wp(b)).normalize() : null
    rest.set(name, { b, q: b.getWorldQuaternion(new Quaternion()), dir })
  }
  for (const [n] of [...SPINE, ...NECK]) record(n)
  for (const s of Object.values(SIDES)) {
    record(s.upper, s.lower)
    record(s.lower, s.hand)
  }
  // 어깨 으쓱: 목각 인형에는 쇄골이 없으므로 위팔 관절 위치를 몸통 위쪽으로 옮긴다.
  const shoulderRest = new Map(
    [SIDES.L.upper, SIDES.R.upper].map((n) => [n, joint(n).position.clone()] as const),
  )

  const target = new Quaternion()
  const parentQ = new Quaternion()
  const delta = new Quaternion()
  const holderQ = new Quaternion()
  const d = new Vector3()
  const set = (name: JointName) => {
    const r = rest.get(name)
    if (!r?.b.parent) return
    r.b.parent.getWorldQuaternion(parentQ)
    target.copy(holder.getWorldQuaternion(holderQ)).multiply(delta).multiply(r.q)
    r.b.quaternion.copy(parentQ.invert().multiply(target))
    r.b.updateMatrixWorld(true)
  }
  const roll = (name: JointName, angle: number) => {
    delta.setFromAxisAngle(Z, angle)
    set(name)
  }
  const aim = (name: JointName, angle: number, z: number) => {
    const r = rest.get(name)
    if (!r?.dir) return
    const zz = Math.min(MAX_TOWARD_VIEWER, Math.max(0, z))
    const c = Math.sqrt(1 - zz * zz)
    d.set(Math.cos(angle) * c, Math.sin(angle) * c, zz)
    delta.setFromUnitVectors(r.dir, d)
    set(name)
  }

  const up = new Vector3()
  const lifted = new Vector3()
  const shrug = (name: (typeof SIDES)[keyof typeof SIDES]['upper'], rise: number) => {
    const b = joint(name)
    const parent = b.parent
    const base = shoulderRest.get(name)
    if (!parent || !base) return
    b.position.copy(base)
    if (rise <= 0) return b.updateMatrixWorld(true)
    parent.updateMatrixWorld(true)
    up.set(0, 1, 0).applyQuaternion(parent.getWorldQuaternion(parentQ))
    lifted
      .copy(base)
      .applyMatrix4(parent.matrixWorld)
      .addScaledVector(up, rise * SHRUG_METERS_PER_UNIT)
    b.position.copy(parent.worldToLocal(lifted))
    b.updateMatrixWorld(true)
  }

  return {
    root: holder,
    joints: {
      neck: joint('neck'),
      head: joint('head'),
      shoulderL: joint(SIDES.L.upper),
      shoulderR: joint(SIDES.R.upper),
      handL: joint(SIDES.L.hand),
      handR: joint(SIDES.R.hand),
    },
    apply(p) {
      holder.updateMatrixWorld(true)
      for (const [n, share] of SPINE) roll(n, p.torso * share)
      // 머리 기울기는 화면 절대값이다. 남은 만큼을 목 사슬에 나눠 준다.
      for (const [n, share] of NECK) roll(n, p.torso + (p.head - p.torso) * share)
      shrug(SIDES.L.upper, p.riseL)
      shrug(SIDES.R.upper, p.riseR)
      aim(SIDES.L.upper, p.armL.upper, p.armL.upperZ)
      aim(SIDES.L.lower, p.armL.lower, p.armL.lowerZ)
      aim(SIDES.R.upper, p.armR.upper, p.armR.upperZ)
      aim(SIDES.R.lower, p.armR.lower, p.armR.lowerZ)
    },
  }
}

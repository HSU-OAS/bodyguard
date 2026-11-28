// BODYGUARD: mannequin.js 5.2.3(GPL-3.0)에 대한 최소 타입 선언. 앱이 쓰는 부분만 선언한다.
import type { Group, Object3D } from 'three'

export declare class Mannequin extends Group {
  constructor(feminine: boolean, height?: number)
  readonly torso: Object3D
  readonly neck: Object3D
  readonly head: Object3D
  readonly l_arm: Object3D
  readonly l_elbow: Object3D
  readonly l_wrist: Object3D
  readonly r_arm: Object3D
  readonly r_elbow: Object3D
  readonly r_wrist: Object3D
}

export declare class Male extends Mannequin {
  constructor(height?: number)
}

export declare class Female extends Mannequin {
  constructor(height?: number)
}

export declare function getVersion(): number

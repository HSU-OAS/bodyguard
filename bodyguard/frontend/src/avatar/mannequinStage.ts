// FR-A-01·FR-A-03·FR-S-03 목각 인형 무대.
// pair: 왼쪽 '나'(카메라를 따라 움직임) + 오른쪽 '시범'. single: 가운데 시범 하나(홈 미리보기).
// 남색 그라데이션 배경, 빛나는 받침대, 그리드, 빛 번짐. 카메라 창이 왼쪽을 가리면 그만큼 비켜 맞춘다.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  GridHelper,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Timer,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { Figure } from './figurePreference'
import {
  type CameraView,
  cameraPose,
  type DemoPoseInput,
  demoPose,
  type FormPose,
} from './formPose'
import { loadMannequinRig, type MannequinRig } from './mannequinRig'

export type Mark = 'idle' | 'ok' | 'warn' | 'bad'
export type Highlight = {
  head?: Mark
  shoulders?: Mark
  armScreenLeft?: Mark
  armScreenRight?: Mark
}

export type MannequinStage = {
  setMe(v: CameraView): void
  setDemo(p: DemoPoseInput): void
  highlight(me: Highlight, demo?: Highlight): void
  setLeftCover(share: number): void
  celebrate(): void
  render(): void
  dispose(): void
}

const COLORS: Record<Mark, Color> = {
  idle: new Color('#7dd3fc'),
  ok: new Color('#22e39a'),
  warn: new Color('#ffb020'),
  bad: new Color('#ff4d5e'),
}
const PAIR_SPACING = 0.78
const EASE = 0.3
const BLOOM = { strength: 0.55, radius: 0.35, threshold: 0.96 } as const
const FRAME = { fov: 28, top: 2.45, bottom: -0.12 } as const

const wrapRad = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function gradientTexture() {
  const c = document.createElement('canvas')
  c.width = 16
  c.height = 512
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createLinearGradient(0, 0, 0, 512)
    grad.addColorStop(0, '#0a1024')
    grad.addColorStop(0.55, '#16234a')
    grad.addColorStop(1, '#05070f')
    g.fillStyle = grad
    g.fillRect(0, 0, 16, 512)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

const glow = (color: string | Color, opacity = 1) =>
  new MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })

function platform(x: number) {
  const group = new Group()
  group.position.set(x, 0.001, 0)
  const ring = new Mesh(new RingGeometry(0.34, 0.37, 96), glow('#38bdf8', 0.95))
  const inner = new Mesh(new RingGeometry(0.22, 0.225, 96), glow('#38bdf8', 0.5))
  const disc = new Mesh(
    new CircleGeometry(0.37, 96),
    new MeshBasicMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    }),
  )
  for (const m of [ring, inner, disc]) m.rotation.x = -Math.PI / 2
  group.add(ring, inner, disc)
  return { group, ring }
}

function addMarkers(rig: MannequinRig) {
  const neck = new Mesh(new TorusGeometry(0.075, 0.009, 16, 64), glow(COLORS.idle))
  neck.rotation.x = Math.PI / 2
  const shoulders = [0, 1].map(
    () => new Mesh(new SphereGeometry(0.035, 24, 16), glow(COLORS.idle, 0.9)),
  )
  const hands = [0, 1].map(
    () => new Mesh(new SphereGeometry(0.045, 24, 16), glow(COLORS.idle, 0.85)),
  )
  const group = new Group()
  group.add(neck, ...shoulders, ...hands)
  const v = new Vector3()
  const follow = () => {
    neck.position.copy(rig.joints.neck.getWorldPosition(v))
    neck.position.y += 0.02
    shoulders[0].position.copy(rig.joints.shoulderL.getWorldPosition(v))
    shoulders[1].position.copy(rig.joints.shoulderR.getWorldPosition(v))
    hands[0].position.copy(rig.joints.handL.getWorldPosition(v))
    hands[1].position.copy(rig.joints.handR.getWorldPosition(v))
  }
  const paint = (state: Highlight = {}) => {
    follow()
    const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 180)
    const head = state.head ?? 'idle'
    const sh = state.shoulders ?? 'idle'
    const nm = neck.material as MeshBasicMaterial
    nm.color.copy(COLORS[head])
    nm.opacity = head === 'bad' ? pulse : 0.95
    for (const m of shoulders) {
      const mm = m.material as MeshBasicMaterial
      mm.color.copy(COLORS[sh])
      mm.opacity = sh === 'bad' ? pulse : 0.9
      m.scale.setScalar(sh === 'bad' ? 1.4 : 1)
    }
    hands.forEach((m, k) => {
      const st = k === 0 ? state.armScreenLeft : state.armScreenRight
      m.visible = !!st && st !== 'idle'
      if (!st || !m.visible) return
      const mm = m.material as MeshBasicMaterial
      mm.color.copy(COLORS[st])
      mm.opacity = st === 'bad' ? pulse : 0.9
      m.scale.setScalar(st === 'bad' ? 1.5 : 1.15)
    })
  }
  return { group, paint }
}

/** 각도는 짧은 쪽으로, 나머지는 선형으로 부드럽게 따라간다 */
function createSmoother() {
  let last: FormPose | null = null
  const a = (from: number, to: number) => from + wrapRad(to - from) * EASE
  const l = (from: number, to: number) => from + (to - from) * EASE
  return (p: FormPose): FormPose => {
    if (!last) {
      last = structuredClone(p)
      return last
    }
    const arm = (o: FormPose['armL'], n: FormPose['armL']) => ({
      upper: a(o.upper, n.upper),
      lower: a(o.lower, n.lower),
      upperZ: l(o.upperZ, n.upperZ),
      lowerZ: l(o.lowerZ, n.lowerZ),
    })
    last = {
      torso: a(last.torso, p.torso),
      head: a(last.head, p.head),
      riseL: l(last.riseL, p.riseL),
      riseR: l(last.riseR, p.riseR),
      armL: arm(last.armL, p.armL),
      armR: arm(last.armR, p.armR),
    }
    return last
  }
}

function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    mesh.geometry?.dispose()
    for (const m of [mesh.material].flat() as Material[]) m?.dispose()
  })
}

const addLights = (scene: Scene, strong = false) => {
  scene.add(new HemisphereLight('#cfe3ff', '#1a1f3a', strong ? 0.9 : 0.7))
  const key = new DirectionalLight('#ffffff', strong ? 1.3 : 1.0)
  key.position.set(1.2, 2.5, 3)
  const rimL = new DirectionalLight('#38bdf8', strong ? 1.2 : 1.1)
  rimL.position.set(-2.5, 2, -2)
  scene.add(key, rimL)
  if (strong) return
  const fill = new DirectionalLight('#ffffff', 0.45)
  fill.position.set(-1.5, 1.2, 2.5)
  const rimR = new DirectionalLight('#a78bfa', 1.0)
  rimR.position.set(2.5, 2, -2)
  scene.add(fill, rimR)
}

export function createMannequinStage(
  canvas: HTMLCanvasElement,
  opts: { mode: 'pair' | 'single'; sway?: boolean; figure?: Figure },
): MannequinStage {
  const single = opts.mode === 'single'
  const renderer = new WebGLRenderer({ canvas, antialias: true })
  // 전체 화면 무대를 레티나 2배로 그리면 노트북에서 카메라·판정이 같이 느려진다(사용자 보고 2026-12-02).
  renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95
  const scene = new Scene()
  const background = gradientTexture()
  scene.background = background
  scene.fog = new Fog('#070b18', 4, 9)
  const camera = new PerspectiveCamera(FRAME.fov, 4 / 3, 0.1, 40)
  const X = single ? 0 : PAIR_SPACING

  let leftCover = 0
  let lastAspect = 4 / 3
  // 두 사람 전신, 받침대, 머리 위로 뻗은 팔이 어떤 화면 비율에서도 보이게 하고,
  // 카메라 창이 가리지 않은 부분의 가운데에 놓는다.
  const fitCamera = (aspect: number) => {
    lastAspect = aspect
    const half = Math.tan((camera.fov * Math.PI) / 360)
    const wide = single ? 0.75 : X + 0.62
    const free = Math.max(0.4, 1 - leftCover)
    const byHeight = (FRAME.top - FRAME.bottom) / 2 / half
    const byWidth = wide / (half * aspect * free)
    const dist = Math.max(byHeight, byWidth) * 1.04
    const cy = (FRAME.top + FRAME.bottom) / 2
    const shift = dist * half * aspect * leftCover
    camera.aspect = aspect
    camera.position.set(-shift, cy + 0.12, dist)
    camera.lookAt(-shift, cy, 0)
    camera.updateProjectionMatrix()
  }
  fitCamera(lastAspect)
  addLights(scene)
  const grid = new GridHelper(12, 48, '#1e3a8a', '#13214a')
  const gridMaterial = grid.material as Material
  gridMaterial.transparent = true
  gridMaterial.opacity = 0.35
  scene.add(grid)
  const pads = single ? [platform(0)] : [platform(-X), platform(X)]
  for (const p of pads) scene.add(p.group)

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(
    new UnrealBloomPass(new Vector2(512, 512), BLOOM.strength, BLOOM.radius, BLOOM.threshold),
  )
  composer.addPass(new OutputPass())
  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    fitCamera(w / h)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  const demo = loadMannequinRig(opts.figure)
  demo.root.position.x = X
  scene.add(demo.root)
  const me = single ? null : loadMannequinRig(opts.figure)
  const meMarks = me ? addMarkers(me) : null
  const demoMarks = single ? null : addMarkers(demo)
  if (me && meMarks && demoMarks) {
    me.root.position.x = -X
    scene.add(me.root, meMarks.group, demoMarks.group)
    me.apply(demoPose({}))
  }
  demo.apply(demoPose({}))
  const smoothMe = createSmoother()
  const smoothDemo = createSmoother()

  let cheer = 0
  const clock = new Timer()
  const restRing = new Color('#38bdf8')
  const cheerRing = new Color('#22e39a')
  return {
    setMe(v) {
      me?.apply(smoothMe(cameraPose(v)))
    },
    setDemo(p) {
      demo.apply(smoothDemo(demoPose(p)))
    },
    highlight(meState, demoState) {
      meMarks?.paint(meState)
      demoMarks?.paint(demoState)
    },
    setLeftCover(share) {
      leftCover = Math.max(0, Math.min(0.6, share || 0))
      fitCamera(lastAspect)
    },
    celebrate() {
      cheer = 1
    },
    render() {
      clock.update()
      const dt = Math.min(0.05, clock.getDelta())
      cheer = Math.max(0, cheer - dt * 0.8)
      const pad = pads[pads.length - 1]
      ;(pad.ring.material as MeshBasicMaterial).color.copy(cheer > 0 ? cheerRing : restRing)
      pad.group.scale.setScalar(1 + cheer * 0.15)
      if (opts.sway) demo.root.rotation.y = Math.sin(clock.getElapsed() * 0.35) * 0.28
      composer.render()
    },
    dispose() {
      observer.disconnect()
      disposeTree(scene)
      background.dispose()
      composer.dispose()
      renderer.dispose()
    },
  }
}

/** 메뉴 카드용 정지 이미지. 텍스처 그림이 준비될 때까지 최대 3초 기다린 뒤 찍는다 */
export async function renderPoseThumbnails(
  poses: DemoPoseInput[],
  size: number,
): Promise<HTMLCanvasElement[]> {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  try {
    renderer.setPixelRatio(2)
    renderer.setSize(size, size, false)
    renderer.outputColorSpace = SRGBColorSpace
    renderer.toneMapping = ACESFilmicToneMapping
    const scene = new Scene()
    addLights(scene, true)
    const camera = new PerspectiveCamera(30, 1, 0.1, 20)
    camera.position.set(0, 1.55, 2.55)
    camera.lookAt(0, 1.45, 0)
    const rig = loadMannequinRig()
    scene.add(rig.root)
    const maps = new Set<Texture>()
    rig.root.traverse((o) => {
      for (const m of [(o as Mesh).material].flat() as (Material & { map?: Texture | null })[]) {
        if (m?.map) maps.add(m.map)
      }
    })
    const ready = (t: Texture) => {
      const img = t.image as { complete?: boolean; width?: number } | null
      return !!img && img.complete !== false && (img.width ?? 1) > 0
    }
    for (let waited = 0; waited < 3000 && ![...maps].every(ready); waited += 50) {
      await new Promise((r) => setTimeout(r, 50))
    }
    for (const t of maps) t.needsUpdate = true
    const out = poses.map((p) => {
      rig.apply(demoPose(p))
      renderer.render(scene, camera)
      const c = document.createElement('canvas')
      c.width = size * 2
      c.height = size * 2
      c.getContext('2d')?.drawImage(renderer.domElement, 0, 0)
      return c
    })
    disposeTree(scene)
    return out
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

// FR-S-01/02·FR-M-07: explicit test-only bands; no default clinical angles or exercise dose.
export type ReviewBand = readonly [number, number]
// IEEE754 projection/trigonometry roundoff only, not detector error or clinical tolerance.
export const NECK_FLOAT_ROUND_OFF = Number.EPSILON * 64
export const compareNeckScalar = (a: number, b: number) =>
  Math.abs(a - b) <= NECK_FLOAT_ROUND_OFF * Math.max(1, Math.abs(a), Math.abs(b))
    ? 0
    : a < b
      ? -1
      : 1
export type NeckReviewCriteria = Readonly<{
  scope: 'image-plane-candidate-only'
  version: string
  minimumConfidence: number
  maxFrameAgeMs: number
  maxFrameGapMs: number
  neutralHeadRad: ReviewBand
  leftHeadRad: ReviewBand
  rightHeadRad: ReviewBand
  shoulderAxisRad: ReviewBand
  headAlongShoulder: ReviewBand
  headNormalToShoulder: ReviewBand
}>
export function copyNeckReviewCriteria(value: NeckReviewCriteria): NeckReviewCriteria {
  const invalid = () => new Error('Invalid neck candidate criteria')
  try {
    const row = {
      scope: value.scope,
      version: value.version,
      minimumConfidence: value.minimumConfidence,
      maxFrameAgeMs: value.maxFrameAgeMs,
      maxFrameGapMs: value.maxFrameGapMs,
    }
    if (
      row.scope !== 'image-plane-candidate-only' ||
      typeof row.version !== 'string' ||
      !/^[a-z0-9][a-z0-9.-]{0,63}$/.test(row.version) ||
      !Number.isFinite(row.minimumConfidence) ||
      row.minimumConfidence <= 0 ||
      row.minimumConfidence > 1 ||
      ![row.maxFrameAgeMs, row.maxFrameGapMs].every(
        (n) => Number.isFinite(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER,
      )
    )
      throw invalid()
    const band = (input: ReviewBand, angle = false): ReviewBand => {
      if (!Array.isArray(input) || input.length !== 2) throw invalid()
      const [low, high] = input
      if (
        ![low, high].every(Number.isFinite) ||
        !Number.isFinite(high - low) ||
        high - low <= NECK_FLOAT_ROUND_OFF * 4 * Math.max(1, Math.abs(low), Math.abs(high)) ||
        (angle && (low <= -Math.PI / 2 || high >= Math.PI / 2))
      )
        throw invalid()
      return Object.freeze([low, high])
    }
    const neutralHeadRad = band(value.neutralHeadRad, true),
      leftHeadRad = band(value.leftHeadRad, true),
      rightHeadRad = band(value.rightHeadRad, true)
    const side = (b: ReviewBand) =>
      b[1] < neutralHeadRad[0] - NECK_FLOAT_ROUND_OFF * 4
        ? -1
        : b[0] > neutralHeadRad[1] + NECK_FLOAT_ROUND_OFF * 4
          ? 1
          : 0
    if (
      side(leftHeadRad) === 0 ||
      side(rightHeadRad) === 0 ||
      side(leftHeadRad) === side(rightHeadRad)
    )
      throw invalid()
    return Object.freeze({
      ...row,
      neutralHeadRad,
      leftHeadRad,
      rightHeadRad,
      shoulderAxisRad: band(value.shoulderAxisRad, true),
      headAlongShoulder: band(value.headAlongShoulder),
      headNormalToShoulder: band(value.headNormalToShoulder),
    })
  } catch {
    throw invalid()
  }
}

// FR-S-02/FR-M-07: explicit candidate bands, never general-user exercise defaults.
export type ShrugReviewCriteria = Readonly<{
  scope: 'image-plane-candidate-only'
  version: string
  minimumConfidence: number
  maxFrameAgeMs: number
  maxFrameGapMs: number
  neutralLeftHeight: ReviewBand
  neutralRightHeight: ReviewBand
  targetLeftHeight: ReviewBand
  targetRightHeight: ReviewBand
  hipAxisRad: ReviewBand
  headAxisRad: ReviewBand
  headHeight: ReviewBand
  headAlongHip: ReviewBand
  trunkLeanRad: ReviewBand
  shoulderDifference: ReviewBand
  upperArmDownRad: ReviewBand
}>
export function copyShrugReviewCriteria(value: ShrugReviewCriteria): ShrugReviewCriteria {
  const invalid = () => new Error('Invalid shrug candidate criteria')
  try {
    const row = {
      scope: value.scope,
      version: value.version,
      minimumConfidence: value.minimumConfidence,
      maxFrameAgeMs: value.maxFrameAgeMs,
      maxFrameGapMs: value.maxFrameGapMs,
    }
    if (
      row.scope !== 'image-plane-candidate-only' ||
      typeof row.version !== 'string' ||
      !/^[a-z0-9][a-z0-9.-]{0,63}$/.test(row.version) ||
      !Number.isFinite(row.minimumConfidence) ||
      row.minimumConfidence <= 0 ||
      row.minimumConfidence > 1 ||
      ![row.maxFrameAgeMs, row.maxFrameGapMs].every(
        (n) => Number.isFinite(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER,
      )
    )
      throw invalid()
    const band = (b: ReviewBand, kind: 'height' | 'signed' | 'arm' | 'free'): ReviewBand => {
      if (!Array.isArray(b) || b.length !== 2) throw invalid()
      const [lo, hi] = b
      if (
        ![lo, hi].every(Number.isFinite) ||
        !Number.isFinite(hi - lo) ||
        hi - lo <= NECK_FLOAT_ROUND_OFF * 4 * Math.max(1, Math.abs(lo), Math.abs(hi)) ||
        (kind === 'height' && lo <= 0) ||
        (kind === 'signed' && (lo <= -Math.PI / 2 || hi >= Math.PI / 2)) ||
        (kind === 'arm' && (lo < 0 || hi > Math.PI))
      )
        throw invalid()
      return Object.freeze([lo, hi])
    }
    const neutralLeftHeight = band(value.neutralLeftHeight, 'height'),
      neutralRightHeight = band(value.neutralRightHeight, 'height'),
      targetLeftHeight = band(value.targetLeftHeight, 'height'),
      targetRightHeight = band(value.targetRightHeight, 'height')
    // Match the comparator's relative roundoff even for ill-conditioned projected ratios.
    const separated = (neutral: ReviewBand, target: ReviewBand) =>
      target[0] - neutral[1] >
      NECK_FLOAT_ROUND_OFF * 4 * Math.max(1, Math.abs(target[0]), Math.abs(neutral[1]))
    if (
      !separated(neutralLeftHeight, targetLeftHeight) ||
      !separated(neutralRightHeight, targetRightHeight)
    )
      throw invalid()
    return Object.freeze({
      ...row,
      neutralLeftHeight,
      neutralRightHeight,
      targetLeftHeight,
      targetRightHeight,
      hipAxisRad: band(value.hipAxisRad, 'signed'),
      headAxisRad: band(value.headAxisRad, 'signed'),
      headHeight: band(value.headHeight, 'height'),
      headAlongHip: band(value.headAlongHip, 'free'),
      trunkLeanRad: band(value.trunkLeanRad, 'signed'),
      shoulderDifference: band(value.shoulderDifference, 'free'),
      upperArmDownRad: band(value.upperArmDownRad, 'arm'),
    })
  } catch {
    throw invalid()
  }
}

// FR-S-02/04: explicit projected review bands, never a clinical protocol/default.
export type OverheadReviewCriteria = Readonly<{
  scope: 'image-plane-candidate-only'
  version: string
  minimumConfidence: number
  maxFrameAgeMs: number
  maxFrameGapMs: number
  neutralUpperArmDownRad: ReviewBand
  targetUpperArmDownRad: ReviewBand
  neutralWristAboveFace: ReviewBand
  targetWristAboveFace: ReviewBand
  neutralElbowRad: ReviewBand
  targetElbowRad: ReviewBand
  hipAxisRad: ReviewBand
  headAxisRad: ReviewBand
  headHeight: ReviewBand
  headAlongHip: ReviewBand
  trunkLeanRad: ReviewBand
}>
export function copyOverheadReviewCriteria(value: OverheadReviewCriteria): OverheadReviewCriteria {
  const invalid = () => new Error('Invalid overhead candidate criteria')
  try {
    const row = {
      scope: value.scope,
      version: value.version,
      minimumConfidence: value.minimumConfidence,
      maxFrameAgeMs: value.maxFrameAgeMs,
      maxFrameGapMs: value.maxFrameGapMs,
    }
    if (
      row.scope !== 'image-plane-candidate-only' ||
      typeof row.version !== 'string' ||
      !/^[a-z0-9][a-z0-9.-]{0,63}$/.test(row.version) ||
      !Number.isFinite(row.minimumConfidence) ||
      row.minimumConfidence <= 0 ||
      row.minimumConfidence > 1 ||
      ![row.maxFrameAgeMs, row.maxFrameGapMs].every(
        (n) => Number.isFinite(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER,
      )
    )
      throw invalid()
    const band = (b: ReviewBand, kind: 'free' | 'angle' | 'signed' | 'positive'): ReviewBand => {
      if (!Array.isArray(b) || b.length !== 2) throw invalid()
      const [lo, hi] = b
      if (
        ![lo, hi].every(Number.isFinite) ||
        !Number.isFinite(hi - lo) ||
        hi - lo <= NECK_FLOAT_ROUND_OFF * 4 * Math.max(1, Math.abs(lo), Math.abs(hi)) ||
        (kind === 'angle' && (lo < 0 || hi > Math.PI)) ||
        (kind === 'signed' && (lo <= -Math.PI / 2 || hi >= Math.PI / 2)) ||
        (kind === 'positive' && lo <= 0)
      )
        throw invalid()
      return Object.freeze([lo, hi])
    }
    const neutralUpperArmDownRad = band(value.neutralUpperArmDownRad, 'angle'),
      targetUpperArmDownRad = band(value.targetUpperArmDownRad, 'angle'),
      neutralWristAboveFace = band(value.neutralWristAboveFace, 'free'),
      targetWristAboveFace = band(value.targetWristAboveFace, 'positive')
    const separated = (neutral: ReviewBand, target: ReviewBand) =>
      target[0] - neutral[1] >
      NECK_FLOAT_ROUND_OFF * 4 * Math.max(1, Math.abs(target[0]), Math.abs(neutral[1]))
    if (
      !separated(neutralUpperArmDownRad, targetUpperArmDownRad) ||
      !separated(neutralWristAboveFace, targetWristAboveFace) ||
      neutralWristAboveFace[1] >= 0
    )
      throw invalid()
    return Object.freeze({
      ...row,
      neutralUpperArmDownRad,
      targetUpperArmDownRad,
      neutralWristAboveFace,
      targetWristAboveFace,
      neutralElbowRad: band(value.neutralElbowRad, 'angle'),
      targetElbowRad: band(value.targetElbowRad, 'angle'),
      hipAxisRad: band(value.hipAxisRad, 'signed'),
      headAxisRad: band(value.headAxisRad, 'signed'),
      headHeight: band(value.headHeight, 'positive'),
      headAlongHip: band(value.headAlongHip, 'free'),
      trunkLeanRad: band(value.trunkLeanRad, 'signed'),
    })
  } catch {
    throw invalid()
  }
}

// FR-S-02 목각 인형 코칭 6동작의 화면 평면 후보 판정 범위(form-candidate-v3, v2에서 어깨 으쓱 좌우 균형만 좁힘).
// 정면 웹캠 2D 좌표로 자세를 안내하기 위한 값이며 임상 기준이나 처방량이 아니다.
// 각도 단위는 도, 길이는 어깨 폭 비율. 실제 웹캠 점검 후 조정한다.
export const FORM_THRESHOLDS = {
  // v2 (사용자 보고 2026-12-02 "너무 빡빡하다", 목 동작 중 "어깨가 따라 올라갔어요" 112초):
  // 실제 웹캠 한 번의 사용 보고를 바탕으로 넓혔다. 여전히 검증 중인 후보값이다.
  // v3 (판정 실측 2026-12-02, 결함 D-18): 어깨 으쓱에서 한쪽만 크게 올리고 반대쪽이 조금 따라
  // 올라가도 통과했다. 좌우 차 허용을 목표보다 작게(6%→4.5%) 되돌리고, 낮은 쪽이 높은 쪽의
  // 70% 이상 올라가야 하는 균형 검사를 더했다. 나머지 값은 v2와 같다.
  version: 'form-candidate-v3',
  minimumVisibility: 0.5,
  armVisibility: 0.45,
  holdMs: 5000,
  /** 세션 엔진: 이보다 오래된 프레임이나 이보다 긴 공백은 유지 시간에 넣지 않는다.
   *  느린 노트북에서 0.6초 공백으로 유지가 자주 끊겨 0.9초로 늘렸다. */
  maxFrameAgeMs: 900,
  maxFrameGapMs: 900,
  baselineFrames: 30,
  /** 기준 측정·복귀 판단: 이 안이면 고개가 바로 선 것으로 본다 */
  neutralDeg: 10,
  /** 기준 측정·복귀 판단: 팔이 이만큼 내려가 있으면 내린 것으로 본다(upDeg) */
  armDownDeg: 115,
  neck: { targetDeg: 30, minDeg: 15, maxDeg: 50, shoulderDeg: 10 },
  shrug: {
    target: 0.06,
    symmetry: 0.045,
    balance: 0.7,
    headDeg: 12,
    startShare: 0.35,
    returned: 0.03,
  },
  overhead: { upDeg: 38, elbowDeg: 140, trunkDeg: 13, otherDownDeg: 100 },
  side: { minDeg: 10, maxDeg: 40, targetDeg: 22, armUpDeg: 55, otherDownDeg: 95, returnedDeg: 7 },
  cross: { across: 0.2, elbowHigh: -0.35, elbowLow: 0.55, shoulderRise: 0.07, returned: 0.05 },
  clasp: { upDeg: 38, handGap: 0.9, aboveHead: 0.1, elbowDeg: 135, levelDeg: 11 },
} as const

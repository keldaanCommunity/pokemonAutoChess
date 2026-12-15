const PROJECTILE_ARC_RATIO = 0.08

export type AutoAttackProjectileCurve = {
  x: [number, number, number]
  y: [number, number, number]
  /** Which side of the direction the arc bulges to; kept for the whole flight so it never flips. */
  side: 1 | -1
}

type Point = { x: number; y: number }

/**
 * Writes the curve in place, so a homing projectile can update it every frame without allocating.
 * The side is chosen once (arc above the line) unless `side` pins it.
 */
export function writeAutoAttackProjectileCurve(
  curve: AutoAttackProjectileCurve,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  referenceTargetX = targetX,
  referenceTargetY = targetY,
  side?: 1 | -1
): AutoAttackProjectileCurve {
  const deltaX = targetX - startX
  const deltaY = targetY - startY
  const distance = Math.hypot(deltaX, deltaY)
  let directionDeltaX = referenceTargetX - startX
  let directionDeltaY = referenceTargetY - startY
  let directionDistance = Math.hypot(directionDeltaX, directionDeltaY)
  let controlX = (startX + targetX) / 2
  let controlY = (startY + targetY) / 2

  if (distance > 0) {
    if (directionDistance === 0) {
      directionDeltaX = deltaX
      directionDeltaY = deltaY
      directionDistance = distance
    }

    const normalX = directionDeltaY / directionDistance
    const normalY = -directionDeltaX / directionDistance
    curve.side =
      side ?? (normalY > 0 || (normalY === 0 && normalX < 0) ? -1 : 1)

    const controlOffset = distance * PROJECTILE_ARC_RATIO * 2 * curve.side
    controlX += normalX * controlOffset
    controlY += normalY * controlOffset
  }

  curve.x[0] = startX
  curve.x[1] = controlX
  curve.x[2] = targetX
  curve.y[0] = startY
  curve.y[1] = controlY
  curve.y[2] = targetY
  return curve
}

export function createAutoAttackProjectileCurve(
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  referenceTargetX = targetX,
  referenceTargetY = targetY
): AutoAttackProjectileCurve {
  return writeAutoAttackProjectileCurve(
    { x: [0, 0, 0], y: [0, 0, 0], side: 1 },
    startX,
    startY,
    targetX,
    targetY,
    referenceTargetX,
    referenceTargetY
  )
}

export function getAutoAttackProjectilePosition(
  curve: AutoAttackProjectileCurve,
  progress: number,
  out: Point = { x: 0, y: 0 }
) {
  const t = Math.max(0, Math.min(1, progress))
  const inverseT = 1 - t
  const startWeight = inverseT * inverseT
  const controlWeight = 2 * inverseT * t
  const targetWeight = t * t

  out.x =
    curve.x[0] * startWeight +
    curve.x[1] * controlWeight +
    curve.x[2] * targetWeight
  out.y =
    curve.y[0] * startWeight +
    curve.y[1] * controlWeight +
    curve.y[2] * targetWeight
  return out
}

export function getAutoAttackProjectileTangentAngle(
  curve: AutoAttackProjectileCurve,
  progress: number
) {
  const t = Math.max(0, Math.min(1, progress))
  const inverseT = 1 - t
  const tangentX =
    2 * inverseT * (curve.x[1] - curve.x[0]) + 2 * t * (curve.x[2] - curve.x[1])
  const tangentY =
    2 * inverseT * (curve.y[1] - curve.y[0]) + 2 * t * (curve.y[2] - curve.y[1])

  return Math.atan2(tangentY, tangentX)
}

export function getAutoAttackProjectileRotationRange(
  curve: AutoAttackProjectileCurve
) {
  const start = getAutoAttackProjectileTangentAngle(curve, 0)
  const end = getAutoAttackProjectileTangentAngle(curve, 1)
  const delta = Math.atan2(Math.sin(end - start), Math.cos(end - start))

  return { start, end: start + delta }
}

type HomingTarget = {
  active: boolean
  getBodyWorldCenter(out?: Point): Point
}

/**
 * A projectile flight that ends on the target's body as it is now, not on the cell it stood on at launch:
 * the target may move or be drawn with a body offset (flying Pokemon). If the target disappears,
 * the flight ends where it was last seen. A straight flight drops the arc: it stays on the line from
 * the start to the target, even when the target moves.
 */
export class HomingProjectileFlight {
  readonly curve: AutoAttackProjectileCurve = {
    x: [0, 0, 0],
    y: [0, 0, 0],
    side: 1
  }
  readonly position: Point = { x: 0, y: 0 }
  angle = 0
  private readonly aim: Point

  constructor(
    private readonly startX: number,
    private readonly startY: number,
    fallbackX: number,
    fallbackY: number,
    private readonly target: HomingTarget | undefined,
    private readonly offsetX = 0,
    private readonly offsetY = 0,
    private readonly straight = false
  ) {
    this.aim = { x: fallbackX, y: fallbackY }
    this.refreshAim()
    writeAutoAttackProjectileCurve(
      this.curve,
      startX,
      startY,
      this.aim.x + offsetX,
      this.aim.y + offsetY,
      this.aim.x,
      this.aim.y
    )
    this.update(0)
  }

  private refreshAim() {
    if (this.target?.active) this.target.getBodyWorldCenter(this.aim)
  }

  update(progress: number) {
    this.refreshAim()
    writeAutoAttackProjectileCurve(
      this.curve,
      this.startX,
      this.startY,
      this.aim.x + this.offsetX,
      this.aim.y + this.offsetY,
      this.aim.x,
      this.aim.y,
      this.curve.side
    )
    if (this.straight) {
      this.curve.x[1] = (this.curve.x[0] + this.curve.x[2]) / 2
      this.curve.y[1] = (this.curve.y[0] + this.curve.y[2]) / 2
    }
    getAutoAttackProjectilePosition(this.curve, progress, this.position)
    this.angle = getAutoAttackProjectileTangentAngle(this.curve, progress)
    return this
  }
}

/** Used when the caster's visible pixels are unknown (sprite still loading). */
export const AUTO_ATTACK_LAUNCH_OFFSET = 14
const LAUNCH_EDGE_RATIO = 0.85
const MIN_LAUNCH_OFFSET = 8
const MAX_LAUNCH_OFFSET = 40

export type WorldRect = {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * Where a projectile leaves its caster: just inside the edge of its visible pixels, toward the target,
 * so the launch reads as coming out of the Pokemon and not as something hitting it.
 */
export function getAutoAttackLaunchPoint(
  bodyX: number,
  bodyY: number,
  targetX: number,
  targetY: number,
  visibleRect?: WorldRect
) {
  const dx = targetX - bodyX
  const dy = targetY - bodyY
  const distance = Math.hypot(dx, dy)
  if (distance === 0) return { x: bodyX, y: bodyY }
  const ux = dx / distance
  const uy = dy / distance
  let offset = AUTO_ATTACK_LAUNCH_OFFSET
  if (
    visibleRect &&
    bodyX > visibleRect.left &&
    bodyX < visibleRect.right &&
    bodyY > visibleRect.top &&
    bodyY < visibleRect.bottom
  ) {
    const exitX =
      ux === 0
        ? Infinity
        : ((ux > 0 ? visibleRect.right : visibleRect.left) - bodyX) / ux
    const exitY =
      uy === 0
        ? Infinity
        : ((uy > 0 ? visibleRect.bottom : visibleRect.top) - bodyY) / uy
    offset = Math.min(
      MAX_LAUNCH_OFFSET,
      Math.max(MIN_LAUNCH_OFFSET, Math.min(exitX, exitY) * LAUNCH_EDGE_RATIO)
    )
  }
  offset = Math.min(offset, distance / 3)
  return { x: bodyX + ux * offset, y: bodyY + uy * offset }
}

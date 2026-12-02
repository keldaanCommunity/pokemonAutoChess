const PROJECTILE_ARC_RATIO = 0.08

export type AutoAttackProjectileCurve = {
  x: [number, number, number]
  y: [number, number, number]
}

export function createAutoAttackProjectileCurve(
  startX: number,
  startY: number,
  targetX: number,
  targetY: number
): AutoAttackProjectileCurve {
  const deltaX = targetX - startX
  const deltaY = targetY - startY
  const distance = Math.hypot(deltaX, deltaY)
  let controlX = (startX + targetX) / 2
  let controlY = (startY + targetY) / 2

  if (distance > 0) {
    let normalX = deltaY / distance
    let normalY = -deltaX / distance
    if (normalY > 0 || (normalY === 0 && normalX < 0)) {
      normalX *= -1
      normalY *= -1
    }

    const controlOffset = distance * PROJECTILE_ARC_RATIO * 2
    controlX += normalX * controlOffset
    controlY += normalY * controlOffset
  }

  return {
    x: [startX, controlX, targetX],
    y: [startY, controlY, targetY]
  }
}

export function getAutoAttackProjectilePosition(
  curve: AutoAttackProjectileCurve,
  progress: number
) {
  const t = Math.max(0, Math.min(1, progress))
  if (t === 0) return { x: curve.x[0], y: curve.y[0] }
  if (t === 1) return { x: curve.x[2], y: curve.y[2] }

  const inverseT = 1 - t
  const startWeight = inverseT * inverseT
  const controlWeight = 2 * inverseT * t
  const targetWeight = t * t

  return {
    x:
      curve.x[0] * startWeight +
      curve.x[1] * controlWeight +
      curve.x[2] * targetWeight,
    y:
      curve.y[0] * startWeight +
      curve.y[1] * controlWeight +
      curve.y[2] * targetWeight
  }
}

type Point = {
  x: number
  y: number
}

type Size = {
  width: number
  height: number
}

const MELEE_LUNGE_REACH_RATIO = 0.8

export function getMeleeContactGap(
  start: Point,
  target: Point,
  startSize: Size,
  targetSize: Size
): number {
  const dx = target.x - start.x
  const dy = target.y - start.y
  const distance = Math.hypot(dx, dy)
  if (distance === 0) return 0

  const directionX = Math.abs(dx / distance)
  const directionY = Math.abs(dy / distance)
  const getProjectedHalfSize = (size: Size) =>
    (directionX * size.width + directionY * size.height) / 2

  return getProjectedHalfSize(startSize) + getProjectedHalfSize(targetSize)
}

export function getMeleeLungeOffset(
  start: Point,
  target: Point,
  maxDistance: number,
  minimumTargetGap = 0,
  targetIsLungingBack = false
): Point {
  const dx = target.x - start.x
  const dy = target.y - start.y
  const distance = Math.hypot(dx, dy)
  if (distance === 0 || maxDistance <= 0) return { x: 0, y: 0 }

  const availableDistance = Math.max(0, distance - minimumTargetGap)
  const lungeDistance = Math.min(
    Math.min(distance / 2, maxDistance) * MELEE_LUNGE_REACH_RATIO,
    availableDistance / (targetIsLungingBack ? 2 : 1)
  )
  return {
    x: (dx / distance) * lungeDistance,
    y: (dy / distance) * lungeDistance
  }
}

import assert from "node:assert/strict"
import test from "node:test"
import {
  createAutoAttackProjectileCurve,
  getAutoAttackProjectilePosition,
  getAutoAttackProjectileRotationRange,
  getAutoAttackProjectileTangentAngle
} from "./trajectory"

test("projectile arc starts and ends at the original trajectory endpoints", () => {
  const curve = createAutoAttackProjectileCurve(0, 0, 100, 0)
  assert.deepEqual(getAutoAttackProjectilePosition(curve, 0), { x: 0, y: 0 })
  assert.deepEqual(getAutoAttackProjectilePosition(curve, 1), {
    x: 100,
    y: 0
  })
})

test("projectile arc bends slightly upward in either horizontal direction", () => {
  const curveRight = createAutoAttackProjectileCurve(0, 0, 100, 0)
  assert.deepEqual(getAutoAttackProjectilePosition(curveRight, 0.5), {
    x: 50,
    y: -8
  })
  const curveLeft = createAutoAttackProjectileCurve(100, 0, 0, 0)
  assert.deepEqual(getAutoAttackProjectilePosition(curveLeft, 0.5), {
    x: 50,
    y: -8
  })
})

test("projectile direction follows the tangent of its arc", () => {
  const curve = createAutoAttackProjectileCurve(0, 0, 100, 0)
  const startAngle = getAutoAttackProjectileTangentAngle(curve, 0)
  const middleAngle = getAutoAttackProjectileTangentAngle(curve, 0.5)
  const endAngle = getAutoAttackProjectileTangentAngle(curve, 1)

  assert.ok(startAngle < middleAngle)
  assert.equal(middleAngle, 0)
  assert.ok(endAngle > middleAngle)
})

test("projectile rotation range takes the short turn across the angle boundary", () => {
  const curve = createAutoAttackProjectileCurve(100, 0, 0, 0)
  const rotation = getAutoAttackProjectileRotationRange(curve)

  assert.ok(Math.abs(rotation.end - rotation.start) < Math.PI)
})

test("impact jitter does not flip the arc side on vertical shots", () => {
  const leftJitter = createAutoAttackProjectileCurve(0, 0, -5, -100, 0, -100)
  const rightJitter = createAutoAttackProjectileCurve(0, 0, 5, -100, 0, -100)
  const leftOffset = leftJitter.x[1] - (leftJitter.x[0] + leftJitter.x[2]) / 2
  const rightOffset =
    rightJitter.x[1] - (rightJitter.x[0] + rightJitter.x[2]) / 2

  assert.ok(leftOffset > 0)
  assert.ok(rightOffset > 0)
})

test("projectile arc keeps the same relative height at short and long distances", () => {
  const oneCellCurve = createAutoAttackProjectileCurve(0, 0, 96, 0)
  const distantCurve = createAutoAttackProjectileCurve(0, 0, 1000, 0)
  const oneCellMidpoint = getAutoAttackProjectilePosition(oneCellCurve, 0.5)
  const distantMidpoint = getAutoAttackProjectilePosition(distantCurve, 0.5)
  assert.ok(Math.abs(oneCellMidpoint.y / 96 + 0.08) < 1e-10)
  assert.ok(Math.abs(distantMidpoint.y / 1000 + 0.08) < 1e-10)
})

test("stationary projectiles stay in place", () => {
  const stationaryCurve = createAutoAttackProjectileCurve(12, 24, 12, 24)
  assert.deepEqual(getAutoAttackProjectilePosition(stationaryCurve, 0.5), {
    x: 12,
    y: 24
  })
})

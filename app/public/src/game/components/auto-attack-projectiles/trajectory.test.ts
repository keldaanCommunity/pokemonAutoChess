import assert from "node:assert/strict"
import test from "node:test"
import {
  createAutoAttackProjectileCurve,
  getAutoAttackLaunchPoint,
  getAutoAttackProjectilePosition,
  getAutoAttackProjectileRotationRange,
  getAutoAttackProjectileTangentAngle,
  HomingProjectileFlight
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

function movingTarget(x: number, y: number) {
  const target = {
    active: true,
    x,
    y,
    getBodyWorldCenter(out = { x: 0, y: 0 }) {
      out.x = target.x
      out.y = target.y
      return out
    }
  }
  return target
}

test("homing projectile lands on the target body, not on the cell it aimed at", () => {
  const target = movingTarget(100, -30)
  const flight = new HomingProjectileFlight(0, 0, 100, 0, target)
  assert.deepEqual(flight.update(1).position, { x: 100, y: -30 })
})

test("homing projectile follows a target that moves during the flight", () => {
  const target = movingTarget(100, 0)
  const flight = new HomingProjectileFlight(0, 0, 100, 0, target)
  flight.update(0.5)
  target.x = 200
  target.y = 50
  assert.deepEqual(flight.update(1).position, { x: 200, y: 50 })
})

test("homing projectile ends where a vanished target was last seen", () => {
  const target = movingTarget(100, 0)
  const flight = new HomingProjectileFlight(0, 0, 100, 0, target)
  target.x = 150
  flight.update(0.5)
  target.active = false
  target.x = 999
  assert.deepEqual(flight.update(1).position, { x: 150, y: 0 })
})

test("homing projectile keeps its arc side when the target crosses its line", () => {
  const target = movingTarget(5, -100)
  const flight = new HomingProjectileFlight(0, 0, 5, -100, target)
  const side = flight.curve.side
  target.x = -5
  flight.update(0.5)
  assert.equal(flight.curve.side, side)
})

test("homing projectile leaves from a start moved at the shot, straight to its target", () => {
  const target = movingTarget(100, 0)
  const flight = new HomingProjectileFlight(0, 0, 100, 0, target, 0, 0, true)
  flight.setStart(20, -40)
  assert.deepEqual(flight.update(0).position, { x: 20, y: -40 })
  assert.deepEqual(flight.update(0.5).position, { x: 60, y: -20 })
  assert.deepEqual(flight.update(1).position, { x: 100, y: 0 })
})

test("homing projectile without a target flies to the fallback point", () => {
  const flight = new HomingProjectileFlight(0, 0, 100, 0, undefined)
  assert.deepEqual(flight.update(1).position, { x: 100, y: 0 })
})

test("launches from just inside the caster's visible edge, toward the target", () => {
  const rect = { left: -20, top: -30, right: 20, bottom: 10 }
  const right = getAutoAttackLaunchPoint(0, 0, 200, 0, rect)
  assert.equal(right.y, 0)
  assert.equal(right.x, 17) // 20 * 0.85
  const up = getAutoAttackLaunchPoint(0, 0, 0, -200, rect)
  assert.equal(up.x, 0)
  assert.ok(Math.abs(up.y + 25.5) < 1e-9) // 30 * 0.85
})

test("clamps the launch offset and never leaves past a third of the way", () => {
  const tiny = { left: -2, top: -2, right: 2, bottom: 2 }
  assert.equal(getAutoAttackLaunchPoint(0, 0, 200, 0, tiny).x, 8)
  const huge = { left: -200, top: -200, right: 200, bottom: 200 }
  assert.equal(getAutoAttackLaunchPoint(0, 0, 300, 0, huge).x, 40)
  assert.equal(getAutoAttackLaunchPoint(0, 0, 30, 0, huge).x, 10)
})

test("falls back to a fixed offset without a usable visible box", () => {
  assert.equal(getAutoAttackLaunchPoint(0, 0, 200, 0).x, 14)
  const elsewhere = { left: 50, top: 50, right: 60, bottom: 60 }
  assert.equal(getAutoAttackLaunchPoint(0, 0, 200, 0, elsewhere).x, 14)
})

test("a straight homing flight stays on the line from its start to the target", () => {
  const target = {
    active: true,
    getBodyWorldCenter(out = { x: 0, y: 0 }) {
      out.x = 100
      out.y = 50
      return out
    }
  }
  const flight = new HomingProjectileFlight(0, 0, 0, 0, target, 0, 0, true)
  for (const progress of [0.25, 0.5, 0.75]) {
    const { position, angle } = flight.update(progress)
    assert.ok(Math.abs(position.y - position.x / 2) < 1e-9)
    assert.ok(Math.abs(angle - Math.atan2(50, 100)) < 1e-9)
  }
})

test("a wobbling flight leaves and lands on the line and weaves on both sides of it", () => {
  const wobble = { amplitude: 10, wavelength: 100, side: 1 as const }
  const flight = new HomingProjectileFlight(
    0,
    0,
    200,
    0,
    undefined,
    0,
    0,
    false,
    wobble
  )
  assert.ok(Math.abs(flight.update(0).position.y) < 1e-9)
  const end = flight.update(1).position
  assert.ok(Math.abs(end.x - 200) < 1e-9 && Math.abs(end.y) < 1e-9)
  let lowest = 0
  let highest = 0
  let lastX = -Infinity
  for (let i = 1; i < 100; i++) {
    const { position } = flight.update(i / 100)
    lowest = Math.min(lowest, position.y)
    highest = Math.max(highest, position.y)
    // Weightless but never going back.
    assert.ok(position.x > lastX)
    lastX = position.x
    assert.ok(Math.abs(position.y) <= wobble.amplitude)
  }
  assert.ok(lowest < -3 && highest > 3)
})

test("a wobbling flight's first sway follows its side", () => {
  const sway = (side: 1 | -1) =>
    new HomingProjectileFlight(0, 0, 200, 0, undefined, 0, 0, false, {
      amplitude: 10,
      wavelength: 100,
      side
    }).update(0.15).position.y
  assert.ok(sway(1) > 0)
  assert.ok(sway(-1) < 0)
})

test("a wobbling flight points along its weave", () => {
  const flight = new HomingProjectileFlight(
    0,
    0,
    200,
    0,
    undefined,
    0,
    0,
    false,
    {
      amplitude: 10,
      wavelength: 100,
      side: 1
    }
  )
  const progress = 0.3
  const { angle } = flight.update(progress)
  const a = { ...flight.update(progress).position }
  const b = { ...flight.update(progress + 1e-5).position }
  assert.ok(Math.abs(angle - Math.atan2(b.y - a.y, b.x - a.x)) < 1e-3)
})

test("a short wobbling flight sways fewer times instead of jittering", () => {
  const crossings = (maxWaves?: number) => {
    const flight = new HomingProjectileFlight(
      0,
      0,
      400,
      0,
      undefined,
      0,
      0,
      false,
      {
        amplitude: 10,
        wavelength: 100,
        side: 1,
        maxWaves
      }
    )
    let count = 0
    let last = 0
    for (let i = 1; i < 200; i++) {
      const y = flight.update(i / 200).position.y
      if (Math.abs(y) < 1e-6) continue
      if (last !== 0 && Math.sign(y) !== Math.sign(last)) count++
      last = y
    }
    return count
  }
  // 4 waves cross the line 7 times; capped to 1.5 waves, only twice.
  assert.equal(crossings(), 7)
  assert.equal(crossings(1.5), 2)
  // Never less than one full wave.
  assert.equal(crossings(0.2), 1)
})

const telekinesis = { lift: 8, power: 3, hold: 0.3 }
const throwFlight = () =>
  new HomingProjectileFlight(
    0,
    0,
    200,
    0,
    undefined,
    0,
    0,
    false,
    undefined,
    telekinesis
  )

test("a telekinetic flight is held up off the caster, then lands on the target", () => {
  const flight = throwFlight()
  const start = { ...flight.update(0).position }
  assert.ok(Math.abs(start.x) < 1e-9 && Math.abs(start.y) < 1e-9)
  const held = flight.update(telekinesis.hold).position
  assert.ok(held.x < 10)
  assert.ok(held.y < -telekinesis.lift * 0.9)
  const end = flight.update(1).position
  assert.ok(Math.abs(end.x - 200) < 1e-9 && Math.abs(end.y) < 1e-9)
})

test("a telekinetic flight speeds up and never goes back or falls", () => {
  const flight = throwFlight()
  let lastX = 0
  let lastStep = 0
  for (let i = 1; i <= 100; i++) {
    const { x, y } = flight.update(i / 100).position
    const step = x - lastX
    assert.ok(step > 0 && step >= lastStep - 1e-9)
    assert.ok(y <= 1e-9 && y >= -telekinesis.lift)
    lastX = x
    lastStep = step
  }
})

test("a telekinetic flight is straight once thrown and points along its path", () => {
  const flight = throwFlight()
  const held = { ...flight.update(telekinesis.hold).position }
  for (const progress of [0.5, 0.7, 0.9]) {
    const { position, angle } = flight.update(progress)
    // On the line from the held point to the target.
    const cross =
      (position.x - held.x) * (0 - held.y) -
      (position.y - held.y) * (200 - held.x)
    assert.ok(Math.abs(cross) < 1e-6)
    const a = { ...position }
    const b = { ...flight.update(progress + 1e-5).position }
    assert.ok(Math.abs(angle - Math.atan2(b.y - a.y, b.x - a.x)) < 1e-3)
  }
  assert.equal(flight.update(0).angle, 0)
})

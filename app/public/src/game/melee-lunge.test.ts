import assert from "node:assert/strict"
import test from "node:test"
import { getMeleeContactGap, getMeleeLungeOffset } from "./melee-lunge"

test("melee lunge covers 80% of the adjacent target gap", () => {
  const offset = getMeleeLungeOffset({ x: 0, y: 0 }, { x: 96, y: 0 }, 68)
  assert.ok(Math.abs(offset.x - 38.4) < 1e-10)
  assert.equal(offset.y, 0)
})

test("melee lunge follows diagonal screen-space target positions", () => {
  const offset = getMeleeLungeOffset(
    { x: 0, y: 0 },
    { x: 96, y: -96 },
    68
  )
  assert.ok(Math.abs(offset.x - 38.4) < 1e-10)
  assert.ok(Math.abs(offset.y + 38.4) < 1e-10)
})

test("melee contact gap follows both sprites' projected dimensions", () => {
  assert.equal(
    getMeleeContactGap(
      { x: 0, y: 0 },
      { x: 96, y: 0 },
      { width: 64, height: 64 },
      { width: 64, height: 64 }
    ),
    64
  )

  assert.ok(
    Math.abs(
      getMeleeContactGap(
        { x: 0, y: 0 },
        { x: 96, y: -96 },
        { width: 64, height: 64 },
        { width: 64, height: 64 }
      ) - 64 * Math.SQRT2
    ) < 1e-10
  )
})

test("melee lunge stops at the target silhouette", () => {
  const offset = getMeleeLungeOffset(
    { x: 0, y: 0 },
    { x: 96, y: 0 },
    68,
    64
  )
  assert.equal(offset.x, 32)
})

test("reciprocal melee lunges share the remaining approach distance", () => {
  const start = { x: 0, y: 0 }
  const target = { x: 96, y: 0 }
  const gap = 64
  const leftOffset = getMeleeLungeOffset(start, target, 68, gap, true)
  const rightOffset = getMeleeLungeOffset(target, start, 68, gap, true)

  assert.equal(leftOffset.x, 16)
  assert.equal(rightOffset.x, -16)
  assert.equal(target.x + rightOffset.x - (start.x + leftOffset.x), gap)
})

test("melee lunge is capped for distant targets and ignores overlapping cells", () => {
  const distantOffset = getMeleeLungeOffset(
    { x: 0, y: 0 },
    { x: 200, y: 0 },
    48
  )
  assert.ok(Math.abs(distantOffset.x - 38.4) < 1e-10)
  assert.equal(distantOffset.y, 0)
  assert.deepEqual(
    getMeleeLungeOffset({ x: 0, y: 0 }, { x: 0, y: 0 }, 48),
    { x: 0, y: 0 }
  )
})

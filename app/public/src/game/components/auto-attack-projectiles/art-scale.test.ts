import assert from "node:assert/strict"
import { test } from "node:test"
import { ART_SCALE, alignPixelCenter, getAutoAttackArtScale } from "./art-scale"

test("an unbuffed auto attack keeps the Pokemon pixel grid, whatever the species' ATK", () => {
  assert.equal(getAutoAttackArtScale(4, 4), ART_SCALE)
  assert.equal(getAutoAttackArtScale(50, 50), ART_SCALE)
  assert.equal(getAutoAttackArtScale(59.9, 30), ART_SCALE)
})

test("each doubling of ATK past twice the base adds one whole size, with no cap", () => {
  assert.equal(getAutoAttackArtScale(60, 30), 3)
  assert.equal(getAutoAttackArtScale(119, 30), 3)
  assert.equal(getAutoAttackArtScale(120, 30), 4)
  assert.equal(getAutoAttackArtScale(240, 30), 5)
  assert.equal(getAutoAttackArtScale(20, 10), 3)
  assert.equal(getAutoAttackArtScale(10 * 2 ** 8, 10), 10)
})

test("a missing or broken ATK falls back to the base size", () => {
  assert.equal(getAutoAttackArtScale(Number.NaN, 30), ART_SCALE)
  assert.equal(getAutoAttackArtScale(Number.POSITIVE_INFINITY, 30), ART_SCALE)
  // A species with no base ATK has no doubling to measure.
  assert.equal(getAutoAttackArtScale(100, 0), ART_SCALE)
  assert.equal(getAutoAttackArtScale(100, Number.NaN), ART_SCALE)
})

test("a centered effect's edge always lands on a whole screen px", () => {
  // Even span (7 art px at x2): the center stays on a whole px, as before scaling.
  assert.equal(alignPixelCenter(10.4, 7, 2), 10)
  // Odd span (7 art px at x3 = 21 px): the center moves to a half px.
  assert.equal(alignPixelCenter(10.4, 7, 3), 10.5)
  assert.equal(Number.isInteger(alignPixelCenter(-3.2, 13, 5) - 32.5), true)
})

import assert from "node:assert/strict"
import { test } from "node:test"
import { EloEngine } from "./elo-engine"

const elo = new EloEngine()

test("expected scores of both players sum to 1", () => {
  for (const [a, b] of [
    [1000, 1000],
    [1200, 800],
    [700, 1500]
  ]) {
    assert.ok(
      Math.abs(elo.getExpected(a, b) + elo.getExpected(b, a) - 1) < 1e-9
    )
  }
  assert.equal(elo.getExpected(1000, 1000), 0.5)
  assert.ok(elo.getExpected(1400, 1000) > 0.9)
})

test("winning raises the rating and losing lowers it", () => {
  const expected = elo.getExpected(1000, 1000)
  assert.ok(elo.updateRating(expected, 1, 1000, 100) > 1000)
  assert.ok(elo.updateRating(expected, 0, 1000, 100) < 1000)
})

test("a loss always uses the base K factor", () => {
  // 1000 + 32 * (0 - 0.5)
  assert.equal(elo.updateRating(0.5, 0, 1000, 1), 984)
  assert.equal(elo.updateRating(0.5, 0, 1000, 500), 984)
})

test("new players gain more on a win, down to the base K factor", () => {
  // first game: K = 170 - 80 * ln(1) = 170
  assert.equal(elo.updateRating(0.5, 1, 1000, 1), 1085)
  const afterFewGames = elo.updateRating(0.5, 1, 1000, 3)
  assert.ok(afterFewGames < 1085 && afterFewGames > 1016)
  // experienced players: K never goes below 32
  assert.equal(elo.updateRating(0.5, 1, 1000, 1000), 1016)
})

import assert from "node:assert/strict"
import test from "node:test"
import { Orientation, Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { PrecipiceBladesStrategy } from "./precipice-blades"

const run = (orientation: Orientation) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 3, Team.BLUE_TEAM)
  caster.orientation = orientation
  const entities = {
    row: battle.spawn(Pkm.SNORLAX, 6, 3, Team.RED_TEAM),
    column: battle.spawn(Pkm.SNORLAX, 3, 0, Team.RED_TEAM),
    diagonal: battle.spawn(Pkm.SNORLAX, 5, 5, Team.RED_TEAM),
    antiDiagonal: battle.spawn(Pkm.SNORLAX, 4, 2, Team.RED_TEAM),
    offLine: battle.spawn(Pkm.SNORLAX, 5, 4, Team.RED_TEAM),
    ally: battle.spawn(Pkm.SNORLAX, 3, 5, Team.BLUE_TEAM),
    allyDiagonal: battle.spawn(Pkm.SNORLAX, 1, 1, Team.BLUE_TEAM)
  }
  const initialHP = Object.fromEntries(
    Object.entries(entities).map(([id, entity]) => [id, entity.hp])
  )

  new PrecipiceBladesStrategy().process(
    caster,
    battle.board,
    entities.row,
    false
  )

  const hit = Object.entries(entities)
    .filter(([id, entity]) => entity.hp < initialHP[id])
    .map(([id]) => id)
  const broadcast = battle.broadcasts.find(
    ({ data }) => (data as { skill?: string }).skill === "PRECIPICE_BLADES"
  )?.data as { data: { diagonal: boolean } }
  return { hit, broadcast }
}

test("Precipice Blades hits the row and column when not facing diagonally", () => {
  const { hit, broadcast } = run(Orientation.RIGHT)
  assert.deepEqual(hit.sort(), ["column", "row"])
  assert.equal(broadcast.data.diagonal, false)
})

test("Precipice Blades hits both diagonals when facing diagonally", () => {
  const { hit, broadcast } = run(Orientation.UPRIGHT)
  assert.deepEqual(hit.sort(), ["antiDiagonal", "diagonal"])
  assert.equal(broadcast.data.diagonal, true)
})

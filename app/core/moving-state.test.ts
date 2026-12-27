import assert from "node:assert/strict"
import { test } from "node:test"
import { Team } from "../types/enum/Game"
import { Pkm } from "../types/enum/Pokemon"
import MovingState from "./moving-state"
import type { PokemonEntity } from "./pokemon-entity"
import { createTestBattle } from "./test-helpers"

test("a charmed Dark melee unit walks to its target instead of jumping behind the enemy lines (dc56327f4)", () => {
  const battle = createTestBattle()
  const charmed = battle.spawn(Pkm.HOUNDOUR, 2, 0, Team.BLUE_TEAM)
  const free = battle.spawn(Pkm.HOUNDOUR, 5, 0, Team.BLUE_TEAM)
  battle.spawn(Pkm.SNORLAX, 3, 5, Team.RED_TEAM)
  charmed.status.charm = true
  const moved = (unit: PokemonEntity, x: number, y: number) =>
    Math.max(Math.abs(unit.positionX - x), Math.abs(unit.positionY - y))

  for (const unit of [charmed, free]) {
    new MovingState().move(unit, battle.board, { x: 3, y: 5 })
  }

  assert.equal(moved(charmed, 2, 0), 1, "one step")
  assert.ok(moved(free, 5, 0) > 1, "a unit that is not charmed jumps")
})

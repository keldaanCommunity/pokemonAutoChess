import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Firestarter drops embers from the cell it flies away from to the cell it lands on (82fb128b3)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.GEODUDE, 3, 2, Team.RED_TEAM)
  const start = { x: caster.positionX, y: caster.positionY }

  AbilityStrategies[Ability.FIRESTARTER].process(
    caster,
    battle.board,
    target,
    false
  )
  battle.advance(1000)

  const landing = { x: caster.positionX, y: caster.positionY }
  assert.notDeepEqual(landing, start, "the caster flew away")
  const path = battle.board
    .getCellsBetween(start.x, start.y, landing.x, landing.y)
    .filter((cell) => cell.x !== landing.x || cell.y !== landing.y)
  assert.ok(path.length > 0)
  for (const cell of path) {
    const effects =
      battle.board.boardEffects[cell.y * battle.board.columns + cell.x]
    assert.ok(effects.has(EffectEnum.EMBER), `no ember on ${cell.x},${cell.y}`)
  }
})

import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Mortal Spin pushes back the enemies of a red caster (554c1e068)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 3, Team.RED_TEAM)
  const enemy = battle.spawn(Pkm.GEODUDE, 3, 2, Team.BLUE_TEAM)
  enemy.targetX = caster.positionX
  enemy.targetY = caster.positionY

  AbilityStrategies[Ability.MORTAL_SPIN].process(
    caster,
    battle.board,
    enemy,
    false
  )

  // the red team pushes towards the bottom of the board
  assert.deepEqual([enemy.positionX, enemy.positionY], [3, 1])
})

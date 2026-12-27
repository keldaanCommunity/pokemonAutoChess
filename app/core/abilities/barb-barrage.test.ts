import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Barb Barrage hits the enemies around the cell it jumps to, not around its target (e53d0dd36)", () => {
  const battle = createTestBattle()
  const qwilfish = battle.spawn(Pkm.HISUIAN_QWILFISH, 0, 0, Team.BLUE_TEAM)
  // three enemies around (2, 4), the most surrounded free cell
  const around = [
    battle.spawn(Pkm.GEODUDE, 1, 4, Team.RED_TEAM),
    battle.spawn(Pkm.GEODUDE, 3, 4, Team.RED_TEAM),
    battle.spawn(Pkm.GEODUDE, 2, 5, Team.RED_TEAM)
  ]
  const target = battle.spawn(Pkm.GEODUDE, 7, 2, Team.RED_TEAM)
  const hp = (unit: (typeof around)[number]) => unit.hp + unit.shield
  const before = battle.redUnits().map(hp)

  AbilityStrategies[Ability.BARB_BARRAGE].process(
    qwilfish,
    battle.board,
    target,
    false
  )

  assert.deepEqual([qwilfish.positionX, qwilfish.positionY], [2, 4])
  const hit = battle.redUnits().map((unit, i) => hp(unit) < before[i])
  assert.deepEqual(hit, [true, true, true, false])
  assert.ok(around.every((unit) => unit.status.poisonStacks > 0))
  assert.equal(target.status.poisonStacks, 0)
})

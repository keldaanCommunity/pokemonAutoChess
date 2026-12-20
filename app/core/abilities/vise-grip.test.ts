import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Vise Grip takes back what it gave, even if the caster's AP changed (f079cd6a2)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 5, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 5, 2, Team.RED_TEAM)
  const { def, speDef } = caster
  AbilityStrategies[Ability.VISE_GRIP].process(
    caster,
    battle.board,
    target,
    false
  )
  assert.equal(caster.def, def + target.def)

  caster.ap += 100
  battle.advance(10_050) // 4 s at 1 star

  assert.deepEqual([caster.def, caster.speDef], [def, speDef])
})

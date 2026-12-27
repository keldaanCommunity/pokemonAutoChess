import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Dragon Claw slashes the adjacent enemy with the lowest HP, not the lowest max HP (82fb128b3)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 2, Team.BLUE_TEAM)
  const smallMaxHP = battle.spawn(Pkm.MAGIKARP, 2, 3, Team.RED_TEAM)
  const lowHP = battle.spawn(Pkm.SNORLAX, 4, 3, Team.RED_TEAM)
  lowHP.hp = smallMaxHP.hp - 1
  assert.ok(lowHP.maxHP > smallMaxHP.maxHP)

  AbilityStrategies[Ability.DRAGON_CLAW].process(
    caster,
    battle.board,
    smallMaxHP,
    false
  )

  assert.equal(lowHP.status.wound, true)
  assert.equal(smallMaxHP.status.wound, false)
})

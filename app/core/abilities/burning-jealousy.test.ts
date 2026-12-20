import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Burning Jealousy takes the ATK buffs of a Big Eater Belt holder, and no more (fc47133ae)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM, {
    items: [Item.BIG_EATER_BELT]
  })
  target.atk = target.baseAtk + 10

  AbilityStrategies[Ability.BURNING_JEALOUSY].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.equal(target.atk, target.baseAtk)
  assert.equal(target.status.burn, true)
})

import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Focus Punch ejects its target even with a Shiny Charm, but only damages a target that cannot be moved (d40462f8d)", () => {
  for (const [item, ejected] of [
    [null, true],
    [Item.SHINY_CHARM, true],
    [Item.HEAVY_DUTY_BOOTS, false]
  ] as const) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    // nobody between the target and the edge of the board
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM, {
      items: item ? [item] : []
    })

    AbilityStrategies[Ability.FOCUS_PUNCH].process(
      caster,
      battle.board,
      target,
      false
    )
    battle.advance(1000)

    const label = `target holding ${item}`
    assert.equal(battle.redUnits().includes(target), !ejected, label)
    if (!ejected) {
      assert.ok(target.hp > 0 && target.hp < target.maxHP, `${label}: damaged`)
      assert.equal(battle.board.getEntityOnCell(3, 2), target, label)
      assert.equal(battle.board.getEntityOnCell(3, 1), caster, label)
    }
  }
})

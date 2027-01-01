import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { abilityBroadcasts, createTestBattle } from "../test-helpers"

test("the boulder Bombirdier drops when it dashes plays Rocky Payload, whatever its ability (43338914f)", () => {
  for (const skill of [Ability.ROCKY_PAYLOAD, Ability.RAGE]) {
    const battle = createTestBattle()
    const bombirdier = battle.spawn(Pkm.BOMBIRDIER, 0, 0, Team.BLUE_TEAM)
    const enemy = battle.spawn(Pkm.SNORLAX, 2, 0, Team.RED_TEAM)
    bombirdier.skill = skill // Rage: taught by a TM

    bombirdier.moveTo(4, 0, battle.board, false) // over the enemy
    battle.advance(2000)

    assert.ok(enemy.hp < enemy.maxHP, "the boulder fell on it")
    assert.deepEqual(
      abilityBroadcasts(battle.broadcasts).map((b) => b.skill),
      [Ability.ROCKY_PAYLOAD],
      skill
    )
  }
})

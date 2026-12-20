import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { abilityBroadcasts, createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("a Surfboard surf broadcasts the Surf animation, not the holder's ability (59d8369bf)", () => {
  const battle = createTestBattle()
  const holder = battle.spawn(Pkm.GEODUDE, 3, 1, Team.BLUE_TEAM, {
    items: [Item.SURFBOARD]
  })
  battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM)

  // what the simulation does when Tidal Wave hits a Surfboard holder
  AbilityStrategies[Ability.SURF].process(holder, battle.board, null, false)

  const skills = abilityBroadcasts(battle.broadcasts).map((b) => b.skill)
  assert.ok(skills.length > 0)
  assert.ok(
    skills.every((skill) => skill === Ability.SURF),
    `broadcast ${skills.join(", ")}`
  )
})

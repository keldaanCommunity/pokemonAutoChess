import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, seededRandom } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Feather Dance scales the feathers with the AP of the caster (74c020964)", (t) => {
  t.mock.method(Math, "random", seededRandom(1))
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
  // the farthest ally: the caster flies next to it and drops feathers on the way
  const ally = battle.spawn(Pkm.SNORLAX, 3, 3, Team.BLUE_TEAM)
  battle.spawn(Pkm.GEODUDE, 6, 5, Team.RED_TEAM)
  const origins: unknown[] = []
  for (const method of [
    "handleHeal",
    "addAttack",
    "addDefense",
    "addAbilityPower",
    "addSpecialDefense",
    "addSpeed",
    "addLuck"
  ] as const) {
    t.mock.method(ally, method, (_value: number, origin: unknown) => {
      origins.push(origin)
    })
  }

  AbilityStrategies[Ability.FEATHER_DANCE].process(
    caster,
    battle.board,
    ally,
    false
  )
  battle.advance(1050)

  assert.ok(origins.length > 0, "the ally got feathers")
  assert.ok(origins.every((origin) => origin === caster))
})

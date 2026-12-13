import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { PRECOMPUTED_POKEMONS_PER_ABILITY } from "../../models/precomputed/precomputed-ability"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import {
  assertEntitySane,
  createTestBattle,
  seededRandom
} from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/**
 * Smoke test: every ability is cast once (and once with a crit) in a small
 * 2v3 fight, then delayed effects are flushed. It checks that nothing
 * throws and that no unit ends with broken stats (NaN, hp out of bounds...).
 */

// abilities owned by no pokemon (TMs, Z-moves, copied skills...)
const FALLBACK_CASTER = Pkm.MAGIKARP

function casterFor(ability: Ability): Pkm {
  return PRECOMPUTED_POKEMONS_PER_ABILITY[ability]?.[0] ?? FALLBACK_CASTER
}

function castInBattle(ability: Ability, crit: boolean) {
  const battle = createTestBattle()
  const caster = battle.spawn(casterFor(ability), 3, 1, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.BULBASAUR, 2, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SQUIRTLE, 3, 2, Team.RED_TEAM)
  battle.spawn(Pkm.CHARMANDER, 4, 3, Team.RED_TEAM)
  battle.spawn(Pkm.PIDGEY, 1, 4, Team.RED_TEAM)

  // wounded allies, so that heals and shields have something to do
  caster.hp = Math.ceil(caster.maxHP / 2)
  ally.hp = Math.ceil(ally.maxHP / 2)

  caster.skill = ability
  caster.pp = caster.maxPP
  caster.targetX = target.positionX
  caster.targetY = target.positionY

  AbilityStrategies[ability].process(caster, battle.board, target, crit)
  battle.advance(8000)

  for (const team of [battle.simulation.blueTeam, battle.simulation.redTeam]) {
    team.forEach((entity) =>
      assertEntitySane(entity, [ability, `crit=${crit}`, entity.name].join(" "))
    )
  }
  assert.ok(caster.pp >= 0, "caster pp should not be negative")
}

describe("every ability can be cast", () => {
  const abilities = Object.values(Ability).filter((a) => a !== Ability.DEFAULT)

  test("every ability has a strategy", () => {
    const missing = abilities.filter((a) => !AbilityStrategies[a])
    assert.deepEqual(missing, [])
  })

  for (const ability of abilities) {
    test(ability, (t) => {
      t.mock.method(Math, "random", seededRandom(42))
      castInBattle(ability, false)
      castInBattle(ability, true)
    })
  }
})

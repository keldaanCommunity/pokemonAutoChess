import assert from "node:assert/strict"
import { test } from "node:test"
import { InimitableAbilities } from "../../config/game/abilities"
import { getPokemonData } from "../../models/precomputed/precomputed-pokemon-data"
import { PRECOMPUTED_POKEMONS_PER_RARITY } from "../../models/precomputed/precomputed-rarity"
import { assertNoProblems } from "../../test-report"
import { Ability } from "../../types/enum/Ability"
import { Rarity, Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import {
  abilityBroadcasts,
  createTestBattle,
  seededRandom
} from "../test-helpers"
import { AbilityStrategies } from "./abilities"
import { AbilityStrategy } from "./ability-strategy"

test("Metronome does not add the HATCH pokemons to the shared list of SPECIAL pokemons (88f647529)", (t) => {
  const specials = [...PRECOMPUTED_POKEMONS_PER_RARITY[Rarity.SPECIAL]]
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  const random = seededRandom(3)
  let first = true
  t.mock.method(Math, "random", () => {
    if (!first) return random()
    first = false
    return 0.7 // the SPECIAL rarity
  })

  AbilityStrategies[Ability.METRONOME].process(
    caster,
    battle.board,
    target,
    false
  )

  const [cast] = abilityBroadcasts(battle.broadcasts)
  const castable = [
    ...specials,
    ...PRECOMPUTED_POKEMONS_PER_RARITY[Rarity.HATCH]
  ].map((pkm) => getPokemonData(pkm).skill)
  assert.ok(
    castable.includes(cast?.skill),
    `${cast?.skill} is the ability of a SPECIAL or HATCH Pokémon`
  )
  assert.deepEqual(PRECOMPUTED_POKEMONS_PER_RARITY[Rarity.SPECIAL], specials)
})

test("Skill Swap gives the board pokemon the max PP of the swapped ability (af2e90ed6)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  assert.notEqual(caster.maxPP, target.maxPP)

  AbilityStrategies[Ability.SKILL_SWAP].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.equal(caster.refToBoardPokemon.skill, target.skill)
  assert.equal(caster.refToBoardPokemon.maxPP, target.maxPP)
})

test("the abilities that do nothing by themselves cannot be copied, such as the orders of Vespiquen (109d2f4cb)", () => {
  const empty = Object.values(Ability).filter(
    (ability) =>
      ability !== Ability.DEFAULT && // no ability at all
      AbilityStrategies[ability].constructor === AbilityStrategy
  )
  assert.ok(empty.includes(Ability.VESPIQUEN_ORDERS))

  const copiable = empty.filter((a) => !InimitableAbilities.includes(a))
  assertNoProblems(copiable, {
    what: "abilities without any effect that can be copied",
    why: "Metronome, Assist, Encore, Sketch and Knowledge Thief would cast nothing (Vespiquen, 109d2f4cb).",
    fix: "give the ability its own strategy, or add it to InimitableAbilities, in app/config/game/abilities.ts."
  })
})

import { describe, test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { assertNoProblems } from "../test-report"
import { EvolutionType } from "../types/EvolutionRules"
import { Rarity } from "../types/enum/Game"
import { Passive } from "../types/enum/Passive"
import { Pkm } from "../types/enum/Pokemon"
import { DEFAULT_RED_TEAM, playFight, seededRandom } from "./test-helpers"

/**
 * Smoke test: every pokemon fights a full battle, so that its ability is cast
 * by the real AI and its passive is triggered in context. It checks that
 * nothing throws and that no unit ends with broken stats.
 */

const pokemons = Object.values(Pkm).filter((pkm) => pkm !== Pkm.DEFAULT)

describe("every pokemon can fight", () => {
  for (const pkm of pokemons) {
    test(pkm, (t) => {
      t.mock.method(Math, "random", seededRandom(7))
      playFight(
        {
          blue: [
            { name: pkm, x: 3, y: 1 },
            { name: Pkm.ABRA, x: 4, y: 2 }
          ],
          red: DEFAULT_RED_TEAM
        },
        pkm
      )
    })
  }
})

/** Units hatching into a random pokemon, with a passive that says which. */
const RANDOM_HATCHES: Partial<Record<Pkm, string>> = {
  [Pkm.EGG]: "hatches into a random pokemon",
  [Pkm.SPEWPA]: "hatches into one of the Vivillon forms"
}

test("a HATCH unit that evolves has the HATCH passive and evolution rule, and only it", () => {
  // Turtwig and Snivy lines (582e18b85): the HATCH Turtwig did not hatch,
  // and the RARE Snivy hatched
  const mismatches = pokemons
    .filter((pkm) => !(pkm in RANDOM_HATCHES))
    .flatMap((pkm) => {
      const pokemon = PokemonFactory.createPokemonFromName(pkm)
      const hatchUnit =
        pokemon.rarity === Rarity.HATCH &&
        (pokemon.evolution !== Pkm.DEFAULT || pokemon.evolutions.length > 0)
      const hatchPassive = pokemon.passive === Passive.HATCH
      const hatchRule = pokemon.evolutionRule.type === EvolutionType.HATCH
      return hatchUnit === hatchPassive && hatchUnit === hatchRule
        ? []
        : [
            `${pkm}: rarity ${pokemon.rarity}, passive ${pokemon.passive}, evolution rule ${pokemon.evolutionRule.type}`
          ]
    })
  assertNoProblems(mismatches, {
    what: "units whose HATCH rarity, HATCH passive and HATCH evolution rule do not go together",
    why: "A HATCH unit without the passive or the rule does not hatch (Turtwig line), and a unit with only the passive or the rule hatches when it should not (Snivy line, 582e18b85).",
    fix: "give the unit all three or none of them, in its class in app/models/colyseus-models/pokemon.ts. Units that hatch into a random pokemon are listed in RANDOM_HATCHES, in this test."
  })
})

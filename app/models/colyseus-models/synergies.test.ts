import assert from "node:assert/strict"
import { test } from "node:test"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { schemaValues } from "../../utils/schemas"
import PokemonFactory from "../pokemon-factory"
import { computeSynergies } from "./synergies"

for (const [name, nbTypes] of [
  [Pkm.KECLEON, 2],
  [Pkm.ARCEUS, 3]
] as const) {
  test(`${name} copies the top synergies, except Stellar (4590f64b8)`, () => {
    const pokemon = PokemonFactory.createPokemonFromName(name)
    pokemon.positionY = 1
    const bonus = new Map([
      [Synergy.STELLAR, 6],
      [Synergy.FIRE, 4],
      [Synergy.WATER, 3],
      [Synergy.GRASS, 2]
    ])

    computeSynergies([pokemon], bonus)

    assert.equal(pokemon.types.has(Synergy.STELLAR), false)
    assert.deepEqual(
      schemaValues(pokemon.types),
      [Synergy.FIRE, Synergy.WATER, Synergy.GRASS].slice(0, nbTypes)
    )
  })
}

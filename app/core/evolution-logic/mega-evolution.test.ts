import assert from "node:assert/strict"
import test from "node:test"
import { PRECOMPUTED_POKEMONS_DATA } from "../../models/precomputed/precomputed-pokemon-data"
import { Pkm } from "../../types/enum/Pokemon"
import { hasMegaEvolution } from "./mega-evolution"

test("Wishiwashi's self-referencing school form has no mega evolution", () => {
  assert.equal(hasMegaEvolution(Pkm.WISHIWASHI), false)
  assert.equal(hasMegaEvolution(Pkm.WISHIWASHI_SCHOOL), false)
})

test("mega evolution lookup preserves single and branching evolution paths", () => {
  assert.equal(hasMegaEvolution(Pkm.CHARMANDER), true)
  assert.equal(hasMegaEvolution(Pkm.RALTS), true)
  assert.equal(hasMegaEvolution(Pkm.EEVEE), false)
})

test("mega evolution lookup handles cycles without skipping other branches", (t) => {
  const first = PRECOMPUTED_POKEMONS_DATA[Pkm.WISHIWASHI]
  const second = PRECOMPUTED_POKEMONS_DATA[Pkm.WISHIWASHI_SCHOOL]
  assert.ok(first)
  assert.ok(second)

  t.mock.property(PRECOMPUTED_POKEMONS_DATA, Pkm.WISHIWASHI, {
    ...first,
    evolution: null,
    evolutions: [Pkm.WISHIWASHI_SCHOOL]
  })
  t.mock.property(PRECOMPUTED_POKEMONS_DATA, Pkm.WISHIWASHI_SCHOOL, {
    ...second,
    evolution: Pkm.WISHIWASHI,
    evolutions: []
  })
  assert.equal(hasMegaEvolution(Pkm.WISHIWASHI), false)

  PRECOMPUTED_POKEMONS_DATA[Pkm.WISHIWASHI_SCHOOL]!.evolutions = [
    Pkm.WISHIWASHI,
    Pkm.MEGA_CHARIZARD_X
  ]
  assert.equal(hasMegaEvolution(Pkm.WISHIWASHI), true)
})

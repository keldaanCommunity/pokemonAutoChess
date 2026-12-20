import assert from "node:assert/strict"
import { test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { Transfer } from "../types"
import { Team } from "../types/enum/Game"
import { Pkm } from "../types/enum/Pokemon"
import { PokemonEntity } from "./pokemon-entity"
import { createTestBattle } from "./test-helpers"

test("heals and shields of a unit outside of the teams are not broadcast (41abe5bfc)", () => {
  const battle = createTestBattle()
  const healer = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.SNORLAX, 1, 0, Team.BLUE_TEAM)
  // a temporary caster, like the Unown of the Unown Spell rule
  const temporary = new PokemonEntity(
    PokemonFactory.createPokemonFromName(Pkm.SNORLAX),
    9,
    2,
    Team.BLUE_TEAM,
    battle.simulation
  )
  const heals = () =>
    battle.broadcasts.filter((b) => b.type === Transfer.POKEMON_HEAL).length

  for (const unit of [temporary, ally]) {
    unit.hp = 10
    unit.handleHeal(50, healer, 0, false)
    unit.addShield(50, healer, 0, false)
    assert.equal(unit.hp, 60)
    assert.equal(unit.shield, 50)
  }

  assert.equal(heals(), 2, "only the ally's heal and shield")
})

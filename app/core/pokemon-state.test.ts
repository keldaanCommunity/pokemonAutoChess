import assert from "node:assert/strict"
import { test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { Transfer } from "../types"
import { Ability } from "../types/enum/Ability"
import { Team } from "../types/enum/Game"
import { Pkm } from "../types/enum/Pokemon"
import { AbilityStrategies } from "./abilities/abilities"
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

test("a hit landing on an Unown after its Hidden Power does not take the unit summoned on its cell off the board (853327bfd)", () => {
  for (const lateHit of [false, true]) {
    const battle = createTestBattle()
    const unown = battle.spawn(Pkm.UNOWN_A, 0, 0, Team.BLUE_TEAM)

    // Unown dies and an Abra appears in each corner, (0, 0) included
    AbilityStrategies[Ability.HIDDEN_POWER_A].process(
      unown,
      battle.board,
      null,
      false
    )
    const abra = battle.board.getEntityOnCell(0, 0)
    assert.equal(abra?.name, Pkm.ABRA)
    // a lethal attack thrown at the Unown before it died
    if (lateHit) battle.damage(unown, unown.maxHP)

    assert.equal(
      battle.board.getEntityOnCell(0, 0),
      abra,
      `late hit: ${lateHit}`
    )
  }
})

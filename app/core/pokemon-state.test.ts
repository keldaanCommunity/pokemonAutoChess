import assert from "node:assert/strict"
import { test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { Transfer } from "../types"
import { Ability } from "../types/enum/Ability"
import { AttackType, Team } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { AbilityStrategies } from "./abilities/abilities"
import { PokemonEntity } from "./pokemon-entity"
import { createTestBattle, noDamage } from "./test-helpers"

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

for (const ability of [Ability.TELEPORT, Ability.SHADOW_PUNCH]) {
  test(`Rocky Helmet and Black Augurite reduce the critical hits of ${ability}, applied by the next attack (026f7e724, 526465cac, c3c92e93f, dbdcd5975, 63fda4647)`, (t) => {
    const abilityDamage = (items: Item[], augurites: number, crit = true) => {
      const battle = createTestBattle()
      const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
      const target = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM, { items })
      for (let i = 0; i < augurites; i++) {
        battle.redPlayer.items.push(Item.BLACK_AUGURITE)
      }
      attacker.critPower = 2
      AbilityStrategies[ability].process(attacker, battle.board, target, crit)
      const damage = t.mock.method(target.state, "handleDamage", noDamage).mock

      attacker.state.attack(attacker, battle.board, target)

      return damage.calls
        .map((call) => call.arguments[0]!)
        .find((hit) => hit.attackType === AttackType.SPECIAL)!.damage
    }
    const base = abilityDamage([], 0, false)

    assert.ok(base > 0)
    assert.equal(abilityDamage([], 0), 2 * base)
    assert.equal(abilityDamage([Item.ROCKY_HELMET], 0), base)
    assert.equal(abilityDamage([], 2), 1.8 * base)
  })
}

test("the TRUE part of a critical attack ignores Rocky Helmet (f68305edb)", (t) => {
  const attackDamage = (critChance: number) => {
    const battle = createTestBattle()
    const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM, {
      items: [Item.RED_ORB] // 25% of the damage as TRUE
    })
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM, {
      items: [Item.ROCKY_HELMET]
    })
    attacker.atk = 40
    attacker.critChance = critChance
    attacker.critPower = 2
    const damage = t.mock.method(target, "handleDamage", noDamage).mock

    attacker.state.attack(attacker, battle.board, target)

    return Object.fromEntries(
      damage.calls
        .map((call) => call.arguments[0]!)
        .map((hit) => [hit.attackType, hit.damage])
    )
  }

  assert.deepEqual(attackDamage(0), {
    [AttackType.PHYSICAL]: 30,
    [AttackType.TRUE]: 10
  })
  assert.deepEqual(attackDamage(100), {
    [AttackType.PHYSICAL]: 30,
    [AttackType.TRUE]: 20
  })
})

test("a shield is depleted by a damage equal to what remains of it (f32a8711d)", () => {
  for (const [missing, exploded] of [
    [1, false],
    [0, true]
  ] as const) {
    const battle = createTestBattle()
    const holder = battle.spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM, {
      items: [Item.EXPLOSIVE_BAND] // explodes when the shield is depleted
    })
    assert.ok(holder.shield > 1)

    battle.damage(holder, holder.shield - missing)

    assert.equal(holder.shield, missing)
    assert.equal(holder.items.has(Item.EXPLOSIVE_BAND), !exploded)
  }
})

test("Protective Pads deal more damage to the shield of an enemy, not to the shield of their holder (43ad23d6e)", () => {
  const battle = createTestBattle()
  const holder = battle.spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM, {
    items: [Item.PROTECTIVE_PADS]
  })
  const enemy = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  const shieldLost = (unit: PokemonEntity) => {
    unit.shield = 200
    unit.handleSpecialDamage(20, battle.board, AttackType.TRUE, holder, false)
    return 200 - unit.shield
  }

  assert.equal(shieldLost(holder), 20, "self-inflicted")
  assert.equal(shieldLost(enemy), 40)
})

import assert from "node:assert/strict"
import { test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { Transfer } from "../types"
import { Ability } from "../types/enum/Ability"
import { AttackType, Team } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import type { DamageMessage } from "../types/interfaces/DamageMessage"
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
  test(`Rocky Helmet and Black Augurite reduce critical bonus damage of ${ability}, applied by the next attack (026f7e724, 526465cac, c3c92e93f, dbdcd5975, 63fda4647)`, (t) => {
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
    assert.equal(abilityDamage([Item.ROCKY_HELMET], 0), 1.3 * base)
    assert.equal(abilityDamage([], 2), 1.8 * base)
  })
}

test("everything an attacker deals to a target in an update is one damage message, which says if there is a critical hit", (t) => {
  const damageMessages = (options: {
    critChance?: number
    items?: Item[]
    dodge?: number
  }) => {
    const battle = createTestBattle()
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM, {
      items: options.items
    })
    target.hp = 1000 // survives all the attacks
    target.dodge = options.dodge ?? 0
    const [attacker, other] = [2, 4].map((x) => {
      const unit = battle.spawn(Pkm.MAGIKARP, x, 1, Team.BLUE_TEAM, {
        items: [Item.RED_ORB] // part of the damage as TRUE
      })
      unit.atk = 40
      unit.critChance = 0
      return unit
    })
    attacker.critChance = options.critChance ?? 0
    /** The messages of an update in which these actions happen. */
    const update = (...actions: (() => void)[]) => {
      actions.forEach((action) => action())
      battle.simulation.update(0)
      return battle.broadcasts
        .splice(0)
        .filter((b) => b.type === Transfer.POKEMON_DAMAGE)
        .map((b) => b.data as DamageMessage)
        .map((message) => ({
          from: message.attackerId === attacker.id ? "attacker" : "other",
          types: [
            message.physicalDamage,
            message.specialDamage,
            message.trueDamage
          ].map((amount) => amount > 0),
          crit: message.crit,
          autoAttack: message.autoAttack
        }))
    }
    const attack = (unit: PokemonEntity) => () =>
      unit.state.attack(unit, battle.board, target)
    const ability = (crit: boolean) => () =>
      target.handleSpecialDamage(
        20,
        battle.board,
        AttackType.SPECIAL,
        attacker,
        crit
      )
    return {
      attack: update(attack(attacker)),
      ability: update(ability(attacker.critChance > 0)),
      all: update(attack(attacker), attack(other), ability(false)),
      nothing: update()
    }
  }
  const from = (
    author: string,
    types: boolean[],
    crit: boolean,
    autoAttack: boolean
  ) => ({ from: author, types, crit, autoAttack })
  const expected = (crit: boolean) => ({
    attack: [from("attacker", [true, false, true], crit, true)],
    ability: [from("attacker", [false, true, false], crit, false)],
    all: [
      from("attacker", [true, true, true], crit, true),
      from("other", [true, false, true], false, true)
    ],
    nothing: []
  })

  assert.deepEqual(damageMessages({}), expected(false))
  assert.deepEqual(damageMessages({ critChance: 100 }), expected(true))
  const withRockyHelmet = {
    ...expected(false),
    ability: [from("attacker", [false, true, false], true, false)]
  }
  assert.deepEqual(
    damageMessages({ critChance: 100, items: [Item.ROCKY_HELMET] }),
    withRockyHelmet
  )
  t.mock.method(Math, "random", () => 0) // the dodge succeeds: its chance is capped at 90%
  assert.deepEqual(damageMessages({ critChance: 100, dodge: 1 }).attack, [])
})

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

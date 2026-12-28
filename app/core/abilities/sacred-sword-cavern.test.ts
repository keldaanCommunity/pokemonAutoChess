import assert from "node:assert/strict"
import { test } from "node:test"
import { EffectConfigs } from "../../config/game/effects"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { AttackType, Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { PeriodicEffect } from "../effects/effect"
import type { PokemonEntity } from "../pokemon-entity"
import { createTestBattle, type TestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/** Runs the periodic effects of a unit, as its state update does. */
function runEffects(battle: TestBattle, unit: PokemonEntity, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 50) {
    unit.effectsSet.forEach((effect) => {
      if (effect instanceof PeriodicEffect) {
        effect.update(50, unit, battle.board)
      }
    })
  }
}

/** A unit that survives several slashes, with defenses that true damage ignores. */
function spawnDummy(battle: TestBattle, x: number, y: number) {
  const dummy = battle.spawn(Pkm.SNORLAX, x, y, Team.RED_TEAM)
  dummy.maxHP = 1000
  dummy.hp = 1000
  dummy.def = 50
  dummy.speDef = 50
  return dummy
}

/** Terrakion in (3, 1) with an enemy in front of it, in (3, 2). */
function setUp(ap = 0, items: Item[] = []) {
  const battle = createTestBattle()
  const terrakion = battle.spawn(Pkm.TERRAKION, 3, 1, Team.BLUE_TEAM, {
    ap,
    items
  })
  terrakion.maxHP = 10000
  terrakion.hp = 10000
  // with the 15 DEF of the effect, half of the physical damage is blocked
  terrakion.def = 5
  terrakion.speDef = 20
  const target = spawnDummy(battle, 3, 2)
  terrakion.setTarget(target)
  const cast = () =>
    AbilityStrategies[Ability.SACRED_SWORD_CAVERN].process(
      terrakion,
      battle.board,
      target,
      false
    )
  /** During the effect, Terrakion receives a hit that its DEF reduces by this amount. */
  const block = (amount: number) => {
    const before = terrakion.physicalDamageReduced
    battle.damage(terrakion, amount * 2, AttackType.PHYSICAL)
    assert.equal(terrakion.physicalDamageReduced - before, amount)
  }
  return { battle, terrakion, target, cast, block }
}

const damageTaken = (unit: PokemonEntity) => 1000 - unit.hp

/** The damage of the slash: 50% of the physical damage blocked, at least 50. */
function slashDamageAfter(
  duringEffect: (setup: ReturnType<typeof setUp>) => void,
  items: Item[] = []
) {
  const setup = setUp(0, items)
  setup.cast()
  duringEffect(setup)
  runEffects(setup.battle, setup.terrakion, 3000)
  return damageTaken(setup.target)
}

/** An enemy out of reach of the slash hits Terrakion with a basic attack. */
function attack(
  { battle, terrakion }: ReturnType<typeof setUp>,
  atk: number,
  critChance = 0
) {
  const attacker = spawnDummy(battle, 3, 5)
  attacker.atk = atk
  attacker.critChance = critChance
  attacker.critPower = 2
  attacker.state.attack(attacker, battle.board, terrakion)
}

test("Terrakion taunts the adjacent enemies only", () => {
  const { battle, terrakion, target, cast } = setUp()
  const ally = battle.spawn(Pkm.SNORLAX, 7, 1, Team.BLUE_TEAM)
  const adjacent = spawnDummy(battle, 2, 0)
  const far = spawnDummy(battle, 5, 1)
  for (const enemy of [target, adjacent, far]) enemy.setTarget(ally)

  cast()

  assert.equal(target.targetEntityId, terrakion.id)
  assert.equal(adjacent.targetEntityId, terrakion.id)
  assert.equal(far.targetEntityId, ally.id)
})

test("Terrakion gains 15 DEF for 3 seconds, whatever its AP", () => {
  for (const ap of [0, 100]) {
    const { battle, terrakion, cast } = setUp(ap)

    cast()
    assert.equal(terrakion.def, 20)
    assert.equal(terrakion.speDef, 20)
    runEffects(battle, terrakion, 2950)
    assert.equal(terrakion.def, 20)
    runEffects(battle, terrakion, 50)
    assert.equal(terrakion.def, 5)
  }
})

test("Terrakion does not lose DEF when it resurrects during the effect", () => {
  const { battle, terrakion, cast } = setUp()
  terrakion.resurrect()
  const { def } = terrakion

  cast()
  assert.equal(terrakion.def, def + 15)
  terrakion.status.resurrecting = true
  runEffects(battle, terrakion, 2000)
  terrakion.status.resurrecting = false
  terrakion.resurrect()
  assert.equal(terrakion.def, def)
  runEffects(battle, terrakion, 1000)

  assert.equal(terrakion.def, def)
})

test("the DEF, the slash and its minimum damage scale with the stars", () => {
  for (const { stars, def, slash, minimum } of [
    { stars: 1, def: 5, slash: 0.2, minimum: 20 },
    { stars: 2, def: 10, slash: 0.35, minimum: 35 },
    { stars: 3, def: 15, slash: 0.5, minimum: 50 },
    { stars: 4, def: 30, slash: 1, minimum: 100 },
    { stars: 5, def: 30, slash: 1, minimum: 100 }
  ]) {
    for (const hit of [0, 1000]) {
      const { battle, terrakion, target, cast } = setUp()
      terrakion.stars = stars

      cast()
      const message = `${stars} stars, hit of ${hit}`
      assert.equal(terrakion.def, 5 + def, message)
      if (hit) battle.damage(terrakion, hit, AttackType.PHYSICAL)
      const blocked = terrakion.physicalDamageReduced
      runEffects(battle, terrakion, 3000)

      assert.equal(terrakion.def, 5, message)
      const damage = hit ? Math.ceil(slash * blocked) : minimum
      assert.ok(damage >= minimum)
      assert.equal(damageTaken(target), damage, message)
    }
  }
})

test("after 3 seconds, Terrakion slashes for 50% of the physical damage it blocked, at least 50, as true damage", () => {
  for (const { ap, blocked, damage } of [
    { ap: 0, blocked: 0, damage: 50 },
    { ap: 0, blocked: 80, damage: 50 },
    { ap: 0, blocked: 300, damage: 150 },
    // AP scales the percentage, but not the minimum damage
    { ap: 100, blocked: 0, damage: 50 },
    { ap: 100, blocked: 80, damage: 80 },
    { ap: 100, blocked: 300, damage: 300 }
  ]) {
    const { battle, terrakion, target, cast, block } = setUp(ap)
    // neither the hits before the cast nor the special damage count
    battle.damage(terrakion, 1000, AttackType.PHYSICAL)
    cast()
    battle.damage(terrakion, 1000, AttackType.SPECIAL)
    assert.equal(terrakion.specialDamageReduced, 500)
    if (blocked) block(blocked)
    runEffects(battle, terrakion, 2950)
    assert.equal(damageTaken(target), 0)
    runEffects(battle, terrakion, 50)

    const message = `${ap} AP, ${blocked} physical damage blocked`
    assert.equal(damageTaken(target), damage, message)
    runEffects(battle, terrakion, 6000)
    assert.equal(damageTaken(target), damage, `${message}: a single slash`)
  }
})

test("Terrakion's slash hits the enemies in a 2-tile range cone", () => {
  const { battle, terrakion, target, cast } = setUp()
  const ally = battle.spawn(Pkm.SNORLAX, 2, 2, Team.BLUE_TEAM)
  const allyHP = ally.hp
  const inCone = [target, ...[1, 5].map((x) => spawnDummy(battle, x, 3))]
  const outOfCone = [
    spawnDummy(battle, 2, 1), // on the side
    spawnDummy(battle, 3, 0), // behind
    spawnDummy(battle, 3, 4) // too far
  ]

  cast()
  runEffects(battle, terrakion, 3000)

  assert.deepEqual(inCone.map(damageTaken), [50, 50, 50])
  assert.deepEqual(outOfCone.map(damageTaken), [0, 0, 0])
  assert.equal(ally.hp, allyHP)
})

test("Terrakion slashes the nearest enemy when its target is gone", () => {
  const { battle, terrakion, target, cast } = setUp()
  const behind = spawnDummy(battle, 3, 0)

  cast()
  battle.knockOut(target)
  runEffects(battle, terrakion, 3000)

  assert.equal(damageTaken(behind), 50)
})

test("casting again before the end of the effect slashes early and resets the effect", () => {
  const { battle, terrakion, target, cast, block } = setUp()
  cast()
  block(200)
  runEffects(battle, terrakion, 2000)
  assert.equal(damageTaken(target), 0)

  cast()
  assert.equal(damageTaken(target), 100, "early slash")
  assert.equal(terrakion.def, 20, "the DEF does not stack")

  block(400)
  runEffects(battle, terrakion, 2950)
  assert.equal(damageTaken(target), 100, "the 3 seconds start again")
  assert.equal(terrakion.def, 20)
  runEffects(battle, terrakion, 50)
  assert.equal(damageTaken(target), 100 + 200, "only the new blocked damage")
  assert.equal(terrakion.def, 5)
})

test("all the DEF of Terrakion counts as blocked damage, not only the DEF of the effect", () => {
  for (const { name, change, damage } of [
    // 20 DEF: 500 of the 1000 damage is blocked
    { name: "20 DEF", change: () => {}, damage: 250 },
    // 40 DEF: 666 blocked
    {
      name: "20 more DEF",
      change: (unit: PokemonEntity) => unit.addDefense(20, unit, 0, false),
      damage: 333
    },
    // 10 DEF: 333 blocked
    {
      name: "armor break",
      change: (unit: PokemonEntity) =>
        unit.status.triggerArmorReduction(3000, unit),
      damage: 167
    }
  ]) {
    const slashDamage = slashDamageAfter(({ battle, terrakion }) => {
      change(terrakion)
      battle.damage(terrakion, 1000, AttackType.PHYSICAL)
    })
    assert.equal(slashDamage, damage, name)
  }
})

test("the damage blocked by the Fighting synergy counts, on every hit", () => {
  const slashDamage = (effects: EffectEnum[], hits: number, hit: number) =>
    slashDamageAfter(({ battle, terrakion }) => {
      effects.forEach((effect) => terrakion.effects.add(effect))
      for (let i = 0; i < hits; i++) {
        battle.damage(terrakion, hit, AttackType.PHYSICAL)
      }
    })

  // the DEF blocks 50 of each hit
  assert.equal(slashDamage([], 10, 100), (10 * 50) / 2)
  for (const effect of [
    EffectEnum.GUTS,
    EffectEnum.STURDY,
    EffectEnum.DEFIANT,
    EffectEnum.COACHING
  ] as const) {
    const { damageBlocked } = EffectConfigs[effect]
    assert.equal(
      slashDamage([effect], 10, 100),
      (10 * (50 + damageBlocked)) / 2,
      effect
    )
    assert.equal(
      slashDamage([effect, EffectEnum.RAINBOW_BEAN_FIGHTING], 10, 100),
      (10 * (50 + damageBlocked + 1)) / 2,
      `${effect} with a rainbow bean`
    )
  }

  // a hit deals at least 1 damage, so no more than 19 of 20 can be blocked
  assert.equal(slashDamage([EffectEnum.COACHING], 20, 20), (20 * 19) / 2)
})

test("the damage reduced by Poke Doll counts as blocked", () => {
  for (const { items, damage } of [
    { items: [], damage: 250 },
    // 30% of the 500 damage left after the DEF is blocked too
    { items: [Item.POKE_DOLL], damage: (500 + 150) / 2 }
  ]) {
    const slashDamage = slashDamageAfter(
      ({ battle, terrakion }) =>
        battle.damage(terrakion, 1000, AttackType.PHYSICAL),
      items
    )
    assert.equal(slashDamage, damage, `items: ${items}`)
  }
})

test("only physical damage counts as blocked", () => {
  for (const { attackType, damage } of [
    { attackType: AttackType.PHYSICAL, damage: (400 + 500) / 2 },
    { attackType: AttackType.SPECIAL, damage: 400 / 2 },
    { attackType: AttackType.TRUE, damage: 400 / 2 }
  ]) {
    const slashDamage = slashDamageAfter(({ battle, terrakion, block }) => {
      block(400)
      battle.damage(terrakion, 1000, attackType)
    })
    assert.equal(slashDamage, damage, AttackType[attackType])
  }
})

test("attacks that Terrakion avoids entirely do not count as blocked", () => {
  for (const { name, avoid } of [
    {
      name: "Protect",
      avoid: ({ status }: PokemonEntity) => status.triggerProtect(3000)
    },
    {
      name: "dodge",
      avoid: ({ status }: PokemonEntity) => {
        status.flyawayDodge = true
      }
    },
    {
      name: "Reflect",
      avoid: ({ status }: PokemonEntity) => status.triggerReflect(3000)
    },
    {
      // the attack deals special damage instead
      name: "Wonder Room",
      avoid: ({ effects }: PokemonEntity) => effects.add(EffectEnum.WONDER_ROOM)
    }
  ]) {
    for (const avoided of [false, true]) {
      const slashDamage = slashDamageAfter((setup) => {
        setup.block(400)
        if (avoided) avoid(setup.terrakion)
        attack(setup, 1000)
      })
      assert.equal(
        slashDamage,
        avoided ? 400 / 2 : (400 + 500) / 2,
        `${name}: ${avoided}`
      )
    }
  }
})

test("the damage that Shiny Charm prevents does not count as blocked", () => {
  for (const { items, damage } of [
    // the DEF blocks 500 of each hit
    { items: [], damage: (500 + 500) / 2 },
    // only the DEF against the first hit counts: the charm prevents the rest of
    // this hit, then protects from the second one
    { items: [Item.SHINY_CHARM], damage: 500 / 2 }
  ]) {
    const slashDamage = slashDamageAfter(({ battle, terrakion }) => {
      terrakion.hp = 3100 // the first hit goes below 30% of the 10000 max HP
      battle.damage(terrakion, 1000, AttackType.PHYSICAL)
      battle.damage(terrakion, 1000, AttackType.PHYSICAL)
      const prevented = items.length > 0
      assert.equal(terrakion.status.protect, prevented)
      assert.equal(terrakion.hp, prevented ? 3100 : 2100)
    }, items)
    assert.equal(slashDamage, damage, `items: ${items}`)
  }
})

test("the damage absorbed by a shield does not count as blocked, but the DEF still does", () => {
  for (const shield of [0, 5000]) {
    const slashDamage = slashDamageAfter(({ battle, terrakion }) => {
      if (shield) terrakion.addShield(shield, terrakion, 0, false)
      battle.damage(terrakion, 1000, AttackType.PHYSICAL)
      assert.equal(terrakion.hp, shield ? 10000 : 9500)
      assert.equal(terrakion.shield, shield ? shield - 500 : 0)
    })
    assert.equal(slashDamage, 250, `shield: ${shield}`)
  }
})

test("the critical damage that Terrakion negates does not count as blocked", () => {
  const { critDamageReductionPercent } = EffectConfigs.DIAMOND_STORM
  for (const { name, items, effects, received } of [
    { name: "critical hit", items: [], effects: [], received: 2000 },
    {
      name: "Rocky Helmet",
      items: [Item.ROCKY_HELMET],
      effects: [],
      received: 1000
    },
    {
      name: "Rock synergy",
      items: [],
      effects: [EffectEnum.DIAMOND_STORM],
      received: 1000 + 1000 * (1 - critDamageReductionPercent / 100)
    }
  ]) {
    const slashDamage = slashDamageAfter((setup) => {
      effects.forEach((effect) => setup.terrakion.effects.add(effect))
      attack(setup, 1000, 100)
    }, items)
    // the DEF blocks half of the damage left after the critical reduction
    assert.equal(slashDamage, received / 2 / 2, name)
  }
})

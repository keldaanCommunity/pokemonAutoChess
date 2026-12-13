import assert from "node:assert/strict"
import test from "node:test"
import PokemonFactory from "../../models/pokemon-factory"
import { EffectEnum } from "../../types/enum/Effect"
import { AttackType, Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Weather } from "../../types/enum/Weather"
import { Board } from "../board"
import { PokemonEntity } from "../pokemon-entity"
import type Simulation from "../simulation"
import { loadedDiceOnAttackEffect } from "./items"
import { FlyingProtectionEffect } from "./synergies"

function setup(targetName: Pkm = Pkm.YVELTAL) {
  const board = new Board(8, 8)
  const simulation = {
    board,
    weather: Weather.NEUTRAL,
    room: { state: { time: 0 } },
    blueAbilitiesCast: [],
    redAbilitiesCast: [],
    blueTeam: new Map(),
    redTeam: new Map(),
    blueEffects: new Set(),
    redEffects: new Set(),
    hasPokemonId(this: Simulation, id: string) {
      return this.blueTeam.has(id) || this.redTeam.has(id)
    },
    applySynergyEffects() {},
    applyItemsEffects() {},
    broadcastToSpectators() {}
  } as unknown as Simulation
  const create = (name: Pkm, x: number, y: number, team: Team) => {
    const pokemon = PokemonFactory.createPokemonFromName(name)
    const entity = new PokemonEntity(pokemon, x, y, team, simulation)
    board.setEntityOnCell(x, y, entity)
    return entity
  }
  const pokemon = create(targetName, 3, 3, Team.BLUE_TEAM)
  const damage = (amount: number) =>
    pokemon.handleDamage({
      damage: amount,
      attackType: AttackType.TRUE,
      attacker: null,
      board,
      shouldTargetGainMana: false
    })
  return { board, create, damage, pokemon }
}

test("Flyaway dodge avoids all basic attack damage and expires", () => {
  const { pokemon, board, create } = setup(Pkm.PIDGEOT)
  const attacker = create(Pkm.MAGIKARP, 7, 7, Team.RED_TEAM)
  attacker.effects.add(EffectEnum.SPECIAL_ATTACKS)
  attacker.items.add(Item.RED_ORB)
  const hp = pokemon.hp

  pokemon.status.triggerFlyawayDodge(2000)
  attacker.state.attack(attacker, board, pokemon)
  assert.equal(pokemon.hp, hp)
  assert.equal(pokemon.count.dodgeCount, 1)

  pokemon.status.updateFlyawayDodge(1999)
  assert.equal(pokemon.status.flyawayDodge, true)
  pokemon.status.updateFlyawayDodge(1)
  assert.equal(pokemon.status.flyawayDodge, false)
  attacker.state.attack(attacker, board, pokemon)
  assert.ok(pokemon.hp < hp)
})

test("Flyaway dodge follows the normal attack dodge exceptions", () => {
  for (const bypass of ["xray", "lock-on"] as const) {
    const { pokemon, board, create } = setup(Pkm.PIDGEOT)
    const attacker = create(Pkm.MAGIKARP, 7, 7, Team.RED_TEAM)
    if (bypass === "xray") {
      attacker.items.add(Item.XRAY_VISION)
    } else {
      attacker.effects.add(EffectEnum.LOCK_ON)
    }

    pokemon.status.triggerFlyawayDodge(2000)
    const hp = pokemon.hp
    attacker.state.attack(attacker, board, pokemon)
    assert.ok(pokemon.hp < hp, bypass)
  }
})

test("Flyaway dodge only avoids attacks, not direct ability damage", () => {
  const { pokemon, board, create } = setup(Pkm.PIDGEOT)
  const attacker = create(Pkm.MAGIKARP, 7, 7, Team.RED_TEAM)
  pokemon.status.triggerFlyawayDodge(2000)

  const result = pokemon.handleSpecialDamage(
    20,
    board,
    AttackType.SPECIAL,
    attacker,
    false
  )

  assert.ok(result.takenDamage > 0)
})

test("Flying flyaway dodge cannot trigger in cocoon form, but remains available after healing", () => {
  for (const tier of [EffectEnum.TAILWIND, EffectEnum.FEATHER_DANCE]) {
    const { pokemon: yveltal, damage, create } = setup()
    create(Pkm.MAGIKARP, 7, 7, Team.RED_TEAM)
    const flying = new FlyingProtectionEffect(tier)
    yveltal.effects.add(tier)
    yveltal.effectsSet.add(flying)

    assert.equal(damage(210).takenDamage, 210)
    assert.equal(yveltal.hp, 90)
    assert.equal(yveltal.name, Pkm.YVELTAL)
    yveltal.status.paralysis = true
    assert.equal(damage(46).takenDamage, 46)
    assert.equal(yveltal.hp, 44)
    assert.equal(yveltal.name, Pkm.YVELTAL_COCOON)
    yveltal.status.paralysis = false
    const position = [yveltal.positionX, yveltal.positionY]
    assert.equal(damage(1).takenDamage, 1)
    assert.equal(yveltal.hp, 43)
    assert.equal(flying.flyingProtection, 1)
    assert.deepEqual([yveltal.positionX, yveltal.positionY], position)

    yveltal.handleHeal(107, yveltal, 0, false)
    assert.equal(yveltal.name, Pkm.YVELTAL)
    assert.equal(flying.flyingProtection, 1)
    assert.equal(damage(107).takenDamage, 0)
    assert.equal(yveltal.name, Pkm.YVELTAL)
    assert.equal(flying.flyingProtection, 0)
    assert.equal(yveltal.status.flyawayDodge, tier === EffectEnum.FEATHER_DANCE)
  }
})

test("Higher Flying tiers dodge hits that would drop Yveltal below 50% and 20%", () => {
  for (const tier of [EffectEnum.MAX_AIRSTREAM, EffectEnum.SKYDIVE]) {
    const { pokemon: yveltal, damage, board, create } = setup()
    yveltal.status.enrageDelay = 10000
    create(Pkm.MAGIKARP, 7, 7, Team.RED_TEAM)
    const flying = new FlyingProtectionEffect(tier)
    yveltal.effects.add(tier)
    yveltal.effectsSet.add(flying)

    assert.equal(damage(150).takenDamage, 150)
    assert.equal(flying.flyingProtection, 2)
    assert.equal(damage(1).takenDamage, 0)
    assert.equal(yveltal.hp, 150)
    assert.equal(yveltal.name, Pkm.YVELTAL)
    assert.equal(flying.flyingProtection, 1)
    assert.equal(yveltal.status.flyawayDodge, true)
    assert.notDeepEqual([yveltal.positionX, yveltal.positionY], [3, 3])
    assert.equal(yveltal.status.skydiving, tier === EffectEnum.SKYDIVE)

    yveltal.status.updateFlyawayDodge(2000)
    assert.equal(yveltal.status.flyawayDodge, false)
    if (tier === EffectEnum.SKYDIVE) {
      yveltal.update(1000, board, undefined)
      assert.equal(yveltal.status.skydiving, false)
    }
    assert.equal(damage(90).takenDamage, 90)
    assert.equal(yveltal.hp, 60)
    assert.equal(flying.flyingProtection, 1)
    assert.equal(damage(1).takenDamage, 0)
    assert.equal(yveltal.hp, 60)
    assert.equal(yveltal.name, Pkm.YVELTAL)
    assert.equal(flying.flyingProtection, 0)
    assert.equal(yveltal.status.flyawayDodge, true)
  }
})

test("Yveltal cocoons on crossing below 20% after spending its last Flying charge", () => {
  for (const tier of [EffectEnum.TAILWIND, EffectEnum.FEATHER_DANCE]) {
    const { pokemon: yveltal, damage, create } = setup()
    create(Pkm.MAGIKARP, 7, 7, Team.RED_TEAM)
    const flying = new FlyingProtectionEffect(tier)
    yveltal.effects.add(tier)
    yveltal.effectsSet.add(flying)

    assert.equal(damage(240).takenDamage, 240)
    assert.equal(damage(1).takenDamage, 0)
    assert.equal(yveltal.hp, 60)
    assert.equal(yveltal.name, Pkm.YVELTAL)
    assert.equal(flying.flyingProtection, 0)
    yveltal.status.updateFlyawayDodge(2000)
    assert.equal(damage(1).takenDamage, 1)
    assert.equal(yveltal.hp, 59)
    assert.equal(yveltal.name, Pkm.YVELTAL_COCOON)
    assert.equal(damage(20).takenDamage, 20)
    assert.equal(yveltal.hp, 39)
    assert.equal(flying.flyingProtection, 0)
  }
})

test("Flying dodges a lethal hit from above the threshold before Yveltal can cocoon", () => {
  for (const tier of [EffectEnum.TAILWIND, EffectEnum.MAX_AIRSTREAM]) {
    const { pokemon: yveltal, damage } = setup()
    const flying = new FlyingProtectionEffect(tier)
    yveltal.effects.add(tier)
    yveltal.effectsSet.add(flying)
    const charges = flying.flyingProtection
    // Flying cannot dodge damage of at least max HP, so start below it.
    yveltal.hp = 200
    assert.deepEqual(damage(250), { death: false, takenDamage: 0 })
    assert.equal(yveltal.hp, 200)
    assert.equal(yveltal.name, Pkm.YVELTAL)
    assert.equal(flying.flyingProtection, charges - 1)
  }
})

test("Lock-On and X-Ray attacks land in full on the hit that triggers a Flying escape", () => {
  for (const tier of [
    EffectEnum.TAILWIND,
    EffectEnum.FEATHER_DANCE,
    EffectEnum.MAX_AIRSTREAM,
    EffectEnum.SKYDIVE
  ]) {
    for (const bypass of ["xray", "lock-on"] as const) {
      const hit = (withFlying: boolean) => {
        const { pokemon, board, create } = setup(Pkm.PIDGEOT)
        const attacker = create(Pkm.MAGIKARP, 7, 7, Team.RED_TEAM)
        const flying = new FlyingProtectionEffect(tier)
        if (withFlying) {
          flying.flyingProtection = 1
          pokemon.effects.add(tier)
          pokemon.effectsSet.add(flying)
        }
        if (bypass === "xray") {
          attacker.items.add(Item.XRAY_VISION)
          attacker.items.add(Item.RED_ORB) // splits the hit into two damage types
        } else {
          attacker.effects.add(EffectEnum.LOCK_ON)
        }
        attacker.critChance = 0
        attacker.atk = Math.ceil(pokemon.maxHP * 0.05)
        pokemon.hp = Math.ceil(pokemon.maxHP * 0.21)
        attacker.state.attack(attacker, board, pokemon)
        assert.equal(attacker.effects.has(EffectEnum.LOCK_ON), false)
        return { pokemon, flying }
      }

      const unprotected = hit(false)
      const { pokemon, flying } = hit(true)
      assert.equal(flying.flyingProtection, 0, `${tier} ${bypass} escapes`)
      assert.equal(pokemon.hp, unprotected.pokemon.hp, `${tier} ${bypass}`)
      pokemon.update(16, pokemon.simulation.board, undefined)
      assert.notDeepEqual([pokemon.positionX, pokemon.positionY], [3, 3])
    }
  }
})

test("Loaded Dice bounces from where the target was hit, not where it flew to", (t) => {
  t.mock.method(Math, "random", () => 0)
  const { pokemon, board, create } = setup(Pkm.PIDGEOT)
  const attacker = create(Pkm.MAGIKARP, 3, 2, Team.RED_TEAM)
  const neighbor = create(Pkm.MAGIKARP, 4, 3, Team.BLUE_TEAM)
  attacker.effectsSet.add(loadedDiceOnAttackEffect)
  attacker.critChance = 0
  pokemon.effects.add(EffectEnum.TAILWIND)
  pokemon.effectsSet.add(new FlyingProtectionEffect(EffectEnum.TAILWIND))
  pokemon.hp = Math.ceil(pokemon.maxHP * 0.21)
  attacker.atk = Math.ceil(pokemon.maxHP * 0.05)
  const hp = pokemon.hp
  const neighborHp = neighbor.hp

  attacker.setTarget(pokemon)
  attacker.state.attack(attacker, board, pokemon)

  assert.notDeepEqual([pokemon.positionX, pokemon.positionY], [3, 3])
  assert.equal(pokemon.hp, hp)
  assert.ok(neighbor.hp < neighborHp)
})

import assert from "node:assert/strict"
import { test } from "node:test"
import Player from "../../models/colyseus-models/player"
import { Transfer } from "../../types"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { GamePhaseState, Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { Weather } from "../../types/enum/Weather"
import { removeFromArray } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import { AbilityStrategies } from "../abilities/abilities"
import { castAbility } from "../abilities/cast"
import {
  abilityBroadcasts,
  createTestBattle,
  createTestPickPhase,
  noDamage,
  seededRandom,
  statsOf
} from "../test-helpers"
import { MachRibbonEffect } from "./items"

test("Punching Glove, Scope Lens and Electirizer need the attack to land (6c7acd09e, 5de2e3f71)", () => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM, {
    items: [Item.PUNCHING_GLOVE, Item.SCOPE_LENS, Item.ELECTIRIZER]
  })
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  attacker.critChance = 100 // Scope Lens steals PP on crits
  attacker.count.attackCount = 3 // Electirizer paralyzes every 3 attacks
  target.pp = 50
  target.status.flyawayDodge = true // the attack is dodged

  attacker.state.attack(attacker, battle.board, target)

  assert.equal(target.hp, target.maxHP, "no Punching Glove damage")
  assert.equal(target.pp, 50, "no PP stolen")
  assert.equal(target.status.paralysis, false)
})

test("Big Eater Belt takes back the buff it gave, and no more (3bde70308)", () => {
  const battle = createTestBattle()
  const holder = battle.spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM, {
    items: [Item.BIG_EATER_BELT]
  })
  const atk = holder.atk

  holder.addAttack(5, holder, 0, false)
  assert.equal(holder.atk, atk + 6, "5 x 1.25, rounded down")
  holder.addAttack(-5, holder, 0, false)

  assert.equal(holder.atk, atk)
})

test("Mach Ribbon takes back the speed it gave when it is lost (03140594d)", () => {
  const battle = createTestBattle()
  const holder = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const speed = holder.speed
  holder.addItem(Item.MACH_RIBBON)
  const ribbon = [...holder.effectsSet].find(
    (effect) => effect instanceof MachRibbonEffect
  )
  assert.ok(ribbon)
  ribbon.update(3000, holder, battle.board)
  ribbon.update(3000, holder, battle.board)

  holder.removeItem(Item.MACH_RIBBON)

  assert.equal(holder.speed, speed)
})

test("Odd Keystone changes the curse and status durations only in Murky weather (c8b8a2e24)", () => {
  const durations = (weather: Weather, keystones: number) => {
    const battle = createTestBattle({ weather })
    const unit = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    for (let i = 0; i < keystones; i++) {
      battle.bluePlayer.items.push(Item.ODD_KEYSTONE)
    }
    unit.status.triggerSilence(3000, unit)
    unit.status.triggerCurse(5000, unit)
    return {
      silence: unit.status.silenceCooldown,
      curse: unit.status.curseCooldown
    }
  }

  assert.deepEqual(durations(Weather.NEUTRAL, 1), durations(Weather.NEUTRAL, 0))

  const murky = durations(Weather.MURKY, 0)
  const withKeystone = durations(Weather.MURKY, 1)
  assert.ok(withKeystone.silence < murky.silence, "shorter statuses")
  assert.equal(withKeystone.curse, murky.curse + 1000, "longer curse")
})

test("Smelly Clay lowers the poison chance only in Smog weather (66c23923a)", (t) => {
  t.mock.method(Math, "random", () => 0)
  for (const weather of [Weather.NEUTRAL, Weather.SMOG]) {
    const battle = createTestBattle({ weather })
    const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
    attacker.effects.add(EffectEnum.POISONOUS) // 30% poison chance
    battle.redPlayer.items.push(Item.SMELLY_CLAY, Item.SMELLY_CLAY) // -30%

    attacker.onHit({
      target,
      board: battle.board,
      totalTakenDamage: 10,
      physicalDamage: 10,
      specialDamage: 0,
      trueDamage: 0
    })

    assert.equal(
      target.status.poisonStacks > 0,
      weather !== Weather.SMOG,
      weather
    )
  }
})

test("losing Air Balloon or Heavy-Duty Boots keeps the board effect immunity given by the other (574a42445, 8f2c75e95)", () => {
  const battle = createTestBattle()
  const items = [Item.AIR_BALLOON, Item.HEAVY_DUTY_BOOTS]
  for (const [x, lost] of items.entries()) {
    const unit = battle.spawn(Pkm.MAGIKARP, x, 1, Team.BLUE_TEAM, { items })
    assert.ok(unit.effects.has(EffectEnum.IMMUNITY_BOARD_EFFECTS))

    unit.removeItem(lost)
    assert.ok(unit.effects.has(EffectEnum.IMMUNITY_BOARD_EFFECTS), lost)

    unit.removeItem(items[1 - x])
    assert.equal(unit.effects.has(EffectEnum.IMMUNITY_BOARD_EFFECTS), false)
  }

  const balloon = battle.spawn(Pkm.MAGIKARP, 5, 1, Team.BLUE_TEAM, {
    items: [Item.AIR_BALLOON]
  })
  assert.ok(balloon.effects.has(EffectEnum.IMMUNITY_BOARD_EFFECTS))
})

test("losing an item keeps the type that another held item gives (37dba0067)", () => {
  const battle = createTestBattle({
    blue: [
      {
        name: Pkm.MAGIKARP,
        x: 0,
        y: 1,
        items: [Item.FIRE_STONE, Item.MAGMARIZER]
      }
    ]
  })
  const [unit] = battle.blueUnits()
  assert.ok(unit.types.has(Synergy.FIRE))

  unit.removeItem(Item.FIRE_STONE)
  assert.ok(unit.types.has(Synergy.FIRE), "Magmarizer still gives FIRE")

  unit.removeItem(Item.MAGMARIZER)
  assert.equal(unit.types.has(Synergy.FIRE), false)
})

test("Lucky Punch does nothing out of its 5% chance (563e429fe)", (t) => {
  for (const random of [0, 0.5]) {
    const battle = createTestBattle()
    const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM, {
      items: [Item.LUCKY_PUNCH]
    })
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
    t.mock.method(Math, "random", () => random)

    attacker.state.attack(attacker, battle.board, target)

    const punched = abilityBroadcasts(battle.broadcasts).some(
      (b) => b.skill === "FOCUS_PUNCH"
    )
    if (random < 0.05) {
      assert.ok(punched, "in its 5% chance")
    } else {
      assert.equal(punched, false)
      assert.deepEqual(
        [target.positionX, target.positionY],
        [3, 2],
        "not pushed"
      )
      assert.deepEqual([attacker.positionX, attacker.positionY], [3, 1])
    }
    t.mock.restoreAll()
  }
})

test("a Surfboard given to a Pikachu holding 3 items does not turn it into Pikachu Surfer (d540447b4)", () => {
  for (const held of [[], [Item.MYSTIC_WATER, Item.CHARCOAL, Item.MAGNET]]) {
    const { player, units, drop } = createTestPickPhase([
      { name: Pkm.PIKACHU, x: 0, y: 1, items: held }
    ])
    player.items.push(Item.SURFBOARD)

    drop(Item.SURFBOARD, units[0])

    const [unit] = schemaValues(player.board)
    const full = held.length === 3
    assert.equal(unit.name, full ? Pkm.PIKACHU : Pkm.PIKACHU_SURFER)
    assert.equal(player.items.includes(Item.SURFBOARD), full)
  }
})

test("a Surfboard turns a Pikachu into a single Pikachu Surfer, which holds it (9622e9cbd)", () => {
  const { player, units, drop } = createTestPickPhase([
    { name: Pkm.PIKACHU, x: 0, y: 1, items: [Item.MYSTIC_WATER] }
  ])
  player.items.push(Item.SURFBOARD)

  drop(Item.SURFBOARD, units[0])

  const board = schemaValues(player.board)
  assert.deepEqual(
    board.map((p) => p.name),
    [Pkm.PIKACHU_SURFER]
  )
  assert.deepEqual(schemaValues(board[0].items).sort(), [
    Item.MYSTIC_WATER,
    Item.SURFBOARD
  ])
  assert.deepEqual([...player.items], [])
})

test("a Rare Candy does not Mega Evolve a Pokemon (309edabec)", () => {
  const { player, units, drop } = createTestPickPhase([
    { name: Pkm.ABSOL, x: 0, y: 1 }
  ])
  player.items.push(Item.RARE_CANDY)

  drop(Item.RARE_CANDY, units[0])

  const [unit] = schemaValues(player.board)
  assert.equal(unit.name, Pkm.ABSOL)
  assert.ok(player.items.includes(Item.RARE_CANDY))
})

test("a Mega Stone Mega Evolves Rayquaza, whose evolution rule is the Green Orb item (f30e8bf23)", () => {
  const { state, player, units, drop } = createTestPickPhase([
    { name: Pkm.RAYQUAZA, x: 0, y: 1 }
  ])
  state.phase = GamePhaseState.PICK
  player.items.push(Item.MEGA_STONE)

  drop(Item.MEGA_STONE, units[0])

  const [unit] = schemaValues(player.board)
  assert.equal(unit.name, Pkm.MEGA_RAYQUAZA)
  assert.equal(player.items.includes(Item.MEGA_STONE), false)
})

test("a TM taught over another one gives the previous TM back (ecdd661ed, 5fb6d8cfe, 9c85366f6)", () => {
  const { player, units, drop } = createTestPickPhase([
    { name: Pkm.ABRA, x: 0, y: 1 }
  ])
  const [abra] = units
  player.items.push(Item.TM_RAGE, Item.TM_COUNTER)

  drop(Item.TM_RAGE, abra)
  drop(Item.TM_COUNTER, abra)

  assert.equal(abra.tm, "COUNTER")
  assert.deepEqual([...player.items], [Item.TM_RAGE])
})

for (const [item, name, form] of [
  [Item.METEORITE, Pkm.DEOXYS, Pkm.DEOXYS_ATTACK],
  [Item.ROTOM_CATALOG, Pkm.ROTOM, Pkm.ROTOM_HEAT]
] as const) {
  test(`${item}: only one form change at a time (fa125f9d2)`, () => {
    const { player, units, drop } = createTestPickPhase([
      { name, x: 0, y: 1 },
      { name, x: 1, y: 1 }
    ])
    player.items.push(item, item)

    drop(item, units[0])
    drop(item, units[1])

    assert.equal(player.choices.length, 1)
    assert.equal(player.choices[0].type, "form_change")
  })

  test(`${item}: no form change for a unit that left the board (fa125f9d2)`, () => {
    const { player, units, drop } = createTestPickPhase([{ name, x: 0, y: 1 }])
    player.items.push(item)
    drop(item, units[0])
    const [choice] = player.choices

    player.board.delete(units[0].id) // sold before the choice is made
    choice.onChoice?.(1)

    assert.equal(player.board.size, 0)
    assert.equal(
      schemaValues(player.board).some((p) => p.name === form),
      false
    )
  })
}

test("Recycle Ticket gives back a Helix Fossil, not the generic Fossil Stone (1c983dbc0)", () => {
  const { player, units, drop } = createTestPickPhase([
    { name: Pkm.GEODUDE, x: 0, y: 1 }
  ])
  const [geodude] = units
  player.items.push(Item.OLD_AMBER, Item.WATER_STONE)
  drop(Item.OLD_AMBER, geodude) // crafted from 2 Fossil Stones
  drop(Item.WATER_STONE, geodude) // Fossil Stone + Mystic Water
  assert.deepEqual(schemaValues(geodude.items).sort(), [
    Item.OLD_AMBER,
    Item.WATER_STONE
  ])

  player.items.push(Item.RECYCLE_TICKET)
  drop(Item.RECYCLE_TICKET, geodude)

  assert.equal(geodude.items.size, 0)
  assert.deepEqual([...player.items].sort(), [
    Item.HELIX_FOSSIL,
    Item.HELIX_FOSSIL,
    Item.HELIX_FOSSIL,
    Item.MYSTIC_WATER
  ])
})

test("a unit made 3 stars by a Star Piece counts for the pink Mission Order (f1200bd6d)", (t) => {
  const completed = t.mock.method(
    Player.prototype,
    "completeMissionOrder",
    // like the real one, without its delayed reward
    function (this: Player, missionOrder: Item) {
      removeFromArray(this.items, missionOrder)
    }
  ).mock
  const { player, units, drop } = createTestPickPhase([
    { name: Pkm.CHARIZARD, x: 0, y: 1 },
    { name: Pkm.BLASTOISE, x: 1, y: 1 },
    { name: Pkm.VENUSAUR, x: 2, y: 1 },
    { name: Pkm.PIDGEOTTO, x: 3, y: 1 }
  ])
  player.items.push(Item.MISSION_ORDER_PINK, Item.STAR_PIECE)
  player.updateSynergies()
  assert.equal(completed.callCount(), 0, "3 units with 3 stars")

  drop(Item.STAR_PIECE, units[3])

  assert.deepEqual(
    completed.calls.map((call) => call.arguments[0]),
    [Item.MISSION_ORDER_PINK]
  )
})

test("a Ball thrown at an enemy scales with AP (24fd51586)", (t) => {
  const ballDamage = (ap: number) => {
    const battle = createTestBattle()
    // no Field ally to catch the ball: it is thrown at the furthest enemy
    const thrower = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM, {
      items: [Item.BALL],
      ap
    })
    const enemy = battle.spawn(Pkm.SNORLAX, 7, 5, Team.RED_TEAM)
    const hits = t.mock.method(enemy, "handleDamage", noDamage)

    castAbility(
      AbilityStrategies[Ability.HARDEN],
      thrower,
      battle.board,
      null,
      false
    )
    battle.advance(5000)

    assert.equal(hits.mock.callCount(), 1)
    return hits.mock.calls[0].arguments[0]!.damage
  }

  const damage = ballDamage(0)
  assert.ok(damage > 0)
  // twice the damage with 100 AP, give or take the rounding
  assert.ok(Math.abs(ballDamage(100) - 2 * damage) <= 1)
})

test("with Razor Fang, the second hit of Loaded Dice breaks the armor too (62d7c67ca)", (t) => {
  t.mock.method(Math, "random", () => 0) // the dice always give a second hit
  for (const razorFang of [false, true]) {
    const battle = createTestBattle()
    const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM, {
      items: razorFang
        ? [Item.LOADED_DICE, Item.RAZOR_FANG]
        : [Item.LOADED_DICE]
    })
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
    const next = battle.spawn(Pkm.SNORLAX, 4, 2, Team.RED_TEAM) // next to it
    attacker.setTarget(target)

    attacker.state.attack(attacker, battle.board, target)

    assert.equal(target.status.armorReduction, razorFang)
    assert.equal(next.status.armorReduction, razorFang)
  }
})

test("after a resurrection, a unit holding a Wonder Box gets back the stats of the items it rolled, not of new ones (c3834a444)", (t) => {
  // rolls Choice Specs and Punching Glove: nothing that acts on death
  t.mock.method(Math, "random", seededRandom(3))
  const battle = createTestBattle()
  const unit = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM, {
    items: [Item.WONDER_BOX]
  })
  const rolled = schemaValues(unit.items)
  const stats = statsOf(unit)
  assert.equal(rolled.length, 2)

  unit.status.addResurrection(unit)
  battle.knockOut(unit)
  unit.status.updateResurrecting(10000, unit)

  assert.ok(unit.hp > 0)
  assert.deepEqual(schemaValues(unit.items), rolled)
  assert.deepEqual(statsOf(unit), stats)
})

test("a unit losing its Running Shoes during a fight keeps the SPEED gained by moving, but gains no more", () => {
  for (const lost of [false, true]) {
    const battle = createTestBattle()
    const runner = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM, {
      items: [Item.RUNNING_SHOES]
    })
    const { speed } = battle.spawn(Pkm.MAGIKARP, 7, 0, Team.BLUE_TEAM) // no item
    const speedWithShoes = runner.speed
    runner.moveTo(1, 0, battle.board, false)
    runner.moveTo(2, 0, battle.board, false)
    if (lost) runner.removeItem(Item.RUNNING_SHOES) // stolen or knocked off

    runner.moveTo(3, 0, battle.board, false)

    assert.equal(
      runner.speed,
      lost ? speed + 10 : speedWithShoes + 15,
      `lost: ${lost}`
    )
  }
})

test("Black Belt gives as shield 33% of the damage dealt by a critical attack, after the damage reduction (acd9b7379)", (t) => {
  t.mock.method(Math, "random", () => 0) // every attack is a crit
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MACHOP, 3, 1, Team.BLUE_TEAM, {
    items: [Item.BLACK_BELT]
  })
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  target.def = 100 // the damage reduction makes a clear difference
  const hp = target.hp
  const shield = attacker.shield // the item stats give some too

  attacker.state.attack(attacker, battle.board, target)

  const dealt = hp - target.hp
  assert.ok(dealt > 0)
  assert.equal(attacker.shield - shield, Math.ceil(0.33 * dealt))
})

test("losing X-Ray Vision or Flame Orb during a fight removes the immunity it gave (bebddb183, 0e69400f3)", () => {
  for (const [item, status] of [
    [Item.XRAY_VISION, "sleep"],
    [Item.FLAME_ORB, "freeze"]
  ] as const) {
    for (const lost of [false, true]) {
      const battle = createTestBattle()
      const holder = battle.spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM, {
        items: [item]
      })
      if (lost) holder.removeItem(item) // stolen or knocked off

      if (status === "sleep") holder.status.triggerSleep(2000, holder)
      else holder.status.triggerFreeze(2000, holder, undefined)

      assert.equal(holder.status[status], lost, `${item} lost: ${lost}`)
    }
  }
})

test("Big Eater Belt adds 25% to a dodge chance, without rounding it to 0 or 1 (38a6e813c)", () => {
  const battle = createTestBattle()
  const [holder, other] = [[Item.BIG_EATER_BELT], []].map((items, i) =>
    battle.spawn(Pkm.MAGIKARP, i, 1, Team.BLUE_TEAM, { items })
  )

  for (const unit of [holder, other]) unit.addDodgeChance(0.2, unit, 0, false)

  assert.equal(other.dodge, 0.2)
  assert.equal(holder.dodge, 0.25)
})

test("the wands also act on the enemy hit by the second hit of Loaded Dice, for 75% of their damage (d41496339)", (t) => {
  t.mock.method(Math, "random", () => 0) // the dice and the wand trigger
  for (const wands of [[], [Item.SLOW_WAND]]) {
    const battle = createTestBattle()
    battle.bluePlayer.items.push(...wands)
    const attacker = battle.spawn(Pkm.CLEFAIRY, 3, 1, Team.BLUE_TEAM, {
      items: [Item.LOADED_DICE]
    })
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
    const next = battle.spawn(Pkm.SNORLAX, 4, 2, Team.RED_TEAM) // next to it
    // the attack itself is physical: the special damage is the one of the wand
    const [onTarget, onNext] = [target, next].map(
      (enemy) => t.mock.method(enemy, "handleSpecialDamage", noDamage).mock
    )
    const damages = (hits: typeof onTarget) =>
      hits.calls.map((call) => call.arguments[0]!)
    attacker.setTarget(target)

    attacker.state.attack(attacker, battle.board, target)

    assert.ok(next.hp < next.maxHP, "the dice gave a second hit")
    assert.equal(damages(onTarget).length, wands.length)
    assert.deepEqual(
      damages(onNext),
      damages(onTarget).map((damage) => 0.75 * damage)
    )
    const slowed = wands.length > 0
    assert.equal(target.status.paralysis, slowed, `wands: ${wands}`)
    assert.equal(next.status.paralysis, slowed, `wands: ${wands}`)
  }
})

test("a Looplet lost during a fight takes back exactly what each of its buffs gave (32575cbd9)", () => {
  const colors = ["pink", "red", "gold", "green", "blue"] as const
  for (const sealed of [...colors.map((color) => [color]), colors]) {
    const battle = createTestBattle()
    sealed.forEach((color) =>
      battle.bluePlayer.atlasManager.unlockedNodes.add(`looplet_${color}_buff`)
    )
    const holder = battle.spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM)
    const stats = () => ({
      ...statsOf(holder),
      luck: holder.luck,
      pp: holder.pp
    })
    const before = stats()

    holder.addItem(Item.LOOPLET)
    assert.notDeepEqual(stats(), before, `${sealed}: no stat gained`)
    holder.removeItem(Item.LOOPLET)

    assert.deepEqual(stats(), before, `${sealed}`)
  }
})

test("the animations of Loaded Dice and Blue Orb do not grow with the AP of the holder (12f7dbe1c, 7b4288acd)", (t) => {
  t.mock.method(Math, "random", () => 0) // the dice always give a second hit
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM, {
    items: [Item.LOADED_DICE, Item.BLUE_ORB],
    ap: 100
  })
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  battle.spawn(Pkm.SNORLAX, 4, 2, Team.RED_TEAM) // next to it
  attacker.setTarget(target)

  attacker.broadcastAbility({ skill: Ability.SPLASH })
  for (let attack = 0; attack < 3; attack++) {
    attacker.state.attack(attacker, battle.board, target) // Blue Orb: the 3rd
  }

  const apOf = (skill: string) => {
    const sent = battle.broadcasts
      .filter((b) => b.type === Transfer.ABILITY)
      .map((b) => b.data as { skill: string; ap: number })
      .filter((b) => b.skill === skill)
    assert.ok(sent.length > 0, `${skill} was broadcast`)
    return [...new Set(sent.map((b) => b.ap))]
  }
  assert.deepEqual(apOf(Ability.SPLASH), [100], "an ability grows with the AP")
  assert.deepEqual(apOf("LOADED_DICE"), [0])
  assert.deepEqual(apOf("LINK_CABLE_link"), [0], "Blue Orb")
})

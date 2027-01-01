import assert from "node:assert/strict"
import { test } from "node:test"
import {
  BOARD_WIDTH,
  GOURMET_COOK_DEFAULT_DURATION,
  SynergyConfigs
} from "../../config"
import PokemonFactory from "../../models/pokemon-factory"
import { getPokemonData } from "../../models/precomputed/precomputed-pokemon-data"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { AttackType, PokemonActionState, Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { ZMoves } from "../../types/enum/ZMoves"
import { isIn } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import { AbilityStrategies } from "../abilities/abilities"
import { castAbility } from "../abilities/cast"
import type { PokemonEntity } from "../pokemon-entity"
import {
  abilityBroadcasts,
  createTestBattle,
  createTestPickPhase,
  statsOf,
  type TestBattle
} from "../test-helpers"
import { PeriodicEffect } from "./effect"
import { drumBeat } from "./passives"

test("Water Spring broadcasts the Mud Bubble animation, whatever the Mudkip's ability (59d8369bf)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.MUDKIP, x: 0, y: 1 }],
    red: [{ name: Pkm.GEODUDE, x: 4, y: 1 }]
  })
  battle.simulation.start()
  const mudkip = battle.blueUnits()[0]
  const enemy = battle.redUnits()[0]
  mudkip.skill = Ability.TACKLE // e.g. taught by a TM
  const pp = mudkip.pp
  battle.broadcasts.length = 0

  castAbility(
    AbilityStrategies[Ability.HARDEN],
    enemy,
    battle.board,
    null,
    false
  )

  assert.equal(mudkip.pp, pp + 5)
  const fromMudkip = abilityBroadcasts(battle.broadcasts).filter(
    (b) => b.positionX === mudkip.positionX && b.positionY === mudkip.positionY
  )
  assert.deepEqual(
    fromMudkip.map((b) => b.skill),
    [Ability.MUD_BUBBLE]
  )
})

for (const [base, transformed] of [
  [Pkm.NECROZMA, Pkm.ULTRA_NECROZMA],
  [Pkm.CHERRIM, Pkm.CHERRIM_SUNLIGHT]
]) {
  test(`${base} becomes a single ${transformed} in the spotlight, with its items, and changes back out of it (9622e9cbd)`, () => {
    const items = [Item.CHOICE_SPECS, Item.SHELL_BELL]
    // on the bench, so the random spotlight of the game can't reach it yet
    const { player, move } = createTestPickPhase([
      { name: base, x: 0, y: 0, items },
      { name: Pkm.ROGGENROLA, x: 6, y: 1 } // the other Light unit
    ])
    player.lightX = 3
    player.lightY = 3
    const lightUnits = () =>
      schemaValues(player.board).filter((p) => p.name !== Pkm.ROGGENROLA)
    const describe = () =>
      lightUnits().map((p) => [p.name, [...p.items.values()]])

    move(lightUnits()[0], 3, 3) // Light turns on with it
    assert.ok(player.synergies.hasSynergyActive(Synergy.LIGHT))
    assert.deepEqual(describe(), [[transformed, items]])

    move(lightUnits()[0], 1, 1)
    assert.deepEqual(describe(), [[base, items]])

    move(lightUnits()[0], 3, 3) // Light was already on
    assert.deepEqual(describe(), [[transformed, items]])
  })
}

test("a Porygon given Light by a Shiny Stone is not in the spotlight (2a528dfe7)", () => {
  const battle = createTestBattle({
    blue: [
      { name: Pkm.PORYGON, x: 0, y: 1, items: [Item.SHINY_STONE] },
      { name: Pkm.ROGGENROLA, x: 3, y: 2 }
    ],
    red: [{ name: Pkm.GEODUDE, x: 0, y: 1 }],
    beforeFight: (blue) => {
      blue.lightX = 3
      blue.lightY = 2
    }
  })
  battle.simulation.start()
  const [porygon, roggenrola] = battle.blueUnits()

  assert.ok(battle.bluePlayer.effects.has(EffectEnum.SHINING_RAY))
  assert.equal(roggenrola.status.light, true, "the unit in the spotlight")
  assert.equal(porygon.inSpotlight, false)
  assert.equal(porygon.status.light, false)
  assert.equal(porygon.effects.has(EffectEnum.SHINING_RAY), false)
})

test("a Porygon that copies Light counts as in the spotlight and gets the Light effect (2a528dfe7)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.PORYGON, x: 0, y: 1 }],
    // Light is the opponent's top synergy: Porygon copies it
    red: [
      { name: Pkm.ROGGENROLA, x: 0, y: 1 },
      { name: Pkm.FINNEON, x: 1, y: 1 },
      { name: Pkm.PATRAT, x: 2, y: 1 }
    ],
    beforeFight: (blue) => {
      blue.lightX = 7
      blue.lightY = 3
    }
  })
  battle.simulation.start()
  const [porygon] = battle.blueUnits()

  assert.ok(porygon.types.has(Synergy.LIGHT))
  assert.equal(porygon.inSpotlight, true)
  assert.equal(porygon.status.light, true)
  assert.ok(porygon.effects.has(EffectEnum.LIGHT_PULSE))
})

test("a Porygon that copies Ghost gets the dodge chance of the Ghost synergy, once (f496ce93a)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.PORYGON, x: 0, y: 1 }],
    // Ghost is the opponent's top synergy: Porygon copies it
    red: [
      { name: Pkm.GASTLY, x: 0, y: 1 },
      { name: Pkm.DUSKULL, x: 1, y: 1 },
      { name: Pkm.MISDREAVUS, x: 2, y: 1 }
    ]
  })
  const [porygon] = battle.blueUnits()
  const dodge = porygon.dodge

  battle.simulation.start()

  assert.ok(porygon.types.has(Synergy.GHOST))
  assert.equal(
    porygon.dodge,
    dodge + SynergyConfigs.GHOST.effectChance.value / 100
  )
})

test("a red Porygon that copies Ground digs the hole under itself (1c862a47d)", () => {
  const battle = createTestBattle({
    // Ground is the opponent's top synergy: Porygon copies it
    blue: [
      { name: Pkm.GEODUDE, x: 0, y: 1 },
      { name: Pkm.DIGLETT, x: 1, y: 1 }
    ],
    red: [{ name: Pkm.PORYGON, x: 5, y: 2 }]
  })

  battle.simulation.start()

  const holes = [...battle.redPlayer.groundHoles]
  const underPorygon = (2 - 1) * BOARD_WIDTH + 5 // row 2 of the red board
  assert.equal(holes[underPorygon], SynergyConfigs.GROUND.maxDepth)
  assert.equal(holes.filter((depth) => depth > 0).length, 1)
})

test("a Finizen that does not come from the board (Gold Mask) does not add a Palafin to the board (8b6cb38b8)", () => {
  const battle = createTestBattle()
  // what Gold Mask does: a new unit, only in the fight
  const finizen = battle.spawn(Pkm.FINIZEN, 3, 2, Team.BLUE_TEAM)
  battle.simulation.start() // alone in its team: turns into a hero at once

  assert.equal(finizen.name, Pkm.PALAFIN_HERO)
  assert.equal(battle.bluePlayer.board.size, 0)
})

test("a Finizen from the board still turns the board unit into Palafin (8b6cb38b8)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.FINIZEN, x: 3, y: 2 }]
  })
  battle.simulation.start()

  assert.deepEqual(
    schemaValues(battle.bluePlayer.board).map((p) => p.name),
    [Pkm.PALAFIN]
  )
})

test("a Finizen that turns into Palafin Hero gains a star (c0791cfdf)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.FINIZEN, x: 3, y: 2 }]
  })
  const [finizen] = battle.blueUnits()
  const stars = finizen.stars

  battle.simulation.start()

  assert.equal(finizen.name, Pkm.PALAFIN_HERO)
  assert.equal(finizen.stars, stars + 1)
})

test("a Palafin Hero brought back by a resurrection does not add another Palafin to the board (0649bea97)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.FINIZEN, x: 3, y: 2 }]
  })
  const [finizen] = battle.blueUnits()
  battle.simulation.start()
  const [palafin] = schemaValues(battle.bluePlayer.board)

  finizen.resurrect()

  assert.equal(finizen.name, Pkm.PALAFIN_HERO)
  assert.deepEqual(schemaValues(battle.bluePlayer.board), [palafin])
})

test("a Palafin Hero brought back by a resurrection keeps its stars and stats", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.FINIZEN, x: 3, y: 2 }]
  })
  const [hero] = battle.blueUnits()
  battle.simulation.start()
  const before = statsOf(hero)

  hero.resurrect()

  assert.deepEqual(statsOf(hero), before)
})

test("a knocked out Finizen does not turn into Palafin Hero when its last ally falls (b53de70ba)", () => {
  for (const knockedOut of [false, true]) {
    const battle = createTestBattle({
      blue: [
        { name: Pkm.FINIZEN, x: 3, y: 2 },
        { name: Pkm.MAGIKARP, x: 4, y: 2 }
      ]
    })
    const [finizen, ally] = battle.blueUnits()
    battle.simulation.start()

    if (knockedOut) battle.knockOut(finizen)
    battle.knockOut(ally)

    if (knockedOut) {
      assert.equal(finizen.name, Pkm.FINIZEN)
      assert.equal(finizen.hp, 0)
    } else {
      assert.equal(finizen.name, Pkm.PALAFIN_HERO, "alive: the last one")
    }
  }
})

test("spawned allies do not count among the 5 knocked out allies that turn Finizen into Palafin Hero (b53de70ba)", () => {
  for (const spawned of [false, true]) {
    const battle = createTestBattle({
      blue: [
        { name: Pkm.FINIZEN, x: 3, y: 2 },
        ...[0, 1, 2, 4, 5, 6].map((x) => ({ name: Pkm.MAGIKARP, x, y: 1 }))
      ]
    })
    const [finizen, ...allies] = battle.blueUnits()
    const fallen = allies.slice(0, 5)
    // e.g. the clones of the Bug synergy, already there when the fight starts
    if (spawned) fallen.forEach((unit) => (unit.isSpawn = true))
    battle.simulation.start()

    fallen.forEach((unit) => battle.knockOut(unit))

    assert.equal(
      finizen.name,
      spawned ? Pkm.FINIZEN : Pkm.PALAFIN_HERO,
      spawned ? "5 spawned allies" : "5 allies"
    )
  }
})

const COOKING_DONE = GOURMET_COOK_DEFAULT_DURATION + 500

// with the chef, 4 Gourmet units: tier 2, 1 Chef Hat and 2 dishes per cook
const KITCHEN = [
  { name: Pkm.MUNCHLAX, x: 1, y: 1 },
  { name: Pkm.LICKITUNG, x: 2, y: 1 },
  { name: Pkm.SLURPUFF, x: 4, y: 1 },
  { name: Pkm.TRUBBISH, x: 5, y: 2 }
]

test("Trubbish eats an apple like a dish: one at a time, without giving Trash (8153a2cab)", () => {
  const { player, units, advance, drop } = createTestPickPhase([
    { name: Pkm.APPLIN, x: 3, y: 1 },
    ...KITCHEN
  ])
  const [applin, , , , trubbish] = units
  const maxHP = trubbish.maxHP

  drop(Item.CHEF_HAT, applin)
  advance(COOKING_DONE)
  const [apple] = player.items
  assert.deepEqual([...player.items], [apple, apple], "Applin cooks 2 apples")

  drop(apple, trubbish)
  drop(apple, trubbish)

  assert.equal(trubbish.maxHP, maxHP + 15)
  assert.deepEqual(schemaValues(trubbish.dishes), [apple])
  assert.deepEqual([...player.items], [apple], "the second apple is refused")
})

for (const [chef, dishes] of [
  [Pkm.APPLIN, "apples"],
  [Pkm.TROPIUS, "Nanab Berries"]
] as const) {
  test(`Trubbish cannot gain max HP endlessly from the ${dishes} a chef gives back (8153a2cab)`, () => {
    const { player, units, advance, drop, move } = createTestPickPhase([
      { name: chef, x: 3, y: 1 },
      ...KITCHEN
    ])
    const [cook, , , , trubbish] = units
    const maxHP = trubbish.maxHP
    drop(Item.CHEF_HAT, cook)
    advance(COOKING_DONE)

    const maxHPAfterEachCycle: number[] = []
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const dish of player.items.filter((i) => i !== Item.CHEF_HAT)) {
        drop(dish, trubbish)
      }
      maxHPAfterEachCycle.push(trubbish.maxHP)
      move(cook, 3, 0) // to the bench: the hat comes off
      move(cook, 3, 1)
      drop(Item.CHEF_HAT, cook) // the dishes not recycled are given back
      advance(COOKING_DONE) // and the chef does not cook again
    }

    const [first, ...next] = maxHPAfterEachCycle
    assert.ok(first > maxHP, "Trubbish recycles what was cooked")
    assert.deepEqual(
      next,
      next.map(() => first)
    )
  })
}

test("a Nanab Berry recycled by Trubbish still counts when the Gourmet tier drops (8153a2cab)", () => {
  const { player, units, advance, drop, move } = createTestPickPhase([
    { name: Pkm.TROPIUS, x: 3, y: 1 },
    ...KITCHEN
  ])
  const [tropius, munchlax, , , trubbish] = units
  const nanabs = () => player.items.filter((i) => i === Item.NANAB_BERRY)
  drop(Item.CHEF_HAT, tropius)
  advance(COOKING_DONE)
  assert.equal(nanabs().length, 2, "Gourmet tier 2: 2 Nanab Berries")

  drop(Item.NANAB_BERRY, trubbish)
  move(munchlax, 1, 0) // Gourmet tier 1: only 1 dish allowed, already recycled
  assert.equal(nanabs().length, 0)

  move(munchlax, 1, 1) // Gourmet tier 2 again: the second dish comes back
  assert.equal(nanabs().length, 1)

  // back to tier 1, the hat taken off and put back: nothing more to give
  move(munchlax, 1, 0)
  move(tropius, 3, 0)
  move(tropius, 3, 1)
  drop(Item.CHEF_HAT, tropius)
  advance(COOKING_DONE)
  assert.equal(nanabs().length, 0)
})

test("Zygarde 100% keeps its stats after a resurrection (1e18b6232)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.ZYGARDE_10, x: 3, y: 2 }],
    beforeFight: (bluePlayer) => {
      // every hole fully dug: 24 cells a second
      for (let i = 0; i < 24; i++) {
        bluePlayer.groundHoles[i] = SynergyConfigs.GROUND.maxDepth
      }
    }
  })
  const [zygarde] = battle.blueUnits()
  const cells = [...zygarde.effectsSet].find(
    (effect) => effect instanceof PeriodicEffect
  )
  assert.ok(cells)
  for (let second = 0; second < 6; second++) {
    cells.update(1000, zygarde, battle.board)
    battle.advance(1000)
  }
  assert.equal(zygarde.name, Pkm.ZYGARDE_100)
  const before = statsOf(zygarde)

  zygarde.resurrect()

  assert.deepEqual(statsOf(zygarde), before)
})

test("Zygarde gains a star when it reaches its 100% form, on top of a Star Piece (c54cf2518)", () => {
  for (const items of [[], [Item.STAR_PIECE]]) {
    const battle = createTestBattle({
      blue: [{ name: Pkm.ZYGARDE_10, x: 3, y: 2, items }],
      beforeFight: (bluePlayer) => {
        // every hole fully dug: 24 cells a second
        for (let i = 0; i < 24; i++) {
          bluePlayer.groundHoles[i] = SynergyConfigs.GROUND.maxDepth
        }
      }
    })
    const [zygarde] = battle.blueUnits()
    const starsWithItems = zygarde.stars
    const cells = [...zygarde.effectsSet].find(
      (effect) => effect instanceof PeriodicEffect
    )
    assert.ok(cells)

    for (let second = 0; second < 6; second++) {
      cells.update(1000, zygarde, battle.board)
      battle.advance(1000)
    }

    assert.equal(zygarde.name, Pkm.ZYGARDE_100)
    assert.equal(zygarde.stars, starsWithItems + 1)
    assert.equal(
      zygarde.stars,
      getPokemonData(Pkm.ZYGARDE_100).stars + items.length
    )
  }
})

for (const [name, form] of [
  [Pkm.MIMIKYU, Pkm.MIMIKYU_BUSTED],
  [Pkm.DARMANITAN, Pkm.DARMANITAN_ZEN],
  [Pkm.GALARIAN_DARMANITAN, Pkm.GALARIAN_DARMANITAN_ZEN]
] as const) {
  test(`${form} keeps its stats after a resurrection, whether it started the fight in this form or not (218970d28, e5f083c5e)`, () => {
    const battle = createTestBattle()
    const transformed = battle.spawn(name, 3, 1, Team.BLUE_TEAM)
    const born = battle.spawn(form, 5, 1, Team.BLUE_TEAM)
    battle.damage(transformed, 0.8 * transformed.hp)
    assert.equal(transformed.name, form)

    for (const unit of [transformed, born]) {
      const before = statsOf(unit)

      unit.resurrect()

      assert.deepEqual(
        statsOf(unit),
        before,
        unit === born ? "born" : "transformed"
      )
    }
  })
}

test("Pirouette Meloetta keeps its form on the bench (646ca8b7d)", () => {
  const { player, units, move } = createTestPickPhase([
    { name: Pkm.MELOETTA, x: 0, y: 1 }
  ])
  const at = (x: number, y: number) =>
    schemaValues(player.board).find(
      (p) => p.positionX === x && p.positionY === y
    )!

  move(units[0], 0, 3)
  assert.equal(at(0, 3).name, Pkm.PIROUETTE_MELOETTA)

  move(at(0, 3), 0, 0) // to the bench
  assert.equal(at(0, 0).name, Pkm.PIROUETTE_MELOETTA)

  move(at(0, 0), 0, 1)
  assert.equal(at(0, 1).name, Pkm.MELOETTA)
})

test("Drummer gives 7 PP to its adjacent allies at 4 stars (f275fb9e2)", () => {
  const battle = createTestBattle()
  const drummer = battle.spawn(Pkm.RILLABOOM, 3, 1, Team.BLUE_TEAM, {
    stars: 4
  })
  const ally = battle.spawn(Pkm.MAGIKARP, 4, 1, Team.BLUE_TEAM)
  const pp = ally.pp

  drumBeat(drummer, battle.board)

  assert.equal(ally.pp, pp + 7)
})

test("the copies made by Mitosis start with half the PP of the unit that split (b92daa371)", () => {
  const battle = createTestBattle()
  const reuniclus = battle.spawn(Pkm.REUNICLUS, 3, 2, Team.BLUE_TEAM)
  reuniclus.pp = 61

  battle.knockOut(reuniclus) // the hit gives some PP too

  const copies = battle.blueUnits().filter((u) => u.name === Pkm.DUOSION)
  const half = Math.floor(reuniclus.pp / 2)
  assert.ok(half > 0)
  assert.deepEqual(
    copies.map((copy) => copy.pp),
    [half, half]
  )
})

test("the opponents of Victini cannot dodge, even with a dodge chance gained during the fight (c6386e8ef)", () => {
  for (const ally of [Pkm.MAGIKARP, Pkm.VICTINI]) {
    const battle = createTestBattle({
      blue: [{ name: ally, x: 3, y: 1 }],
      red: [{ name: Pkm.SNORLAX, x: 3, y: 1 }]
    })
    battle.simulation.start()
    const [opponent] = battle.redUnits()

    opponent.addDodgeChance(0.25, opponent, 0, false)

    assert.equal(opponent.dodge > 0, ally !== Pkm.VICTINI, `against ${ally}`)
  }
})

test("a Pokemon with Comatose holding a Flame Orb is not burned (7d3411593)", () => {
  for (const [name, burned] of [
    [Pkm.SNORLAX, true],
    [Pkm.KOMALA, false]
  ] as const) {
    const battle = createTestBattle({
      blue: [{ name, x: 3, y: 1, items: [Item.FLAME_ORB] }]
    })
    const [holder] = battle.blueUnits()

    assert.equal(holder.status.burn, burned, name)
  }
})

test("Stonjourner gives 100 AP in the spotlight only when Light is active (780eb63d1)", () => {
  for (const lightActive of [false, true]) {
    const battle = createTestBattle({
      blue: [
        { name: Pkm.STONJOURNER, x: 3, y: 2 },
        { name: Pkm.MAGIKARP, x: 4, y: 2 },
        // a second Light unit: Light tier 1
        { name: lightActive ? Pkm.CHINCHOU : Pkm.MAGIKARP, x: 0, y: 1 }
      ],
      beforeFight: (bluePlayer) => {
        bluePlayer.lightX = 3
        bluePlayer.lightY = 2
      }
    })
    const ally = battle.blueUnits()[1]
    const ap = ally.ap

    battle.simulation.start()

    assert.equal(ally.ap - ap, lightActive ? 100 : 50, `Light: ${lightActive}`)
  }
})

for (const [name, gainStack] of [
  [
    Pkm.DUNSPARCE,
    (battle: TestBattle, unit: PokemonEntity, enemy: PokemonEntity) =>
      castAbility(AbilityStrategies[unit.skill], unit, battle.board, enemy)
  ],
  [
    Pkm.POIPOLE,
    (battle: TestBattle, unit: PokemonEntity, enemy: PokemonEntity) =>
      unit.onKill({
        target: enemy,
        board: battle.board,
        attackType: AttackType.PHYSICAL
      })
  ]
] as const) {
  test(`a clone of ${name} still gives its stacks to the original once the original is knocked out (acc09604e)`, () => {
    for (const knockedOut of [false, true]) {
      const battle = createTestBattle({ blue: [{ name, x: 3, y: 1 }] })
      const [original] = battle.blueUnits()
      const boardUnit = original.refToBoardPokemon
      // the copy made by the Bug synergy
      const clone = battle.simulation.addPokemon(
        PokemonFactory.createPokemonFromName(name, battle.bluePlayer),
        4,
        0,
        Team.BLUE_TEAM,
        true
      )
      const enemy = battle.spawn(Pkm.SNORLAX, 4, 1, Team.RED_TEAM)
      if (knockedOut) battle.knockOut(original)
      const { stacks } = boardUnit

      gainStack(battle, clone, enemy)

      assert.equal(boardUnit.stacks, stacks + 1, `knocked out: ${knockedOut}`)
    }
  })
}

test("a Falinks Trooper training on the bench does not join Falinks Brass (b8511bb3a)", () => {
  const falinksWith = (troopers: PokemonActionState[]) => {
    const battle = createTestBattle({
      blue: [
        { name: Pkm.FALINKS_BRASS, x: 3, y: 1 },
        ...troopers.map((_, x) => ({ name: Pkm.FALINKS_TROOPER, x, y: 0 }))
      ],
      beforeFight: (bluePlayer) => {
        schemaValues(bluePlayer.board)
          .filter((p) => p.name === Pkm.FALINKS_TROOPER)
          .forEach((trooper, i) => (trooper.action = troopers[i]))
      }
    })
    const [{ atk, def, shield }] = battle.blueUnits()
    return { atk, def, shield }
  }
  const { IDLE, TRAINING } = PokemonActionState
  const oneTrooper = falinksWith([IDLE])

  assert.ok(oneTrooper.shield > falinksWith([]).shield)
  assert.deepEqual(falinksWith([IDLE, TRAINING]), oneTrooper)
})

for (const [item, kind] of [
  [Item.RICH_MULCH, "Mulch"],
  [Item.AMAZE_MULCH, "Mulch"],
  [null, "TM"]
] as const) {
  test(`Garbodor turns ${item ?? "a TM"} into Trash and max HP (82f407ca1)`, () => {
    const { player, units, drop } = createTestPickPhase([
      { name: Pkm.GARBODOR, x: 3, y: 1 },
      // Human tier 1: a TM
      { name: Pkm.ABRA, x: 0, y: 1 },
      { name: Pkm.MACHOP, x: 1, y: 1 }
    ])
    const [garbodor] = units
    const { maxHP } = garbodor
    const [tm] = player.tms
    if (item) player.items.push(item)
    const recycled = item ?? tm

    drop(recycled, garbodor)

    assert.equal(garbodor.maxHP, maxHP + 30)
    assert.equal(player.items.includes(recycled), false, `${kind} used`)
    assert.ok(player.items.includes(Item.TRASH))
    if (recycled === tm) {
      // so that the Human synergy does not give the TM back
      assert.equal(player.tms.includes(tm), false)
    }
  })
}

test("Vespiquen keeps its Z-Move when it changes row, instead of the order of the row (3bdf6aaa8)", () => {
  for (const zMove of [false, true]) {
    const { player, units, move } = createTestPickPhase([
      { name: Pkm.VESPIQUEN, x: 3, y: 1, items: zMove ? [Item.Z_RING] : [] }
    ])
    const [vespiquen] = units
    if (zMove) player.pickZMove(Item.BUGINIUM_Z, vespiquen.id)
    const { skill } = vespiquen
    assert.equal(isIn(ZMoves, skill), zMove)

    for (const [y, order, range] of [
      [2, Ability.HEAL_ORDER, 2],
      [3, Ability.DEFEND_ORDER, 1],
      [1, Ability.ATTACK_ORDER, 3]
    ] as const) {
      move(vespiquen, 3, y)

      assert.equal(vespiquen.skill, zMove ? skill : order)
      assert.equal(vespiquen.range, range, "the range still follows the row")
    }
  }
})

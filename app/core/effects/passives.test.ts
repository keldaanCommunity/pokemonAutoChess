import assert from "node:assert/strict"
import { test } from "node:test"
import { GOURMET_COOK_DEFAULT_DURATION } from "../../config"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { schemaValues } from "../../utils/schemas"
import { AbilityStrategies } from "../abilities/abilities"
import { castAbility } from "../abilities/cast"
import {
  abilityBroadcasts,
  createTestBattle,
  createTestPickPhase
} from "../test-helpers"

test("Water Spring broadcasts the Mud Bubble animation, whatever the Mudkip's ability (59d8369bf)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.MUDKIP, x: 0, y: 1 }],
    red: [{ name: Pkm.GEODUDE, x: 4, y: 1 }]
  })
  battle.simulation.start()
  const mudkip = schemaValues(battle.simulation.blueTeam)[0]
  const enemy = schemaValues(battle.simulation.redTeam)[0]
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
  const [porygon, roggenrola] = schemaValues(battle.simulation.blueTeam)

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
  const [porygon] = schemaValues(battle.simulation.blueTeam)

  assert.ok(porygon.types.has(Synergy.LIGHT))
  assert.equal(porygon.inSpotlight, true)
  assert.equal(porygon.status.light, true)
  assert.ok(porygon.effects.has(EffectEnum.LIGHT_PULSE))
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

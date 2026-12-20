import assert from "node:assert/strict"
import { test } from "node:test"
import { Transfer } from "../../types"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { AttackType, Team } from "../../types/enum/Game"
import { Dishes, Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { isIn } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import { createTestBattle, type RecordedBroadcast } from "../test-helpers"
import { AbilityStrategies } from "./abilities"
import { castAbility } from "./cast"

/** Ability bugs fixed since 7.0. */

const abilityBroadcasts = (broadcasts: RecordedBroadcast[]) =>
  broadcasts
    .filter((b) => b.type === Transfer.ABILITY)
    .map(
      (b) => b.data as { skill: Ability; positionX: number; positionY: number }
    )

test("Magnetic Absorption damages an adjacent target that it does not need to pull (76ba7c339)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 2, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  const damage = t.mock.method(target, "handleSpecialDamage").mock

  AbilityStrategies[Ability.MAGNETIC_ABSORPTION].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.deepEqual([target.positionX, target.positionY], [3, 3], "not moved")
  assert.equal(damage.callCount(), 1)
  assert.equal(damage.calls[0].arguments[0], 30, "1 star damage")
})

test("Flamethrower always hits its target, even outside of the flame line (8fe299baa)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 2, 2, Team.BLUE_TEAM)
  // a knight's move away: the flame goes diagonally and misses this cell
  const target = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM)
  const damage = t.mock.method(target, "handleSpecialDamage").mock

  AbilityStrategies[Ability.FLAMETHROWER].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.equal(damage.callCount(), 1)
  assert.equal(target.status.burn, true)
})

test("Spectral Thief keeps the crit chance stolen from Stone Edge when the buff ends (16251e06f)", () => {
  const battle = createTestBattle()
  const thief = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const rock = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM)
  const baseCritChance = rock.critChance
  const thiefCritChance = thief.critChance

  AbilityStrategies[Ability.STONE_EDGE].process(rock, battle.board, null, false)
  assert.equal(rock.critChance, baseCritChance + 20)

  AbilityStrategies[Ability.SPECTRAL_THIEF].process(
    thief,
    battle.board,
    rock,
    false
  )
  assert.equal(rock.critChance, baseCritChance, "the crit buff is stolen")
  assert.equal(thief.critChance, thiefCritChance + 20)

  battle.advance(10_050) // Stone Edge ends (10 s at most)

  assert.equal(rock.effects.has(EffectEnum.STONE_EDGE), false)
  assert.equal(rock.critChance, baseCritChance, "not taken a second time")
  assert.equal(thief.critChance, thiefCritChance + 20)
})

test("Sunsteel Strike lands without the skydiving protection, so it takes retaliation damage (f24fb559b)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
  battle.spawn(Pkm.SNORLAX, 4, 4, Team.RED_TEAM)
  battle.spawn(Pkm.SNORLAX, 5, 4, Team.RED_TEAM)

  castAbility(
    AbilityStrategies[Ability.SUNSTEEL_STRIKE],
    caster,
    battle.board,
    null,
    false
  )
  assert.equal(caster.status.skydiving, true, "untargetable while in the air")

  battle.advance(1050) // impact; the AI (which also clears it) does not run
  assert.equal(caster.status.skydiving, false)

  const hp = caster.hp
  caster.handleSpecialDamage(10, battle.board, AttackType.SPECIAL, null, false)
  assert.ok(caster.hp < hp, "the caster can be damaged after landing")
})

test("Hidden Power O never gives the generic BERRIES dish (8672bad79)", (t) => {
  // BERRIES is the last dish: a random value close to 1 picked it
  for (const random of [0, 0.25, 0.5, 0.75, 0.999]) {
    t.mock.method(Math, "random", () => random)
    const battle = createTestBattle({
      blue: [
        { name: Pkm.MAGIKARP, x: 0, y: 1 },
        { name: Pkm.GEODUDE, x: 1, y: 1 },
        { name: Pkm.ODDISH, x: 2, y: 1 }
      ]
    })
    const caster = schemaValues(battle.simulation.blueTeam)[0]

    AbilityStrategies[Ability.HIDDEN_POWER_O].process(
      caster,
      battle.board,
      null,
      false
    )

    battle.bluePlayer.board.forEach((pokemon) => {
      const [dish] = schemaValues(pokemon.dishes)
      assert.ok(dish, `${pokemon.name} got a dish (random ${random})`)
      assert.notEqual(dish, Item.BERRIES, `random ${random}`)
      assert.ok(
        isIn(Dishes, dish) && dish !== Item.HERBA_MYSTICA,
        `${dish} is a specific dish (random ${random})`
      )
    })
    t.mock.restoreAll()
  }
})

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

test("a Surfboard surf broadcasts the Surf animation, not the holder's ability (59d8369bf)", () => {
  const battle = createTestBattle()
  const holder = battle.spawn(Pkm.GEODUDE, 3, 1, Team.BLUE_TEAM, {
    items: [Item.SURFBOARD]
  })
  battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM)

  // what the simulation does when Tidal Wave hits a Surfboard holder
  AbilityStrategies[Ability.SURF].process(holder, battle.board, null, false)

  const skills = abilityBroadcasts(battle.broadcasts).map((b) => b.skill)
  assert.ok(skills.length > 0)
  assert.ok(
    skills.every((skill) => skill === Ability.SURF),
    `broadcast ${skills.join(", ")}`
  )
})

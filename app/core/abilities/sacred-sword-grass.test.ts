import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import type { PokemonEntity } from "../pokemon-entity"
import {
  abilityBroadcasts,
  createTestBattle,
  type TestBattle
} from "../test-helpers"
import { AbilityStrategies } from "./abilities"

function cast(
  battle: TestBattle,
  caster: PokemonEntity,
  target: PokemonEntity
) {
  AbilityStrategies[Ability.SACRED_SWORD_GRASS].process(
    caster,
    battle.board,
    target,
    false
  )
}

/** A unit that survives several casts, without special defense. */
function spawnDummy(battle: TestBattle, x: number, y: number) {
  const dummy = battle.spawn(Pkm.SNORLAX, x, y, Team.RED_TEAM)
  dummy.maxHP = 1000
  dummy.hp = 1000
  dummy.speDef = 0
  return dummy
}

const position = (unit: PokemonEntity) => [unit.positionX, unit.positionY]

test("Virizion dashes behind its target and deals true damage that scales with AP", () => {
  for (const ap of [0, 100]) {
    const battle = createTestBattle()
    const virizion = battle.spawn(Pkm.VIRIZION, 3, 1, Team.BLUE_TEAM, { ap })
    const target = spawnDummy(battle, 3, 2)
    target.def = 50
    target.speDef = 50

    cast(battle, virizion, target)

    assert.deepEqual(position(virizion), [3, 3])
    assert.deepEqual(position(target), [3, 2])
    assert.equal(1000 - target.hp, 50 * (1 + ap / 100))
  }
})

test("Virizion hits its target without moving when there is no room behind it", () => {
  const battle = createTestBattle()
  const virizion = battle.spawn(Pkm.VIRIZION, 3, 4, Team.BLUE_TEAM)
  // the target is on the last row of the board
  const target = spawnDummy(battle, 3, 5)
  for (const x of [2, 4]) spawnDummy(battle, x, 5)

  cast(battle, virizion, target)

  assert.deepEqual(position(virizion), [3, 4])
  assert.equal(target.hp, 950)
})

test("every third cast, Virizion slashes the enemies adjacent to where it lands and heals", () => {
  for (const ap of [0, 100]) {
    const battle = createTestBattle()
    const virizion = battle.spawn(Pkm.VIRIZION, 3, 1, Team.BLUE_TEAM, { ap })
    virizion.maxHP = 1000
    const ally = battle.spawn(Pkm.SNORLAX, 2, 3, Team.BLUE_TEAM)
    const allyHP = ally.hp
    const target = spawnDummy(battle, 3, 2)
    const adjacent = spawnDummy(battle, 4, 4)
    const far = spawnDummy(battle, 6, 3)
    const damage = 50 * (1 + ap / 100)
    const healRatio = 0.5 * (1 + ap / 100)

    for (let nbCasts = 1; nbCasts <= 6; nbCasts++) {
      const slashes = nbCasts % 3 === 0
      battle.board.swapCells(virizion.positionX, virizion.positionY, 3, 1)
      virizion.hp = 100
      target.hp = 1000
      adjacent.hp = 1000
      battle.broadcasts.length = 0

      cast(battle, virizion, target)
      assert.deepEqual(position(virizion), [3, 3])
      battle.advance(500)

      const message = `cast ${nbCasts} with ${ap} AP`
      const slashDamage = slashes ? damage : 0
      assert.equal(1000 - target.hp, damage + slashDamage, message)
      assert.equal(1000 - adjacent.hp, slashDamage, message)
      assert.equal(virizion.hp, 100 + 2 * slashDamage * healRatio, message)
      const slashEvents = abilityBroadcasts(battle.broadcasts).filter(
        ({ data }) => data?.slash
      )
      assert.deepEqual(
        slashEvents.map(({ data }) => data),
        slashes
          ? [
              {
                slash: true,
                targets: [
                  { x: 3, y: 2 },
                  { x: 4, y: 4 }
                ],
                healReceived: 2 * slashDamage * healRatio
              }
            ]
          : [],
        message
      )
    }
    assert.equal(far.hp, 1000)
    assert.equal(ally.hp, allyHP)
  }
})

test("the damage of the dash and of the slash scales with the stars, but not the heal ratio", () => {
  for (const { stars, damage } of [
    { stars: 1, damage: 20 },
    { stars: 2, damage: 35 },
    { stars: 3, damage: 50 },
    { stars: 4, damage: 100 },
    { stars: 5, damage: 100 }
  ]) {
    const battle = createTestBattle()
    const virizion = battle.spawn(Pkm.VIRIZION, 3, 1, Team.BLUE_TEAM, { stars })
    virizion.maxHP = 1000
    virizion.hp = 100
    // the next cast is the third one
    virizion.count.ult = 2
    const target = spawnDummy(battle, 3, 2)
    const message = `${stars} stars`

    cast(battle, virizion, target)
    assert.equal(1000 - target.hp, damage, message)

    battle.advance(500)
    assert.equal(1000 - target.hp, 2 * damage, message)
    // half of the damage, rounded by the heal
    assert.equal(virizion.hp, 100 + Math.round(damage / 2), message)
  }
})

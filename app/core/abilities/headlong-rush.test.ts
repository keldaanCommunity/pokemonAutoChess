import assert from "node:assert/strict"
import test from "node:test"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { HeadlongRushStrategy } from "./headlong-rush"

test("Headlong Rush applies the full effect to the main target, path enemies, and the user", (t) => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM, {
    stars: 3
  })
  // the farthest enemy becomes the main target, whatever target is selected
  const selectedTarget = battle.spawn(Pkm.SNORLAX, 2, 0, Team.RED_TEAM)
  const farthestTarget = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  const pathEnemy = battle.spawn(Pkm.SNORLAX, 1, 1, Team.RED_TEAM)
  const damageCalls = (entity: typeof pokemon) =>
    t.mock.method(entity, "handleSpecialDamage").mock
  const selectedCalls = damageCalls(selectedTarget)
  const farthestCalls = damageCalls(farthestTarget)
  const pathCalls = damageCalls(pathEnemy)
  const { def, speDef } = pokemon

  new HeadlongRushStrategy().process(
    pokemon,
    battle.board,
    selectedTarget,
    false
  )

  assert.equal(selectedCalls.callCount(), 0, "selected target is not hit")
  assert.equal(farthestCalls.callCount(), 1, "main target is hit once")
  assert.equal(farthestCalls.calls[0].arguments[0], 80, "main damage, 3 stars")
  assert.equal(pathCalls.callCount(), 1, "path enemies are hit")
  assert.equal(pathCalls.calls[0].arguments[0], 30, "path damage, 3 stars")

  // the rush crosses the path enemy and the main target: -1 DEF/SPE_DEF each
  assert.equal(pokemon.def, def - 2)
  assert.equal(pokemon.speDef, speDef - 2)

  // the user lands on the free cell behind the main target
  assert.deepEqual([pokemon.positionX, pokemon.positionY], [4, 4])
  assert.notDeepEqual(
    [pathEnemy.positionX, pathEnemy.positionY],
    [1, 1],
    "enemies on the path are pushed aside"
  )
  assert.equal(pathEnemy.cooldown, 500, "pushed enemies are put on cooldown")
})

test("Headlong Rush hits its main target even when the user lands beside it (305a26cf5)", (t) => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM, {
    stars: 3
  })
  const pathEnemy = battle.spawn(Pkm.SNORLAX, 0, 1, Team.RED_TEAM)
  // on the last row: no cell behind it
  const mainTarget = battle.spawn(Pkm.SNORLAX, 0, 5, Team.RED_TEAM)
  const [pathCalls, mainCalls] = [pathEnemy, mainTarget].map(
    (unit) => t.mock.method(unit, "handleSpecialDamage").mock
  )

  new HeadlongRushStrategy().process(pokemon, battle.board, mainTarget, false)

  assert.deepEqual([pokemon.positionX, pokemon.positionY], [1, 5])
  assert.equal(mainCalls.calls[0]?.arguments[0], 80, "main damage, 3 stars")
  assert.equal(pathCalls.calls[0]?.arguments[0], 30, "path damage, 3 stars")
})

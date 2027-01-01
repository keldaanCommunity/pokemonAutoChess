import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import type { PokemonEntity } from "../pokemon-entity"
import { abilityBroadcasts, createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

type Position = [x: number, y: number]

const position = (unit: PokemonEntity): Position => [
  unit.positionX,
  unit.positionY
]

/** Zapdos in (3, 1) kicks a target in (3, 2): the line ends in (3, 5). */
function kick(allyCells: Position[], enemyCells: Position[] = []) {
  const battle = createTestBattle()
  const zapdos = battle.spawn(Pkm.GALARIAN_ZAPDOS, 3, 1, Team.BLUE_TEAM)
  const spawnAll = (cells: Position[], team: Team) =>
    cells.map(([x, y]) => battle.spawn(Pkm.SNORLAX, x, y, team))
  const allies = spawnAll(allyCells, Team.BLUE_TEAM)
  const [target, ...enemies] = spawnAll([[3, 2], ...enemyCells], Team.RED_TEAM)
  return {
    allies,
    target,
    enemies,
    cast() {
      AbilityStrategies[Ability.THUNDEROUS_KICK].process(
        zapdos,
        battle.board,
        target,
        false
      )
      const [event] = abilityBroadcasts(battle.broadcasts)
      const [x, y] = position(target)
      assert.deepEqual(event.data?.landing, { x, y })
    }
  }
}

test("the target is pushed to the end of an empty line", () => {
  const { target, cast } = kick([])
  cast()
  assert.deepEqual(position(target), [3, 5])
})

test("the target lands on the last free cell, without moving the allies of Zapdos", () => {
  const cases: {
    allies: Position[]
    enemies?: Position[]
    landing: Position
  }[] = [
    { allies: [[3, 5]], landing: [3, 4] },
    { allies: [[3, 4]], landing: [3, 5] },
    {
      allies: [
        [3, 3],
        [3, 5]
      ],
      landing: [3, 4]
    },
    {
      allies: [
        [3, 3],
        [3, 4],
        [3, 5]
      ],
      landing: [3, 2]
    },
    // the last enemy has no room to be pushed aside: the kick stops there
    {
      allies: [[3, 3]],
      enemies: [
        [3, 4],
        [2, 4],
        [4, 4]
      ],
      landing: [3, 2]
    }
  ]
  for (const { allies: allyCells, enemies, landing } of cases) {
    const { allies, target, cast } = kick(allyCells, enemies)
    cast()
    const message = `allies in ${allyCells.join(" and ")}`
    assert.deepEqual(position(target), landing, message)
    assert.deepEqual(allies.map(position), allyCells, message)
  }
})

test("an ally that cannot be moved stays on its cell", () => {
  const { allies, target, cast } = kick([[3, 5]])
  allies[0].items.add(Item.HEAVY_DUTY_BOOTS)
  cast()
  assert.deepEqual(position(allies[0]), [3, 5])
  assert.deepEqual(position(target), [3, 4])
})

test("the enemies behind an ally are still hit and pushed aside", () => {
  const { allies, target, enemies, cast } = kick([[3, 3]], [[3, 4]])
  cast()
  assert.deepEqual(position(allies[0]), [3, 3])
  assert.deepEqual(position(enemies[0]), [2, 4])
  assert.deepEqual(position(target), [3, 5])
  assert.ok(enemies[0].hp < enemies[0].maxHP)
  assert.equal(allies[0].hp, allies[0].maxHP)
})

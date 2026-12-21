import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { distanceC } from "../../utils/distance"
import { addToBoard, createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Swarm spawns the bug next to the nest of its own team (83ae45709)", () => {
  for (const team of [Team.BLUE_TEAM, Team.RED_TEAM]) {
    const battle = createTestBattle()
    // the blue nest comes first on the board
    const nests = {
      [Team.BLUE_TEAM]: battle.spawn(Pkm.BUG_NEST, 0, 0, Team.BLUE_TEAM),
      [Team.RED_TEAM]: battle.spawn(Pkm.BUG_NEST, 7, 5, Team.RED_TEAM)
    }
    const player =
      team === Team.BLUE_TEAM ? battle.bluePlayer : battle.redPlayer
    addToBoard(player, { name: Pkm.CATERPIE, x: 3, y: 2 })
    const nest = nests[team]

    AbilityStrategies[Ability.SWARM].process(nest, battle.board, null, false)

    const allies =
      team === Team.BLUE_TEAM ? battle.blueUnits() : battle.redUnits()
    const bug = allies.find((unit) => unit.name === Pkm.CATERPIE)
    assert.ok(bug, `${team}: no bug spawned`)
    assert.equal(
      distanceC(bug.positionX, bug.positionY, nest.positionX, nest.positionY),
      1,
      `${team}: the bug did not spawn next to its nest`
    )
  }
})

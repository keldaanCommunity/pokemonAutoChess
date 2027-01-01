import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Substitute takes the aggro of every enemy aiming at the caster or at its cell, and of no other (5b5d373fa)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.GEODUDE, 6, 1, Team.BLUE_TEAM)
  const [onCaster, onOldCell, onCell, onAlly] = [0, 2, 4, 6].map((x) =>
    battle.spawn(Pkm.SNORLAX, x, 3, Team.RED_TEAM)
  )
  onCaster.setTarget(caster)
  // it aims at the caster, but at the cell where it was before it moved
  onOldCell.setTarget(caster)
  onOldCell.targetX = 0
  onOldCell.targetY = 0
  // it only knows the cell it attacks
  onCell.targetX = caster.positionX
  onCell.targetY = caster.positionY
  onAlly.setTarget(ally)

  AbilityStrategies[Ability.SUBSTITUTE].process(
    caster,
    battle.board,
    null,
    false
  )

  const substitute = battle.board.getEntityOnCell(3, 1)
  assert.equal(substitute?.name, Pkm.SUBSTITUTE)
  const aim = (enemy: typeof onAlly) => [
    enemy.targetEntityId,
    enemy.targetX,
    enemy.targetY
  ]
  for (const enemy of [onCaster, onOldCell, onCell]) {
    assert.deepEqual(aim(enemy), [substitute.id, 3, 1])
  }
  assert.deepEqual(aim(onAlly), [ally.id, 6, 1])
})

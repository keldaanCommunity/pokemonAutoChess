import assert from "node:assert/strict"
import test from "node:test"
import { Transfer } from "../../types"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import MovingState from "../moving-state"
import { createTestBattle } from "../test-helpers"
import { DragonEnergyStrategy } from "./dragon-energy"

function setup() {
  const battle = createTestBattle()
  const { board } = battle
  const broadcasts = battle.broadcasts as Array<{
    type: string
    data: { skill?: string; targetX?: number; targetY?: number; ap?: number }
  }>
  const create = (name: Pkm, x: number, y: number, team: Team) =>
    battle.spawn(name, x, y, team)
  const caster = create(Pkm.REGIDRAGO, 0, 0, Team.BLUE_TEAM)
  caster.pp = caster.maxPP
  return { battle, board, broadcasts, caster, create }
}

test("Dragon Energy targetlessly hits the closest enemy, even outside range", () => {
  const { battle, board, broadcasts, caster, create } = setup()
  const closest = create(Pkm.SNORLAX, 3, 1, Team.RED_TEAM)
  const farther = create(Pkm.SNORLAX, 6, 1, Team.RED_TEAM)
  const closestInitialHp = closest.hp
  const fartherInitialHp = farther.hp
  caster.cooldown = 0
  caster.oneSecondCooldown = 1000

  new MovingState().update(caster, 0, board, battle.bluePlayer)

  assert.ok(closest.hp < closestInitialHp)
  assert.equal(farther.hp, fartherInitialHp)
  assert.equal(caster.pp, 0)
  assert.deepEqual(
    broadcasts
      .filter(({ type }) => type === Transfer.ABILITY)
      .map(({ data }) => [data.targetX, data.targetY]),
    [[3, 1]]
  )
})

test("Dragon Energy preserves PP when there is no targetable enemy", () => {
  const { board, broadcasts, caster } = setup()

  new DragonEnergyStrategy().process(caster, board, null, false)

  assert.equal(caster.pp, caster.maxPP)
  assert.equal(caster.count.ult, 0)
  assert.equal(broadcasts.length, 0)
})

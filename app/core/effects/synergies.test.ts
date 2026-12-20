import assert from "node:assert/strict"
import { test } from "node:test"
import {
  BOARD_WIDTH,
  GROUND_ATK_BUFF_PER_SYNERGY_TIER,
  GROUND_DEF_BUFF_PER_SYNERGY_TIER,
  SynergyConfigs
} from "../../config"
import { EffectConfigs } from "../../config/game/effects"
import { EffectEnum } from "../../types/enum/Effect"
import { AttackType, Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { schemaValues } from "../../utils/schemas"
import {
  createTestBattle,
  createTestPlayer,
  createTestRoom
} from "../test-helpers"
import { OnStageStartEffect } from "./effect"
import {
  electricTripleAttackEffect,
  MonsterKillEffect,
  SoundCryEffect,
  SynergyEffects
} from "./synergies"

test("Monster 8 (Merciless) gives its bonus when the last enemy is knocked out (270f3e98d, aad519243)", () => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.ARON, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.MAGIKARP, 3, 2, Team.RED_TEAM)
  target.hp = 0 // the last enemy is knocked out
  const atk = attacker.refToBoardPokemon.atk

  new MonsterKillEffect(EffectEnum.MERCILESS).apply({
    attacker,
    target,
    board: battle.board,
    attackType: AttackType.PHYSICAL
  })

  assert.equal(attacker.refToBoardPokemon.atk, atk + 3, "permanent ATK")
})

test("Monster can make the target flinch even when the attack is dodged (4f9ba70cb)", (t) => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.ARON, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  battle.simulation.applyEffect(attacker, EffectEnum.PURSUIT)
  target.status.flyawayDodge = true // the attack is dodged
  t.mock.method(Math, "random", () => 0)

  attacker.state.attack(attacker, battle.board, target)

  assert.equal(target.hp, target.maxHP, "dodged")
  assert.equal(target.status.flinch, true)
})

test("Chimecho resonates with the cries of its allies, not those of its enemies (6def7aa1f)", () => {
  const battle = createTestBattle()
  const chimecho = battle.spawn(Pkm.CHIMECHO, 3, 2, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.KRICKETOT, 2, 2, Team.BLUE_TEAM)
  const enemy = battle.spawn(Pkm.DUCKLETT, 3, 3, Team.RED_TEAM)
  const pp = chimecho.pp
  const cry = new SoundCryEffect()

  cry.apply({ pokemon: enemy, board: battle.board, target: null, crit: false })
  assert.equal(chimecho.pp, pp, "enemy cry")

  cry.apply({ pokemon: ally, board: battle.board, target: null, crit: false })
  assert.equal(chimecho.pp, pp + 3)
})

test("a red Ground unit gets the bonus of its hole, at the start and after a resurrection (588cee91a, 42426764a)", () => {
  const { maxDepth } = SynergyConfigs.GROUND
  const battle = createTestBattle({
    red: [
      { name: Pkm.GEODUDE, x: 2, y: 1 },
      { name: Pkm.DIGLETT, x: 4, y: 1 } // Ground tier 1
    ],
    // the red player keeps the blue side, as the player of a ghost
    beforeFight: (_bluePlayer, redPlayer) => {
      redPlayer.groundHoles[0 * BOARD_WIDTH + 2] = maxDepth // under Geodude
    }
  })
  const geodude = schemaValues(battle.simulation.redTeam).find(
    (unit) => unit.name === Pkm.GEODUDE
  )!
  const bonus = () => [
    geodude.atk - geodude.baseAtk,
    geodude.def - geodude.baseDef
  ]
  const expected = [
    GROUND_ATK_BUFF_PER_SYNERGY_TIER[1],
    maxDepth * GROUND_DEF_BUFF_PER_SYNERGY_TIER[1]
  ]

  assert.deepEqual(bonus(), expected)

  geodude.resurrect()

  assert.deepEqual(bonus(), expected, "after a resurrection")
})

test("Fossil gives a shield based on the base max HP, whatever the max HP buffs (492e0c961)", (t) => {
  const battle = createTestBattle()
  const unit = battle.spawn(Pkm.ARCHEN, 3, 1, Team.BLUE_TEAM)
  battle.simulation.applyEffect(unit, EffectEnum.ANCIENT_POWER)
  unit.addMaxHP(100, unit, 0, false)
  const shield = t.mock.method(unit, "addShield").mock

  unit.handleSpecialDamage(
    unit.hp - 1,
    battle.board,
    AttackType.TRUE,
    null,
    false
  )

  assert.equal(
    shield.calls[0]?.arguments[0],
    Math.round((unit.baseHP * EffectConfigs.ANCIENT_POWER.shieldPercent) / 100)
  )
})

test("Overgrow grows 3 berry trees, not a fourth one (e035219b9)", () => {
  const { room, state } = createTestRoom()
  const player = createTestPlayer(state, "player")
  player.synergies.set(Synergy.GRASS, 9) // Grass tier 4: Overgrow

  SynergyEffects[EffectEnum.OVERGROW]
    ?.filter((effect) => effect instanceof OnStageStartEffect)
    .forEach((effect) => effect.apply({ player, room }))

  assert.deepEqual([...player.berryTreesStages], [2, 2, 2])
})

test("the Electric triple attack of a Drummer is two drum beats, not two attacks (2191abcf6)", (t) => {
  const battle = createTestBattle()
  const drummer = battle.spawn(Pkm.GROOKEY, 3, 1, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.MAGIKARP, 4, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  drummer.effects.add(EffectEnum.RISING_VOLTAGE)
  drummer.count.attackCount = EffectConfigs.RISING_VOLTAGE.attackInterval
  const attacks = t.mock.method(drummer.state, "attack").mock
  const pp = ally.pp

  electricTripleAttackEffect.apply({
    pokemon: drummer,
    target,
    board: battle.board,
    physicalDamage: 10,
    specialDamage: 0,
    trueDamage: 0,
    totalDamage: 10,
    totalTakenDamage: 10,
    crit: false,
    isAttackSuccessful: true
  })

  assert.equal(attacks.callCount(), 0)
  assert.equal(ally.pp, pp + 2 * 2, "2 drum beats, 2 PP each at 1 star")
})

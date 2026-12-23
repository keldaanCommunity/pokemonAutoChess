import assert from "node:assert/strict"
import { test } from "node:test"
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  GROUND_ATK_BUFF_PER_SYNERGY_TIER,
  GROUND_DEF_BUFF_PER_SYNERGY_TIER,
  SynergyConfigs
} from "../../config"
import { EffectConfigs } from "../../config/game/effects"
import { EffectEnum } from "../../types/enum/Effect"
import { AttackType, Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import {
  createTestBattle,
  createTestPlayer,
  createTestRoom
} from "../test-helpers"
import { OnStageStartEffect } from "./effect"
import {
  electricTripleAttackEffect,
  GroundHoleEffect,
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
  const geodude = battle.redUnits().find((unit) => unit.name === Pkm.GEODUDE)!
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

test("Ground 8 Deep Miner buffs depth, its starting row, and a fully dug board", () => {
  const maxDepth = SynergyConfigs.GROUND.maxDepth
  const buffForHoles = (holes: number[]) => {
    const battle = createTestBattle()
    const unit = battle.spawn(Pkm.GEODUDE, 2, 1, Team.BLUE_TEAM)
    battle.bluePlayer.groundHoles.splice(
      0,
      battle.bluePlayer.groundHoles.length,
      ...holes
    )
    new GroundHoleEffect(EffectEnum.DEEP_MINER).apply({
      entity: unit,
      player: battle.bluePlayer
    })
    return [
      unit.atk - unit.baseAtk,
      unit.def - unit.baseDef,
      unit.speDef - unit.baseSpeDef
    ]
  }

  const ownRowDug = new Array(BOARD_WIDTH * BOARD_HEIGHT).fill(0)
  ownRowDug.fill(maxDepth, BOARD_WIDTH, BOARD_WIDTH * 2)
  assert.deepEqual(buffForHoles(ownRowDug), [10, 25, 25])

  const anotherRowDug = new Array(BOARD_WIDTH * BOARD_HEIGHT).fill(0)
  anotherRowDug.fill(maxDepth, 0, BOARD_WIDTH)
  anotherRowDug[BOARD_WIDTH + 2] = maxDepth
  assert.deepEqual(buffForHoles(anotherRowDug), [10, 20, 20])

  const wholeBoardDug = new Array(BOARD_WIDTH * BOARD_HEIGHT).fill(maxDepth)
  assert.deepEqual(buffForHoles(wholeBoardDug), [15, 25, 25])
})

test("Fossil gives a shield based on the base max HP, whatever the max HP buffs (492e0c961)", (t) => {
  const battle = createTestBattle()
  const unit = battle.spawn(Pkm.ARCHEN, 3, 1, Team.BLUE_TEAM)
  battle.simulation.applyEffect(unit, EffectEnum.ANCIENT_POWER)
  unit.addMaxHP(100, unit, 0, false)
  const shield = t.mock.method(unit, "addShield").mock

  battle.damage(unit, unit.hp - 1)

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

test("a Fairy unit deals no wand damage without a wand, so its Pokemonomicon does not burn (6d6b2d061)", (t) => {
  t.mock.method(Math, "random", () => 0.99) // no critical hit, no wand effect
  for (const wands of [[], [Item.SLOW_WAND]]) {
    const battle = createTestBattle()
    battle.bluePlayer.items.push(...wands)
    const attacker = battle.spawn(Pkm.CLEFAIRY, 3, 1, Team.BLUE_TEAM, {
      items: [Item.POKEMONOMICON]
    })
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)

    attacker.state.attack(attacker, battle.board, target)

    assert.equal(target.status.burn, wands.length > 0, `wands: ${wands}`)
  }
})

test("HP Swap Wand steals as max HP the damage taken after reduction, and nothing from a Twist Band holder (9143da70e, b33db50b3)", (t) => {
  t.mock.method(Math, "random", () => 0) // the wand triggers
  for (const items of [[], [Item.TWIST_BAND]]) {
    const battle = createTestBattle()
    battle.bluePlayer.items.push(Item.HP_SWAP_WAND)
    const attacker = battle.spawn(Pkm.CLEFAIRY, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM, { items })
    attacker.atk = 200
    target.speDef = 40
    target.maxHP = target.hp = 1000
    const { maxHP } = attacker
    const wandDamage = t.mock.method(target, "handleSpecialDamage").mock

    attacker.state.attack(attacker, battle.board, target)

    const { takenDamage } = wandDamage.calls[0].result!
    const beforeReduction = wandDamage.calls[0].arguments[0]
    assert.ok(takenDamage > 0 && takenDamage < beforeReduction)
    if (items.length === 0) {
      assert.equal(target.maxHP, 1000 - takenDamage)
      assert.equal(attacker.maxHP, maxHP + takenDamage)
    } else {
      assert.ok(target.maxHP >= 1000, "Twist Band: not lowered")
      assert.equal(attacker.maxHP, maxHP, "Twist Band: nothing stolen")
    }
  }
})

test("the Bug synergy makes 2 Combees for Vespiquen, but one clone of the other Bugs (f3f55368b)", () => {
  const battle = createTestBattle({
    // 4 Bugs: Infestation
    blue: [
      { name: Pkm.VESPIQUEN, x: 0, y: 1 }, // the strongest: cloned first
      { name: Pkm.BEEDRILL, x: 2, y: 1 },
      { name: Pkm.CATERPIE, x: 4, y: 1 },
      { name: Pkm.LEDYBA, x: 6, y: 1 }
    ]
  })

  const clones = battle.blueUnits().filter((unit) => unit.isSpawn)

  assert.equal(EffectConfigs.INFESTATION.copies, 2)
  assert.deepEqual(clones.map((unit) => unit.name).sort(), [
    Pkm.BEEDRILL,
    Pkm.COMBEE,
    Pkm.COMBEE
  ])
})

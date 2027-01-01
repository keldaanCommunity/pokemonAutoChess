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
import {
  AMORPHOUS_HP_BUFF_PER_SYNERGY_TIER,
  AMORPHOUS_SPEED_BUFF_PER_SYNERGY_TIER
} from "../../config/game/synergies"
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
import { OnStageStartEffect, PeriodicEffect, SynergyEffect } from "./effect"
import {
  electricTripleAttackEffect,
  GroundHoleEffect,
  MonsterKillEffect,
  SoundCryEffect,
  SynergyEffects,
  wildBerserkEffect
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

test("Grass synergy healing uses a periodic effect and preserves its initial interval", (t) => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)
  battle.simulation.applyEffect(pokemon, EffectEnum.INGRAIN)
  const grassHeal = [...pokemon.effectsSet].find(
    (effect) => effect instanceof PeriodicEffect
  )

  assert.ok(grassHeal instanceof PeriodicEffect)
  const heal = t.mock.method(pokemon, "handleHeal")
  const broadcast = t.mock.method(pokemon, "broadcastAbility")
  const intervalMs = SynergyConfigs.GRASS.healIntervalSeconds * 1000

  grassHeal.update(intervalMs - 1, pokemon, battle.board)
  assert.equal(heal.mock.callCount(), 0)

  grassHeal.update(1, pokemon, battle.board)
  assert.equal(heal.mock.calls[0]?.arguments[0], EffectConfigs.INGRAIN.heal)
  assert.equal(broadcast.mock.calls[0]?.arguments[0]?.skill, "GRASS_HEAL")
})

test("Steel team effects apply to units without Steel synergy", () => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)
  const steelEffects = [
    EffectEnum.STEEL_SURGE,
    EffectEnum.STEEL_SPIKE,
    EffectEnum.CORKSCREW_CRASH,
    EffectEnum.MAX_MELTDOWN
  ]

  assert.equal(pokemon.hasSynergy(Synergy.STEEL), false)
  for (const effect of steelEffects) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) =>
          effectOrEffectFn instanceof SynergyEffect &&
          effectOrEffectFn.doesNotRequireType
      )
    )
  }

  battle.simulation.blueEffects.add(EffectEnum.STEEL_SURGE)
  const initialDefense = pokemon.def
  battle.simulation.applySynergyEffects(pokemon)

  assert.equal(pokemon.effects.has(EffectEnum.STEEL_SURGE), true)
  assert.equal(pokemon.def - initialDefense, SynergyConfigs.STEEL.teamDefense)
})

test("Aquatic team effects apply to units without Aquatic synergy", () => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)
  const aquaticEffects = [
    EffectEnum.SWIFT_SWIM,
    EffectEnum.HYDRATION,
    EffectEnum.WATER_VEIL,
    EffectEnum.SURGE_SURFER
  ]

  assert.equal(pokemon.hasSynergy(Synergy.AQUATIC), false)
  for (const effect of aquaticEffects) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) =>
          effectOrEffectFn instanceof SynergyEffect &&
          effectOrEffectFn.doesNotRequireType
      )
    )
  }

  battle.simulation.blueEffects.add(EffectEnum.SWIFT_SWIM)
  battle.simulation.applySynergyEffects(pokemon)

  assert.equal(pokemon.effects.has(EffectEnum.SWIFT_SWIM), true)
})

test("Ice team effects apply to units without Ice synergy", () => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)
  const iceEffects = [
    EffectEnum.CHILLY,
    EffectEnum.FROSTY,
    EffectEnum.FREEZING,
    EffectEnum.SHEER_COLD
  ]

  assert.equal(pokemon.hasSynergy(Synergy.ICE), false)
  for (const effect of iceEffects) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) =>
          effectOrEffectFn instanceof SynergyEffect &&
          effectOrEffectFn.doesNotRequireType
      )
    )
    const initialSpecialDefense = pokemon.speDef
    battle.simulation.applyEffect(pokemon, effect)
    assert.equal(pokemon.effects.has(effect), true)
    assert.equal(
      pokemon.speDef - initialSpecialDefense,
      EffectConfigs[effect].specialDefense
    )
  }
})

test("Wild effects are installed through SynergyEffects", () => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)

  assert.equal(pokemon.hasSynergy(Synergy.WILD), false)
  battle.simulation.applyEffect(pokemon, EffectEnum.QUICK_FEET)
  assert.equal(pokemon.effects.has(EffectEnum.QUICK_FEET), false)

  pokemon.types.add(Synergy.WILD)
  const initialSpeed = pokemon.speed
  const initialAttack = pokemon.atk

  for (const effect of [
    EffectEnum.QUICK_FEET,
    EffectEnum.RUN_AWAY,
    EffectEnum.HUSTLE,
    EffectEnum.BERSERK
  ]) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) => effectOrEffectFn instanceof SynergyEffect
      )
    )
    battle.simulation.applyEffect(pokemon, effect)
    assert.equal(pokemon.effects.has(effect), true)
  }

  assert.equal(
    pokemon.speed - initialSpeed,
    EffectConfigs.QUICK_FEET.speed +
      EffectConfigs.RUN_AWAY.speed +
      2 * EffectConfigs.HUSTLE.speed
  )
  assert.equal(
    pokemon.atk - initialAttack,
    2 *
      Math.ceil(
        (EffectConfigs.HUSTLE.baseAttackBonusPercent / 100) * pokemon.baseAtk
      )
  )
  assert.ok(pokemon.effectsSet.has(wildBerserkEffect))
})

test("Amorphous effects buff the whole team based on active synergies", (t) => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)
  const activeSynergies = 3
  t.mock.method(
    battle.bluePlayer.synergies,
    "countActiveSynergies",
    () => activeSynergies
  )
  const effects = [EffectEnum.FLUID, EffectEnum.SHAPELESS, EffectEnum.ETHEREAL]

  assert.equal(pokemon.hasSynergy(Synergy.AMORPHOUS), false)
  for (const [index, effect] of effects.entries()) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) =>
          effectOrEffectFn instanceof SynergyEffect &&
          effectOrEffectFn.doesNotRequireType
      )
    )
    const initialSpeed = pokemon.speed
    const initialMaxHP = pokemon.maxHP
    battle.simulation.applyEffect(pokemon, effect)
    assert.equal(pokemon.effects.has(effect), true)
    assert.equal(
      pokemon.speed - initialSpeed,
      (AMORPHOUS_SPEED_BUFF_PER_SYNERGY_TIER[index + 1] ?? 0) * activeSynergies
    )
    assert.equal(
      pokemon.maxHP - initialMaxHP,
      (AMORPHOUS_HP_BUFF_PER_SYNERGY_TIER[index + 1] ?? 0) * activeSynergies
    )
  }
})

test("Ghost effects add dodge chance through SynergyEffects", () => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)
  const ghostEffects = [
    EffectEnum.CURSE_OF_VULNERABILITY,
    EffectEnum.CURSE_OF_WEAKNESS,
    EffectEnum.CURSE_OF_TORMENT,
    EffectEnum.CURSE_OF_FATE
  ]

  assert.equal(pokemon.hasSynergy(Synergy.GHOST), false)
  battle.simulation.applyEffect(pokemon, ghostEffects[0])
  assert.equal(pokemon.effects.has(ghostEffects[0]), false)

  pokemon.types.add(Synergy.GHOST)
  const initialDodge = pokemon.dodge
  for (const effect of ghostEffects) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) => effectOrEffectFn instanceof SynergyEffect
      )
    )
    battle.simulation.applyEffect(pokemon, effect)
    assert.equal(pokemon.effects.has(effect), true)
  }

  assert.equal(
    pokemon.dodge - initialDodge,
    (SynergyConfigs.GHOST.effectChance.value / 100) * ghostEffects.length
  )
})

test("Dragon effects apply board-scaled buffs through SynergyEffects", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.DRATINI, x: 3, y: 1, stars: 2 }]
  })
  const [pokemon] = battle.blueUnits()
  const dragonEffects = [
    EffectEnum.DRAGON_ENERGY,
    EffectEnum.DRAGON_SCALES,
    EffectEnum.DRAGON_DANCE
  ]
  const initialShield = pokemon.shield
  const initialAbilityPower = pokemon.ap
  const initialSpeed = pokemon.speed

  assert.equal(pokemon.hasSynergy(Synergy.DRAGON), true)
  for (const effect of dragonEffects) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) => effectOrEffectFn instanceof SynergyEffect
      )
    )
    battle.simulation.applyEffect(pokemon, effect)
    assert.equal(pokemon.effects.has(effect), true)
  }

  assert.equal(
    pokemon.shield - initialShield,
    4 * EffectConfigs.DRAGON_SCALES.shieldPerStar
  )
  assert.equal(
    pokemon.ap - initialAbilityPower,
    2 * EffectConfigs.DRAGON_DANCE.abilityPowerPerStar
  )
  assert.equal(
    pokemon.speed - initialSpeed,
    2 * EffectConfigs.DRAGON_DANCE.speedPerStar
  )
})

test("Artificial effects scale with held items through SynergyEffects", () => {
  const battle = createTestBattle()
  const pokemon = battle.spawn(Pkm.BULBASAUR, 3, 1, Team.BLUE_TEAM)
  pokemon.types.add(Synergy.ARTIFICIAL)

  battle.simulation.applyEffect(pokemon, EffectEnum.TOOL_SCRAPPER)
  assert.equal(pokemon.effects.has(EffectEnum.TOOL_SCRAPPER), false)

  pokemon.items.add(Item.WONDER_BOX)
  const initialAttack = pokemon.atk
  const initialAbilityPower = pokemon.ap
  const initialShield = pokemon.shield
  const effects = [
    EffectEnum.TOOL_SCRAPPER,
    EffectEnum.LINK_CABLE,
    EffectEnum.GOOGLE_SPECS
  ]

  for (const effect of effects) {
    assert.ok(
      SynergyEffects[effect]?.some(
        (effectOrEffectFn) => effectOrEffectFn instanceof SynergyEffect
      )
    )
    battle.simulation.applyEffect(pokemon, effect)
    assert.equal(pokemon.effects.has(effect), true)
  }

  const nbItems = 2
  const totalBonusPercent =
    EffectConfigs.LINK_CABLE.itemBonusPercent +
    EffectConfigs.GOOGLE_SPECS.itemBonusPercent
  assert.equal(
    pokemon.atk - initialAttack,
    Math.round(
      (EffectConfigs.LINK_CABLE.itemBonusPercent / 100) *
        pokemon.baseAtk *
        nbItems
    ) +
      Math.round(
        (EffectConfigs.GOOGLE_SPECS.itemBonusPercent / 100) *
          pokemon.baseAtk *
          nbItems
      )
  )
  assert.equal(pokemon.ap - initialAbilityPower, totalBonusPercent * nbItems)
  assert.equal(
    pokemon.shield - initialShield,
    Math.round(
      (EffectConfigs.LINK_CABLE.itemBonusPercent / 100) *
        pokemon.maxHP *
        nbItems
    ) +
      Math.round(
        (EffectConfigs.GOOGLE_SPECS.itemBonusPercent / 100) *
          pokemon.maxHP *
          nbItems
      )
  )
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

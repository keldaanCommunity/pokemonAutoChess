import type { MapSchema } from "@colyseus/schema"
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  FIELD_HEAL_PER_SYNERGY_TIER,
  FIELD_SPEED_BUFF_PER_SYNERGY_TIER,
  MONSTER_AP_BUFF_PER_SYNERGY_TIER,
  MONSTER_ATTACK_BUFF_PER_SYNERGY_TIER,
  MONSTER_MAX_HP_BUFF_FACTOR_PER_SYNERGY_TIER,
  RarityPriority
} from "../../config"
import { EffectConfigs } from "../../config/game/effects"
import {
  AMORPHOUS_HP_BUFF_PER_SYNERGY_TIER,
  AMORPHOUS_SPEED_BUFF_PER_SYNERGY_TIER,
  FIRE_ATK_BUFF_PER_SYNERGY_TIER,
  GROUND_ATK_BUFF_PER_SYNERGY_TIER,
  GROUND_DEF_BUFF_PER_SYNERGY_TIER,
  SOUND_ATK_BUFF_PER_SYNERGY_TIER,
  SOUND_PP_GAIN_PER_SYNERGY_TIER,
  SOUND_SPEED_BUFF_PER_SYNERGY_TIER,
  SynergyConfigs,
  type SynergyTier,
  SynergyTiers
} from "../../config/game/synergies"
import type Player from "../../models/colyseus-models/player"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import PokemonFactory, {
  getPokemonBaseline
} from "../../models/pokemon-factory"
import {
  type FlowerPot,
  FossilStones,
  type IPokemon,
  Title,
  Transfer
} from "../../types"
import { EvolutionType } from "../../types/EvolutionRules"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { AttackType, PokemonActionState, Team } from "../../types/enum/Game"
import {
  Item,
  ItemComponentsSingleFossil,
  Scarves,
  SynergyGems,
  SynergyGivenByGem,
  Wands
} from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pillars, Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { isIn } from "../../utils/array"
import { getFreeSpaceOnBench, isOnBench } from "../../utils/board"
import { distanceC } from "../../utils/distance"
import { max, min } from "../../utils/number"
import { chance, pickNRandomIn, pickRandomIn } from "../../utils/random"
import { schemaValues } from "../../utils/schemas"
import { type Board, effectInLine } from "../board"
import { canDodge } from "../dodge-logic"
import { EvolutionManager } from "../evolution-logic/evolution-manager"
import { FlowerMonByPot, getFlowerPotsUnlocked } from "../flower-pots"
import type { PokemonEntity } from "../pokemon-entity"
import type Simulation from "../simulation"
import { DelayedCommand } from "../simulation-command"
import { getSynergyTier } from "../synergies"
import { getUnitScore } from "../unit-score"
import {
  BeforeTakingDamageEffect,
  type BeforeTakingDamageEffectArgs,
  type Effect,
  type EffectOrigin,
  OnAbilityCastEffect,
  OnAttackEffect,
  OnAttackReceivedEffect,
  type OnAttackReceivedEffectArgs,
  OnBenchedDuringFightEffect,
  OnDamageDealtEffect,
  type OnDamageDealtEffectArgs,
  OnDamageReceivedEffect,
  type OnDamageReceivedEffectArgs,
  OnDeathEffect,
  OnGroundDiggingEffect,
  OnKillEffect,
  type OnKillEffectArgs,
  OnSimulationStartEffect,
  OnSpawnEffect,
  OnStageStartEffect,
  PeriodicEffect,
  SynergyEffect
} from "./effect"
import { drumBeat, PassiveEffects } from "./passives"

export class MonsterKillEffect extends OnKillEffect {
  hpBoosted: number = 0
  count: number = 0
  synergyTier: number
  constructor(tier: SynergyTier<Synergy.MONSTER>) {
    super(({ attacker, target }: OnKillEffectArgs) => {
      const attackBoost =
        MONSTER_ATTACK_BUFF_PER_SYNERGY_TIER[this.synergyTier] ?? 0
      const apBoost = MONSTER_AP_BUFF_PER_SYNERGY_TIER[this.synergyTier] ?? 0
      const hpGain =
        MONSTER_MAX_HP_BUFF_FACTOR_PER_SYNERGY_TIER[this.synergyTier] ?? 0
      const lifeBoost = hpGain * target.maxHP
      attacker.addAttack(attackBoost, attacker, 0, false)
      attacker.addAbilityPower(apBoost, attacker, 0, false)
      attacker.addMaxHP(lifeBoost, attacker, 0, false)
      this.hpBoosted += lifeBoost
      this.count += 1
      if (attacker.items.has(Item.BERSERK_GENE)) {
        attacker.status.triggerConfusion(1000, attacker, attacker)
      }
      if (
        !attacker.isGhostOpponent &&
        this.origin === EffectEnum.MERCILESS &&
        attacker.simulation.board.cells.every(
          (p) =>
            !p || p.team === attacker.team || (!p.hp && !p.status?.resurrecting)
        )
      ) {
        attacker.addAttack(3, attacker, 0, false, true)
        attacker.addAbilityPower(10, attacker, 0, false, true)
        attacker.addMaxHP(10, attacker, 0, false, true)
        attacker.handleHeal(10, attacker, 0, false)
      }
    }, tier)
    this.synergyTier = SynergyTiers[Synergy.MONSTER].indexOf(tier) + 1
  }
}

export const monsterFlinchOnAttackEffect = (origin: EffectOrigin) =>
  new OnAttackEffect(({ target, pokemon }) => {
    const flinchChance = EffectConfigs.PURSUIT.flinchChance.value / 100
    const { flinchDurationSeconds } = SynergyConfigs.MONSTER
    if (target && chance(flinchChance, pokemon)) {
      target.status.triggerFlinch(flinchDurationSeconds * 1000, target, pokemon)
    }
  }, origin)

export class GroundHoleEffect extends OnSpawnEffect {
  constructor(effect: SynergyTier<Synergy.GROUND>) {
    const synergyTier = SynergyTiers[Synergy.GROUND].indexOf(effect) + 1
    super(({ entity: pokemon, player }) => {
      const y =
        pokemon.team === Team.RED_TEAM
          ? BOARD_HEIGHT - 1 - pokemon.positionY
          : pokemon.positionY
      const index = y * BOARD_WIDTH + pokemon.positionX
      const { maxDepth } = SynergyConfigs.GROUND
      const holeLevel = player?.groundHoles[index] ?? 0
      let defBuff = holeLevel * GROUND_DEF_BUFF_PER_SYNERGY_TIER[synergyTier]
      let atkBuff =
        holeLevel === maxDepth
          ? GROUND_ATK_BUFF_PER_SYNERGY_TIER[synergyTier]
          : 0
      if (synergyTier === 4 && player) {
        const rowStart = y * BOARD_WIDTH
        const row = player.groundHoles.slice(rowStart, rowStart + BOARD_WIDTH)
        if (
          row.length === BOARD_WIDTH &&
          row.every((hole) => hole === maxDepth)
        ) {
          defBuff += EffectConfigs.DEEP_MINER.defensePerFullRow
        }
        if (
          player.groundHoles.length === BOARD_WIDTH * BOARD_HEIGHT &&
          player.groundHoles.every((hole) => hole === maxDepth)
        ) {
          atkBuff += EffectConfigs.DEEP_MINER.attackAtFullBoard
          player.titles.add(Title.MOLE)
        }
      }

      pokemon.addAttack(atkBuff, pokemon, 0, false)
      pokemon.addDefense(defBuff, pokemon, 0, false)
      pokemon.addSpecialDefense(defBuff, pokemon, 0, false)
      pokemon.broadcastAbility({ skill: "GROUND_GROW" })
    })
  }
}

export class FireHitEffect extends OnAttackEffect {
  count: number = 0
  synergyTier: number
  constructor(effect: SynergyTier<Synergy.FIRE>) {
    super(({ pokemon }) => {
      const atkBuff = FIRE_ATK_BUFF_PER_SYNERGY_TIER[this.synergyTier]
      if (atkBuff) {
        pokemon.addAttack(atkBuff, pokemon, 0, false)
      }
      this.count += 1
    }, effect)
    this.synergyTier = SynergyTiers[Synergy.FIRE].indexOf(effect) + 1
  }
}

export const electricTripleAttackEffect = new OnAttackEffect(
  ({ pokemon, target, board, isTripleAttack }) => {
    if (isTripleAttack) return // ignore the effect of the 2nd and 3d attacks of triple attacks
    let shouldTriggerTripleAttack = false,
      isSupercharged = false
    if (pokemon.effects.has(EffectEnum.RISING_VOLTAGE)) {
      shouldTriggerTripleAttack =
        pokemon.count.attackCount %
          EffectConfigs.RISING_VOLTAGE.attackInterval ===
        0
    } else if (pokemon.effects.has(EffectEnum.POWER_SURGE)) {
      shouldTriggerTripleAttack =
        pokemon.count.attackCount % EffectConfigs.POWER_SURGE.attackInterval ===
        0
    } else if (pokemon.effects.has(EffectEnum.SUPERCHARGED)) {
      shouldTriggerTripleAttack =
        pokemon.count.attackCount % EffectConfigs.POWER_SURGE.attackInterval ===
        0
      isSupercharged = true
    }
    if (shouldTriggerTripleAttack) {
      pokemon.count.tripleAttackCount++

      if (pokemon.name === Pkm.MORPEKO && target) {
        target.status.triggerParalysis(2000, target, pokemon)
      }

      if (pokemon.name === Pkm.MORPEKO_HANGRY && target) {
        target.status.triggerWound(4000, target, pokemon)
      }

      if (pokemon.effects.has(EffectEnum.RAINBOW_BEAN_ELECTRIC)) {
        pokemon.addSpeed(5, pokemon, 0, false)
      }

      if (
        pokemon.passive === Passive.DRUMMER &&
        board.cells.some(
          (entity) =>
            entity?.team === pokemon.team &&
            entity?.passive !== Passive.DRUMMER &&
            entity?.passive !== Passive.INANIMATE
        )
      ) {
        drumBeat(pokemon, board)
        drumBeat(pokemon, board)
      } else {
        pokemon.state.attack(pokemon, board, target, true)
        pokemon.state.attack(pokemon, board, target, true)
      }

      if (isSupercharged && target) {
        target.addPP(-EffectConfigs.SUPERCHARGED.ppBurn, pokemon, 0, false)
        target.count.manaBurnCount++
        if (pokemon.player && !pokemon.isGhostOpponent) {
          pokemon.player.chargeCellBattery(
            EffectConfigs.SUPERCHARGED.batteryChargePercent
          )
        }
      }
    }
  }
)

export class SoundCryEffect extends OnAbilityCastEffect {
  count: number = 0
  synergyTier: number = 0
  constructor(effect?: SynergyTier<Synergy.SOUND>) {
    super(({ pokemon, board }: { pokemon: PokemonEntity; board: Board }) => {
      pokemon.broadcastAbility({ skill: Ability.ECHO })
      const attackBuff = SOUND_ATK_BUFF_PER_SYNERGY_TIER[this.synergyTier] ?? 0
      const speedBuff = SOUND_SPEED_BUFF_PER_SYNERGY_TIER[this.synergyTier] ?? 0
      const ppGain = SOUND_PP_GAIN_PER_SYNERGY_TIER[this.synergyTier] ?? 0

      const chimecho = board
        .getAdjacentCells(pokemon.positionX, pokemon.positionY)
        .map((cell) => cell.value)
        .filter<PokemonEntity>((value): value is PokemonEntity => !!value)
        .find(
          (entity) =>
            entity.passive === Passive.CHIMECHO && entity.team === pokemon.team
        )

      if (chimecho) {
        chimecho.addPP(3, pokemon, 0, false)
      }

      const scale = pokemon.passive === Passive.MEGA_LAUNCHER ? 3 : 1

      board.cells.forEach((ally) => {
        if (ally?.team === pokemon.team) {
          if (ally.passive === Passive.COMATOSE && ally.status.sleep) {
            ally.addAbilityPower(5, pokemon, 0, false)
          } else {
            ally.status.sleepCooldown = 0
          }
          ally.addAttack(attackBuff * scale, pokemon, 0, false)
          ally.addSpeed(speedBuff * scale, pokemon, 0, false)
          ally.addPP(ppGain * scale, pokemon, 0, false)
          ally.count.soundCryCount += scale
        }
      })
    }, effect)

    if (effect) {
      this.synergyTier = SynergyTiers[Synergy.SOUND].indexOf(effect) + 1
    }
  }
}

export const humanHealEffect = new OnDamageDealtEffect(
  ({ pokemon, target, damage, isRetaliation }: OnDamageDealtEffectArgs) => {
    if (isRetaliation) return // don't lifesteal on retaliation dammage from items
    if (target.id === pokemon.id) return // prevent healing from self-inflicted damage (e.g. Flame Orb)
    let lifesteal = 0
    if (pokemon.effects.has(EffectEnum.MEDITATE)) {
      lifesteal = EffectConfigs.MEDITATE.lifestealPercent / 100
    } else if (pokemon.effects.has(EffectEnum.FOCUS_ENERGY)) {
      lifesteal = EffectConfigs.FOCUS_ENERGY.lifestealPercent / 100
    } else if (pokemon.effects.has(EffectEnum.CALM_MIND)) {
      lifesteal = EffectConfigs.CALM_MIND.lifestealPercent / 100
    }
    if (pokemon.effects.has(EffectEnum.RAINBOW_BEAN_HUMAN)) {
      lifesteal += 0.05
    }
    pokemon.handleHeal(Math.ceil(lifesteal * damage), pokemon, 0, false)
  },
  EffectEnum.MEDITATE
)

export class OnFieldDeathEffect extends OnDeathEffect {
  constructor(effect: SynergyTier<Synergy.FIELD>) {
    super(({ pokemon, board }) => {
      const synergyTier = SynergyTiers[Synergy.FIELD].indexOf(effect) + 1
      const heal = FIELD_HEAL_PER_SYNERGY_TIER[synergyTier] ?? 0
      const speedBoost = FIELD_SPEED_BUFF_PER_SYNERGY_TIER[synergyTier] ?? 0
      pokemon.simulation.room.clock.setTimeout(() => {
        board.forEach((x, y, value) => {
          if (
            value &&
            value.team === pokemon.team &&
            value.hasSynergy(Synergy.FIELD)
          ) {
            value.count.fieldCount++
            value.handleHeal(heal, pokemon, 0, false)
            value.addSpeed(speedBoost, value, 0, false)
          }
        })
      }, 16) // delay to next tick, targeting 60 ticks per second
    }, effect)
  }
}

export class FlyingProtectionEffect extends BeforeTakingDamageEffect {
  priority = 1
  flyingProtection: number = 0
  constructor(effect: EffectEnum) {
    super(
      ({
        pokemon,
        attacker,
        board,
        residualDamage
      }: BeforeTakingDamageEffectArgs) => {
        // Flying protection
        if (
          this.flyingProtection > 0 &&
          residualDamage > 0 &&
          pokemon.hp > 0 &&
          pokemon.canMove &&
          !pokemon.status.paralysis
        ) {
          const hpRatioAfterDamage =
            (pokemon.hp - residualDamage) / pokemon.maxHP
          const shouldProcAt50 =
            pokemon.effects.has(EffectEnum.MAX_AIRSTREAM) ||
            pokemon.effects.has(EffectEnum.SKYDIVE)
          const lastHpThreshold = shouldProcAt50
            ? EffectConfigs.MAX_AIRSTREAM.secondHpThresholdPercent / 100
            : EffectConfigs.TAILWIND.hpThresholdPercent / 100
          const firstHpThreshold =
            EffectConfigs.MAX_AIRSTREAM.firstHpThresholdPercent / 100

          if (
            ((this.flyingProtection === 1 &&
              hpRatioAfterDamage < lastHpThreshold) ||
              (shouldProcAt50 &&
                this.flyingProtection === 2 &&
                hpRatioAfterDamage < firstHpThreshold)) &&
            residualDamage < pokemon.maxHP // damage ceiling to not proc on OHKO/Curse
          ) {
            this.flyingProtection--
            if (!canDodge(pokemon, attacker)) {
              // fly away next tick: skydiving now would block the rest of this hit
              pokemon.commands.push(
                new DelayedCommand(() => {
                  if (pokemon.hp > 0) pokemon.flyAway(board)
                }, 0)
              )
              return {} // triggers the fly away but doesn't dodge the damage
            }
            pokemon.flyAway(board)
            pokemon.count.dodgeCount++
            return {
              newDeath: false,
              newTakenDamage: 0,
              newResidualDamage: 0
            }
          }
        }
      },
      effect
    )

    if (effect === EffectEnum.FEATHER_DANCE || effect === EffectEnum.TAILWIND) {
      this.flyingProtection = 1
    } else if (
      effect === EffectEnum.MAX_AIRSTREAM ||
      effect === EffectEnum.SKYDIVE
    ) {
      this.flyingProtection = 2
    }
  }
}

export class FightingKnockbackEffect extends OnDamageReceivedEffect {
  constructor(effect: EffectEnum) {
    super(({ pokemon, board, isRetaliation }: OnDamageReceivedEffectArgs) => {
      // Fighting knockback for Pikachu Libre
      if (
        pokemon.passive === Passive.PIKACHU_LIBRE &&
        pokemon.count.fightingBlockCount > 0 &&
        pokemon.count.fightingBlockCount %
          SynergyConfigs.FIGHTING.knockbackHitCount ===
          0
      ) {
        pokemon.status.triggerRage(2000, pokemon)
      }

      // Fighting knockback
      if (
        pokemon.count.fightingBlockCount > 0 &&
        pokemon.count.fightingBlockCount %
          SynergyConfigs.FIGHTING.knockbackHitCount ===
          0 &&
        !isRetaliation &&
        distanceC(
          pokemon.positionX,
          pokemon.positionY,
          pokemon.targetX,
          pokemon.targetY
        ) === 1
      ) {
        const targetAtContact = board.getEntityOnCell(
          pokemon.targetX,
          pokemon.targetY
        )
        if (
          !targetAtContact ||
          targetAtContact.range > 1 ||
          distanceC(
            pokemon.targetX,
            pokemon.targetY,
            pokemon.positionX,
            pokemon.positionY
          ) > 1
        ) {
          // no target or not at contact
          return
        }

        const destination = board.getSafePlaceAwayFrom(
          pokemon.targetX,
          pokemon.targetY,
          targetAtContact.team
        )
        if (
          destination &&
          targetAtContact.items.has(Item.PROTECTIVE_PADS) === false
        ) {
          targetAtContact.shield = 0
          targetAtContact.handleDamage({
            damage: pokemon.atk,
            board,
            attackType: AttackType.PHYSICAL,
            attacker: pokemon,
            shouldTargetGainMana: true,
            isRetaliation: true
          })
          targetAtContact.moveTo(destination.x, destination.y, board, true)
        }
      }
    }, effect)
  }
}

export const fightingTrainingEffect = new OnBenchedDuringFightEffect(
  ({ pokemon, player }) => {
    const pillar = schemaValues(player.board).find((p) => {
      return (
        isIn(Pillars, p.name) &&
        isOnBench(p) &&
        p.positionX === pokemon.positionX - 1
      )
    })

    if (pillar || (isOnBench(pokemon) && pokemon.positionX === 0)) {
      pokemon.action = PokemonActionState.TRAINING
    }
  }
)

export const onFlowerMonDeath = new OnDeathEffect(({ pokemon, board }) => {
  if (!pokemon.player) return
  if (!pokemon.isGhostOpponent) {
    pokemon.player.collectMulch(pokemon.stars)
  }

  const potsAvailable = getFlowerPotsUnlocked(pokemon.player)
  let nextPot: FlowerPot | undefined
  if (pokemon.team === Team.RED_TEAM) {
    nextPot = potsAvailable[pokemon.simulation.redFlowerSpawn]
    pokemon.simulation.redFlowerSpawn++
  } else {
    nextPot = potsAvailable[pokemon.simulation.blueFlowerSpawn]
    pokemon.simulation.blueFlowerSpawn++
  }

  if (nextPot) {
    const spawnSpot = board.getFarthestTargetCoordinateAvailablePlace(
      pokemon,
      true
    )
    if (spawnSpot) {
      const flowerToSpawn = pokemon.player.flowerPots.find((p) =>
        FlowerMonByPot[nextPot].includes(p.name)
      )
      if (!flowerToSpawn) {
        return console.error("No flower found to spawn for pot ", nextPot)
      }
      const entity = pokemon.simulation.addPokemon(
        flowerToSpawn,
        spawnSpot.x,
        spawnSpot.y,
        pokemon.team,
        true
      )
      entity.action = PokemonActionState.BLOSSOM
      entity.cooldown = 1000
      pokemon.player.pokemonsPlayed.add(flowerToSpawn.name)
    }
  }
})

export const wildBerserkEffect = new OnDamageReceivedEffect(
  ({ pokemon }: OnDamageReceivedEffectArgs) => {
    const { hpThresholdPercent, shield, durationSeconds } =
      EffectConfigs.BERSERK
    const { speed, baseAttackBonusPercent } = EffectConfigs.HUSTLE
    if (
      pokemon.hp > 0 &&
      pokemon.hp < (hpThresholdPercent / 100) * pokemon.maxHP
    ) {
      pokemon.addSpeed(speed, pokemon, 0, false)
      pokemon.addAttack(
        Math.ceil((baseAttackBonusPercent / 100) * pokemon.baseAtk),
        pokemon,
        0,
        false
      )
      pokemon.addShield(shield, pokemon, 0, false)
      // Remove the effect to avoid multiple triggers
      pokemon.effectsSet.delete(wildBerserkEffect)
      // Remove after 3 seconds
      pokemon.commands.push(
        new DelayedCommand(() => {
          pokemon.addSpeed(-speed, pokemon, 0, false)
          pokemon.addAttack(
            -Math.ceil((baseAttackBonusPercent / 100) * pokemon.baseAtk),
            pokemon,
            0,
            false
          )
        }, durationSeconds * 1000)
      )
    }
  }
)

export const normalShieldEffect = new OnSimulationStartEffect(
  ({ entity, simulation }) => {
    let shieldBonus = 0
    if (entity.effects.has(EffectEnum.STAMINA)) {
      shieldBonus = EffectConfigs.STAMINA.shield
    }
    if (entity.effects.has(EffectEnum.STRENGTH)) {
      shieldBonus += EffectConfigs.STRENGTH.shield
    }
    if (entity.effects.has(EffectEnum.ENDURE)) {
      shieldBonus += EffectConfigs.ENDURE.shield
    }
    if (entity.effects.has(EffectEnum.PURE_POWER)) {
      shieldBonus += EffectConfigs.PURE_POWER.shield
      if (schemaValues(entity.items).some((item) => Scarves.includes(item))) {
        // All Silk Scarf-made item holders gain 30% base Attack and 30 Ability Power.
        const { baseAttackBonusPercent, abilityPower } =
          EffectConfigs.PURE_POWER
        entity.addAttack(
          Math.round((baseAttackBonusPercent / 100) * entity.baseAtk),
          entity,
          0,
          false
        )
        entity.addAbilityPower(abilityPower, entity, 0, false)
      }
    }
    if (shieldBonus >= 0) {
      entity.addShield(shieldBonus, entity, 0, false)
      const cells = simulation.board.getAdjacentCells(
        entity.positionX,
        entity.positionY
      )

      cells.forEach((cell) => {
        if (cell.value && entity.team == cell.value.team) {
          cell.value.addShield(shieldBonus, entity, 0, false)
        }
      })
    }
  }
)

export const bugSwarmSpawnEffect = new OnStageStartEffect(
  ({ player, room }) => {
    if (getFreeSpaceOnBench(player.board) > 0 && !player.isBot) {
      const bugsNotFinal = [...player.board.values()]
        .filter(
          (p) => p.hasSynergy(Synergy.BUG) && !EvolutionManager.isFinal(p)
        )
        .sort((a, b) => RarityPriority[a.rarity] - RarityPriority[b.rarity])
      if (bugsNotFinal.length > 0) {
        const spawn = getPokemonBaseline(bugsNotFinal[0]!.name)
        room.spawnOnBench(player, spawn, "nest")
      }
    }
  },
  EffectEnum.HEART_OF_THE_SWARM
)

/*
Wand effects cannot be implemented as OnHitEffect because we need the extra
special damage to be part of the total damage of the attack, so that these 
instances of damage are not reduced separately by fighting synergy effect
*/
export function applyWandEffects({
  pokemon,
  target,
  crit,
  loadedDiceSecondaryHit = false
}: {
  pokemon: PokemonEntity
  target: PokemonEntity
  crit: boolean
  loadedDiceSecondaryHit?: boolean
}): { takenDamage: number; death: boolean } {
  const board = pokemon.simulation.board
  const wands = pokemon.player?.items.filter((item) => isIn(Wands, item)) ?? []
  if (wands.length === 0) {
    return { takenDamage: 0, death: false }
  }

  let specialDamageFactor = 0

  for (const wand of wands) {
    specialDamageFactor += 0.2
    switch (wand) {
      case Item.CONFUSE_WAND: {
        if (chance(0.05, pokemon)) {
          target.status.triggerConfusion(2000, target, pokemon)
          target.addSpecialDefense(-3, pokemon, 0, false)
        }
        break
      }
      case Item.PETRIFY_WAND: {
        if (chance(0.05, pokemon)) {
          target.status.triggerLocked(2000, target)
          target.addDefense(-3, pokemon, 0, false)
        }
        break
      }
      case Item.SLOW_WAND: {
        if (chance(0.05, pokemon)) {
          target.status.triggerParalysis(2000, target, pokemon)
          target.addSpeed(-10, pokemon, 0, false)
        }
        break
      }
      case Item.SLUMBER_WAND: {
        if (chance(0.05, pokemon)) {
          target.status.triggerSleep(2000, target)
          target.addAttack(-3, pokemon, 0, false)
        }
        break
      }
      case Item.BLAST_WAND: {
        if (crit) {
          specialDamageFactor += 0.3
          pokemon.broadcastAbility({ skill: "PUFF_PINK" })
        }
        break
      }
      case Item.SPIRIT_WAND: {
        specialDamageFactor += pokemon.count.ult * 0.05
        if (chance(0.2, pokemon)) {
          pokemon.addPP(5, pokemon, 0, false)
        }
        break
      }
      case Item.GUIDING_WAND: {
        if (chance(0.5, pokemon)) {
          const lowestHpAdjacentEnemy = board
            .getAdjacentCells(target.positionX, target.positionY)
            .filter((cell) => cell.value && cell.value.team !== pokemon.team)
            .map((cell) => cell.value as PokemonEntity)
            .reduce(
              (lowest, current) =>
                current.hp / current.maxHP < lowest.hp / lowest.maxHP
                  ? current
                  : lowest,
              target
            )
          target = lowestHpAdjacentEnemy || target
          if (lowestHpAdjacentEnemy) {
            pokemon.broadcastAbility({
              skill: "FAIRY_SPLASH",
              targetX: lowestHpAdjacentEnemy.positionX,
              targetY: lowestHpAdjacentEnemy.positionY
            })
          }
        }
        break
      }
      case Item.SURROUND_WAND: {
        const adjacentEnemies = board
          .getAdjacentCells(pokemon.positionX, pokemon.positionY)
          .filter((cell) => cell.value && cell.value.team !== pokemon.team)
        specialDamageFactor += 0.05 * adjacentEnemies.length
        break
      }
      case Item.TWO_EDGED_WAND: {
        specialDamageFactor += 0.3
        break
      }
    }
  }

  const specialDamage =
    specialDamageFactor * pokemon.atk * (loadedDiceSecondaryHit ? 0.75 : 1)
  let { takenDamage, death } = target.handleSpecialDamage(
    specialDamage,
    board,
    AttackType.SPECIAL,
    pokemon,
    false,
    false
  )

  // effects based on wands special damage, applied after calculation
  for (const wand of wands) {
    switch (wand) {
      case Item.HP_SWAP_WAND: {
        if (chance(0.2, pokemon)) {
          target.addMaxHP(-Math.floor(takenDamage), pokemon, 0, false)
          if (target.items.has(Item.TWIST_BAND) === false) {
            pokemon.addMaxHP(Math.floor(takenDamage), pokemon, 0, false)
          }
        }
        break
      }
      case Item.SURROUND_WAND: {
        if (chance(0.1, pokemon)) {
          const adjacentEnemies = board
            .getAdjacentCells(pokemon.positionX, pokemon.positionY)
            .filter(
              (cell) =>
                cell.value &&
                cell.value.team !== pokemon.team &&
                cell.value.id !== target.id
            )
            .map((cell) => cell.value as PokemonEntity)
          pokemon.broadcastAbility({ skill: "FAIRY_CRIT" })
          adjacentEnemies
            .filter((e) => e.id !== target.id)
            .forEach((enemy) => {
              const { takenDamage: additionalDamage, death: adjacentDeath } =
                enemy.handleSpecialDamage(
                  specialDamage,
                  board,
                  AttackType.SPECIAL,
                  pokemon,
                  false,
                  false
                )
              takenDamage += additionalDamage
              if (adjacentDeath) death = true
            })
        }
        break
      }
      case Item.TWO_EDGED_WAND: {
        if (
          !chance(0.8, pokemon) &&
          pokemon.items.has(Item.PROTECTIVE_PADS) === false
        ) {
          // self-inflict the same damage
          const selfDamage = specialDamage
          pokemon.handleSpecialDamage(
            selfDamage,
            board,
            AttackType.SPECIAL,
            pokemon,
            false,
            false
          )
        }
        break
      }
      case Item.WARP_WAND: {
        if (chance(0.05, pokemon) && target.hp > 0) {
          const teleportationCell = board.getTeleportationCell(
            target.positionX,
            target.positionY,
            target.team
          )
          if (teleportationCell) {
            pokemon.broadcastAbility({
              skill: "WARP_WAND",
              targetX: target.positionX,
              targetY: target.positionY
            })
            pokemon.broadcastAbility({
              skill: "WARP_WAND",
              targetX: target.positionX,
              targetY: target.positionY
            })
            target.moveTo(teleportationCell.x, teleportationCell.y, board, true)
          }
        }
        break
      }
      case Item.SWITCHER_WAND: {
        if (chance(0.05, pokemon) && target.hp > 0) {
          const farthestTarget = pokemon.state.getFarthestTarget(pokemon, board)
          if (farthestTarget) {
            pokemon.broadcastAbility({
              skill: "WARP_WAND",
              targetX: target.positionX,
              targetY: target.positionY
            })
            pokemon.broadcastAbility({
              skill: "WARP_WAND",
              targetX: farthestTarget.positionX,
              targetY: farthestTarget.positionY
            })
            target.moveTo(
              farthestTarget.positionX,
              farthestTarget.positionY,
              board,
              true
            )
          }
        }
        break
      }
      case Item.WHIRLWIND_WAND: {
        if (chance(0.05, pokemon)) {
          pokemon.broadcastAbility({ skill: "WHIRLWIND_WAND" })
          effectInLine(board, pokemon, target, (cell) => {
            if (cell.value && cell.value.team !== pokemon.team) {
              const freeCellInTheBack = board.getSafePlaceAwayFrom(
                cell.value.positionX,
                cell.value.positionY,
                cell.value.team,
                2
              )
              if (freeCellInTheBack) {
                cell.value.moveTo(
                  freeCellInTheBack.x,
                  freeCellInTheBack.y,
                  board,
                  true
                )
              }
            }
          })
        }
        break
      }
      case Item.TUNNEL_WAND: {
        if (chance(0.05, pokemon)) {
          pokemon.broadcastAbility({ skill: "FAIRY_TUNNEL" })
          effectInLine(board, pokemon, target, (cell) => {
            if (
              cell.value != null &&
              cell.value.team !== pokemon.team &&
              cell.value.id !== target.id
            ) {
              const { takenDamage: tunnelTakenDamage, death: tunnelDeath } =
                cell.value.handleSpecialDamage(
                  specialDamage,
                  board,
                  AttackType.SPECIAL,
                  pokemon,
                  false,
                  false
                )
              takenDamage += tunnelTakenDamage
              if (tunnelDeath) death = true
            }
          })
        }
        break
      }
    }
  }

  return { takenDamage, death }
}

export const pounceWandEffect = new OnAttackReceivedEffect(
  ({
    pokemon,
    board,
    totalDamage,
    attacker,
    crit
  }: OnAttackReceivedEffectArgs) => {
    // proc fairy splash damage
    if (
      pokemon.fairySplashCooldown === 0 &&
      attacker &&
      (crit || chance(0.1, pokemon))
    ) {
      const shockDamageFactor = 0.3
      const shockDamage = min(1)(Math.round(shockDamageFactor * totalDamage))
      pokemon.count.fairyCritCount++
      pokemon.fairySplashCooldown = 250

      const distance = distanceC(
        pokemon.positionX,
        pokemon.positionY,
        attacker.positionX,
        attacker.positionY
      )

      if (distance <= 1) {
        // melee range
        board
          .getAdjacentCells(pokemon.positionX, pokemon.positionY, false)
          .forEach((cell) => {
            if (
              cell.value &&
              cell.value.team !== pokemon.team &&
              cell.value.items.has(Item.PROTECTIVE_PADS) === false
            ) {
              cell.value.handleDamage({
                damage: shockDamage,
                board,
                attackType: AttackType.SPECIAL,
                attacker: pokemon,
                isRetaliation: true,
                shouldTargetGainMana: true
              })
            }
          })
      }
    }
  }
)

export const cloneBugs = ({
  board,
  teamIndex,
  player,
  effects,
  simulation
}: {
  board: MapSchema<Pokemon, string>
  teamIndex: number
  player: Player | undefined
  effects: Set<EffectEnum>
  simulation: Simulation
}) => {
  const bugTeam: IPokemon[] = []
  board.forEach((pkm) => {
    if (
      (pkm.hasSynergy(Synergy.BUG) || pkm.dishes.has(Item.RAINBOW_BEAN)) &&
      pkm.positionY !== 0
    ) {
      bugTeam.push(pkm)
    }
  })
  bugTeam.sort((a, b) => getUnitScore(b) - getUnitScore(a))

  let numberOfBugsToClone = 0
  if (effects.has(EffectEnum.COCOON)) {
    numberOfBugsToClone = EffectConfigs.COCOON.copies
  }
  if (effects.has(EffectEnum.INFESTATION)) {
    numberOfBugsToClone = EffectConfigs.INFESTATION.copies
  }
  if (effects.has(EffectEnum.HORDE)) {
    numberOfBugsToClone = EffectConfigs.HORDE.copies
  }
  if (effects.has(EffectEnum.HEART_OF_THE_SWARM)) {
    numberOfBugsToClone = EffectConfigs.HEART_OF_THE_SWARM.copies
  }
  numberOfBugsToClone = Math.min(numberOfBugsToClone, bugTeam.length)

  for (let i = 0; i < numberOfBugsToClone; i++) {
    let numberOfClones = 1
    const pokemonCloned = bugTeam[i]
    let clonePkm = pokemonCloned.name

    if (pokemonCloned.passive === Passive.VESPIQUEN) {
      numberOfClones = 2
      clonePkm = Pkm.COMBEE
    }

    for (
      let numberOfClone = 0;
      numberOfClone < numberOfClones;
      numberOfClone++
    ) {
      const clone = PokemonFactory.createPokemonFromName(clonePkm, player)
      clone.stacks = pokemonCloned.stacks

      const coord = simulation.getClosestFreeCellToPokemon(
        pokemonCloned,
        teamIndex
      )
      if (coord) {
        const cloneEntity = simulation.addPokemon(
          clone,
          coord.x,
          coord.y,
          teamIndex,
          true
        )
        if (pokemonCloned.items.has(Item.SHED_SHELL)) {
          const team =
            teamIndex === Team.BLUE_TEAM
              ? simulation.blueTeam
              : simulation.redTeam
          const clonedEntity = schemaValues(team).find(
            (p) => p.refToBoardPokemon.id === pokemonCloned.id
          )
          if (clonedEntity) {
            clonedEntity.addMaxHP(
              -0.5 * pokemonCloned.maxHP,
              clonedEntity,
              0,
              false
            )
          }

          cloneEntity.addMaxHP(-0.5 * clone.maxHP, cloneEntity, 0, false)
        }
      }
    }
  }
}

const growBerryTreesEffect = new OnStageStartEffect(({ player }) => {
  const nbTrees = max(3)(getSynergyTier(player.synergies, Synergy.GRASS))
  for (let i = 0; i < nbTrees; i++) {
    player.berryTreesStages[i] = max(3)(player.berryTreesStages[i] + 1)
  }
})

const grassHealEffect = (effect: EffectEnum) =>
  new PeriodicEffect(
    ({ pokemon }) => {
      const heal =
        pokemon.effects.has(EffectEnum.SPORE) ||
        pokemon.effects.has(EffectEnum.OVERGROW)
          ? EffectConfigs.SPORE.heal
          : pokemon.effects.has(EffectEnum.GROWTH)
            ? EffectConfigs.GROWTH.heal
            : EffectConfigs.INGRAIN.heal
      pokemon.handleHeal(heal, pokemon, 0, false)
      pokemon.broadcastAbility({ skill: "GRASS_HEAL" })
    },
    effect,
    SynergyConfigs.GRASS.healIntervalSeconds * 1000
  )

const groundDigEffect = new OnStageStartEffect(({ player, room }) => {
  if (getSynergyTier(player.synergies, Synergy.GROUND) > 0) {
    player.board.forEach((pokemon, pokemonId) => {
      if (pokemon.hasSynergy(Synergy.GROUND) && !isOnBench(pokemon)) {
        const index = (pokemon.positionY - 1) * BOARD_WIDTH + pokemon.positionX
        const maxDepth = SynergyConfigs.GROUND.maxDepth
        const hasAlreadyReachedMaxDepth = player.groundHoles[index] === maxDepth
        const isReachingMaxDepth = player.groundHoles[index] === maxDepth - 1
        if (!hasAlreadyReachedMaxDepth) {
          let buriedItem = isReachingMaxDepth ? player.buriedItems[index] : null
          if (
            pokemon.items.has(Item.EXPLORER_KIT) &&
            isReachingMaxDepth &&
            !buriedItem
          ) {
            if (chance(0.1, pokemon)) {
              buriedItem = Item.BIG_NUGGET
            } else if (chance(0.5, pokemon)) {
              buriedItem = Item.NUGGET
            } else {
              buriedItem = Item.COIN
            }
          }
          room.broadcast(Transfer.DIG, {
            pokemonId,
            buriedItem
          })
          room.clock.setTimeout(() => {
            player.groundHoles[index] = max(maxDepth)(
              player.groundHoles[index] + 1
            )
            PassiveEffects[pokemon.passive]?.forEach((effect) => {
              if (effect instanceof OnGroundDiggingEffect) {
                effect.apply({ pokemon, player })
              }
            })
            player.board.forEach((pokemon) => {
              // Condition based evolutions on ground hole dig
              if (pokemon.evolutionRule.type === EvolutionType.STATE) {
                EvolutionManager.tryEvolve(pokemon, player, {
                  type: EvolutionType.STATE,
                  state: room.state
                })
              } else if (pokemon.evolutionRule.type === EvolutionType.STACK) {
                EvolutionManager.tryEvolve(pokemon, player, {
                  type: EvolutionType.STACK
                })
              }
            })
          }, 1000)

          if (buriedItem) {
            room.clock.setTimeout(() => {
              if (buriedItem === Item.COIN) {
                player.addMoney(1, true, null)
              } else if (buriedItem === Item.NUGGET) {
                player.addMoney(3, true, null)
              } else if (buriedItem === Item.BIG_NUGGET) {
                player.addMoney(10, true, null)
              } else if (buriedItem === Item.TREASURE_BOX) {
                player.items.push(
                  ...pickNRandomIn(ItemComponentsSingleFossil, 2).map(
                    (item) => {
                      return item === Item.FOSSIL_STONE
                        ? pickRandomIn(FossilStones)
                        : item
                    }
                  )
                )
              } else if (isIn(SynergyGems, buriedItem)) {
                const type = SynergyGivenByGem[buriedItem]
                player.bonusSynergies.set(
                  type,
                  (player.bonusSynergies.get(type) ?? 0) + 1
                )
                player.items.push(buriedItem)
                player.updateSynergies()
              } else {
                player.items.push(buriedItem)
              }
            }, 2500)
          }
        }
      }
    })
  }
})

export class FossilPowerEffect extends BeforeTakingDamageEffect {
  synergyTier: number
  constructor(effect: SynergyTier<Synergy.FOSSIL>) {
    super(({ pokemon, residualDamage, takenDamage }) => {
      if (
        pokemon.hasSynergyEffect(Synergy.FOSSIL) &&
        pokemon.hp - residualDamage <=
          (SynergyConfigs.FOSSIL.activationThresholdPercent / 100) *
            pokemon.maxHP
      ) {
        const shield = Math.round(
          pokemon.baseHP *
            (pokemon.effects.has(EffectEnum.FORGOTTEN_POWER)
              ? EffectConfigs.FORGOTTEN_POWER.shieldPercent / 100
              : pokemon.effects.has(EffectEnum.ELDER_POWER)
                ? EffectConfigs.ELDER_POWER.shieldPercent / 100
                : EffectConfigs.ANCIENT_POWER.shieldPercent / 100)
        )
        const attackBonus = pokemon.effects.has(EffectEnum.FORGOTTEN_POWER)
          ? EffectConfigs.FORGOTTEN_POWER.attackPercent / 100
          : pokemon.effects.has(EffectEnum.ELDER_POWER)
            ? EffectConfigs.ELDER_POWER.attackPercent / 100
            : EffectConfigs.ANCIENT_POWER.attackPercent / 100
        pokemon.addShield(shield, pokemon, 0, false)

        //  When the Fossil Synergy effect is triggered, the received shield takes a maximum initial damage equal to 50% of the shield amount
        const damageOnShield = max(0.5 * shield)(residualDamage)

        pokemon.shieldDamageTaken += damageOnShield
        takenDamage += damageOnShield
        pokemon.shield -= damageOnShield
        residualDamage = 0

        pokemon.addAttack(pokemon.baseAtk * attackBonus, pokemon, 0, false)
        pokemon.resetCooldown(500)
        pokemon.broadcastAbility({ skill: "FOSSIL_RESURRECT" })
        SynergyTiers[Synergy.FOSSIL].forEach((e) => {
          pokemon.effects.delete(e)
        })
        pokemon.effectsSet.delete(this)

        return {
          newResidualDamage: residualDamage,
          newTakenDamage: takenDamage
        }
      }
    }, effect)

    this.synergyTier = SynergyTiers[Synergy.FOSSIL].indexOf(effect) + 1
  }
}

const fairyWandsEffects = new SynergyEffect(
  ({ pokemon }: { pokemon: PokemonEntity }) => {
    if (pokemon.player?.items.includes(Item.LONG_WAND) && pokemon.range > 1) {
      pokemon.range += 1
    }
    if (pokemon.player?.items.includes(Item.POUNCE_WAND)) {
      pokemon.effectsSet.add(pounceWandEffect)
    }
  }
)

const steelTeamWideDefenseEffect = new SynergyEffect(
  ({ pokemon }) => {
    pokemon.addDefense(SynergyConfigs.STEEL.teamDefense, pokemon, 0, false)
  },
  { doesNotRequireType: true }
)

const aquaticTeamWideStatusReductionEffect = new SynergyEffect(() => {}, {
  doesNotRequireType: true
})

const iceTeamWideSpeDefEffect = (specialDefense: number) =>
  new SynergyEffect(
    ({ pokemon }) => {
      pokemon.addSpecialDefense(specialDefense, pokemon, 0, false)
    },
    { doesNotRequireType: true }
  )

const spotlightEffect = (effect: EffectEnum) =>
  new SynergyEffect(
    ({ pokemon }) => {
      if (!pokemon.inSpotlight) {
        pokemon.effects.delete(effect)
        return
      }

      pokemon.status.light = true
      if (
        effect === EffectEnum.SHINING_RAY ||
        effect === EffectEnum.LIGHT_PULSE ||
        effect === EffectEnum.ETERNAL_LIGHT ||
        effect === EffectEnum.MAX_ILLUMINATION
      ) {
        const { baseAttackBonusPercent, abilityPower } =
          EffectConfigs.SHINING_RAY
        pokemon.addAttack(
          Math.ceil(pokemon.baseAtk * (baseAttackBonusPercent / 100)),
          pokemon,
          0,
          false
        )
        pokemon.addAbilityPower(abilityPower, pokemon, 0, false)
      }

      if (
        effect === EffectEnum.ETERNAL_LIGHT ||
        effect === EffectEnum.MAX_ILLUMINATION
      ) {
        const { safeguardDurationSeconds, defenseBonusPercent } =
          EffectConfigs.ETERNAL_LIGHT
        pokemon.status.triggerSafeguard(
          safeguardDurationSeconds * 1000,
          pokemon,
          pokemon
        )
        pokemon.addDefense(
          (defenseBonusPercent / 100) * pokemon.baseDef,
          pokemon,
          0,
          false
        )
        pokemon.addSpecialDefense(
          (defenseBonusPercent / 100) * pokemon.baseSpeDef,
          pokemon,
          0,
          false
        )
      }

      if (effect === EffectEnum.MAX_ILLUMINATION) {
        pokemon.addShield(
          EffectConfigs.MAX_ILLUMINATION.shield,
          pokemon,
          0,
          false
        )
        pokemon.status.addResurrection(pokemon)
      }
    },
    { doesNotRequireType: true }
  )

const amorphousTeamWideBuffEffect = (effect: EffectEnum) =>
  new SynergyEffect(
    ({ pokemon }) => {
      const activeSynergies =
        pokemon.player?.synergies.countActiveSynergies() ?? 0
      const tier =
        SynergyTiers[Synergy.AMORPHOUS].findIndex(
          (tierEffect) => tierEffect === effect
        ) + 1
      const speedFactor = AMORPHOUS_SPEED_BUFF_PER_SYNERGY_TIER[tier] ?? 0
      const hpFactor = AMORPHOUS_HP_BUFF_PER_SYNERGY_TIER[tier] ?? 0
      pokemon.addSpeed(speedFactor * activeSynergies, pokemon, 0, false)
      pokemon.addMaxHP(hpFactor * activeSynergies, pokemon, 0, false)
    },
    { doesNotRequireType: true }
  )

const ghostDodgeEffect = new SynergyEffect(({ pokemon }) => {
  pokemon.addDodgeChance(
    SynergyConfigs.GHOST.effectChance.value / 100,
    pokemon,
    0,
    false
  )
})
const dragonBuffEffect = (effect: EffectEnum) =>
  new SynergyEffect(({ pokemon }) => {
    const player = pokemon.player
    if (!player) return

    const dragonLevel = schemaValues(player.board).reduce(
      (acc, p) =>
        acc + (p.hasSynergy(Synergy.DRAGON) && !isOnBench(p) ? p.stars : 0),
      0
    )
    if (
      effect === EffectEnum.DRAGON_SCALES ||
      effect === EffectEnum.DRAGON_DANCE
    ) {
      const shield = dragonLevel * EffectConfigs.DRAGON_SCALES.shieldPerStar
      pokemon.addShield(shield, pokemon, 0, false)
    }
    if (effect === EffectEnum.DRAGON_DANCE) {
      const { abilityPowerPerStar, speedPerStar } = EffectConfigs.DRAGON_DANCE
      pokemon.addAbilityPower(
        dragonLevel * abilityPowerPerStar,
        pokemon,
        0,
        false
      )
      pokemon.addSpeed(dragonLevel * speedPerStar, pokemon, 0, false)
    }
  })
const artificialBuffEffect = (effect: EffectEnum) =>
  new SynergyEffect(({ pokemon }) => {
    if (pokemon.items.size === 0) {
      pokemon.effects.delete(effect)
      return
    }

    const nbItems = max(3)(
      pokemon.items.size + (pokemon.items.has(Item.WONDER_BOX) ? 1 : 0)
    )
    const itemBonusPercent = {
      [EffectEnum.TOOL_SCRAPPER]: 0,
      [EffectEnum.LINK_CABLE]: EffectConfigs.LINK_CABLE.itemBonusPercent,
      [EffectEnum.GOOGLE_SPECS]: EffectConfigs.GOOGLE_SPECS.itemBonusPercent
    }[effect]
    pokemon.addAttack(
      (itemBonusPercent / 100) * pokemon.baseAtk * nbItems,
      pokemon,
      0,
      false
    )
    pokemon.addAbilityPower(itemBonusPercent * nbItems, pokemon, 0, false)
    pokemon.addShield(
      (itemBonusPercent / 100) * pokemon.maxHP * nbItems,
      pokemon,
      0,
      false
    )
  })

//TODO: move more synergy effects from applyEffect to here
export const SynergyEffects: Partial<
  Record<EffectEnum, (Effect<any> | ((effect: EffectEnum) => Effect<any>))[]>
> = {
  [EffectEnum.STEEL_SURGE]: [steelTeamWideDefenseEffect],
  [EffectEnum.STEEL_SPIKE]: [steelTeamWideDefenseEffect],
  [EffectEnum.CORKSCREW_CRASH]: [steelTeamWideDefenseEffect],
  [EffectEnum.MAX_MELTDOWN]: [steelTeamWideDefenseEffect],
  [EffectEnum.SWIFT_SWIM]: [aquaticTeamWideStatusReductionEffect],
  [EffectEnum.HYDRATION]: [aquaticTeamWideStatusReductionEffect],
  [EffectEnum.WATER_VEIL]: [aquaticTeamWideStatusReductionEffect],
  [EffectEnum.SURGE_SURFER]: [aquaticTeamWideStatusReductionEffect],
  [EffectEnum.CHILLY]: [
    iceTeamWideSpeDefEffect(EffectConfigs.CHILLY.specialDefense)
  ],
  [EffectEnum.FROSTY]: [
    iceTeamWideSpeDefEffect(EffectConfigs.FROSTY.specialDefense)
  ],
  [EffectEnum.FREEZING]: [
    iceTeamWideSpeDefEffect(EffectConfigs.FREEZING.specialDefense)
  ],
  [EffectEnum.SHEER_COLD]: [
    iceTeamWideSpeDefEffect(EffectConfigs.SHEER_COLD.specialDefense)
  ],
  [EffectEnum.SHINING_RAY]: [spotlightEffect(EffectEnum.SHINING_RAY)],
  [EffectEnum.LIGHT_PULSE]: [spotlightEffect(EffectEnum.LIGHT_PULSE)],
  [EffectEnum.ETERNAL_LIGHT]: [spotlightEffect(EffectEnum.ETERNAL_LIGHT)],
  [EffectEnum.MAX_ILLUMINATION]: [spotlightEffect(EffectEnum.MAX_ILLUMINATION)],
  [EffectEnum.QUICK_FEET]: [
    new SynergyEffect(({ pokemon }) => {
      pokemon.addSpeed(EffectConfigs.QUICK_FEET.speed, pokemon, 0, false)
    })
  ],
  [EffectEnum.RUN_AWAY]: [
    new SynergyEffect(({ pokemon }) => {
      pokemon.addSpeed(EffectConfigs.RUN_AWAY.speed, pokemon, 0, false)
    })
  ],
  [EffectEnum.HUSTLE]: [
    new SynergyEffect(({ pokemon }) => {
      const { baseAttackBonusPercent, speed } = EffectConfigs.HUSTLE
      pokemon.addAttack(
        Math.ceil((baseAttackBonusPercent / 100) * pokemon.baseAtk),
        pokemon,
        0,
        false
      )
      pokemon.addSpeed(speed, pokemon, 0, false)
    })
  ],
  [EffectEnum.BERSERK]: [
    new SynergyEffect(({ pokemon }) => {
      pokemon.effectsSet.add(wildBerserkEffect)
      const { baseAttackBonusPercent, speed } = EffectConfigs.HUSTLE
      pokemon.addAttack(
        Math.ceil((baseAttackBonusPercent / 100) * pokemon.baseAtk),
        pokemon,
        0,
        false
      )
      pokemon.addSpeed(speed, pokemon, 0, false)
    })
  ],
  [EffectEnum.FLUID]: [amorphousTeamWideBuffEffect(EffectEnum.FLUID)],
  [EffectEnum.SHAPELESS]: [amorphousTeamWideBuffEffect(EffectEnum.SHAPELESS)],
  [EffectEnum.ETHEREAL]: [amorphousTeamWideBuffEffect(EffectEnum.ETHEREAL)],
  [EffectEnum.CURSE_OF_VULNERABILITY]: [ghostDodgeEffect],
  [EffectEnum.CURSE_OF_WEAKNESS]: [ghostDodgeEffect],
  [EffectEnum.CURSE_OF_TORMENT]: [ghostDodgeEffect],
  [EffectEnum.CURSE_OF_FATE]: [ghostDodgeEffect],
  [EffectEnum.DRAGON_ENERGY]: [dragonBuffEffect(EffectEnum.DRAGON_ENERGY)],
  [EffectEnum.DRAGON_SCALES]: [dragonBuffEffect(EffectEnum.DRAGON_SCALES)],
  [EffectEnum.DRAGON_DANCE]: [dragonBuffEffect(EffectEnum.DRAGON_DANCE)],
  [EffectEnum.TOOL_SCRAPPER]: [artificialBuffEffect(EffectEnum.TOOL_SCRAPPER)],
  [EffectEnum.LINK_CABLE]: [artificialBuffEffect(EffectEnum.LINK_CABLE)],
  [EffectEnum.GOOGLE_SPECS]: [artificialBuffEffect(EffectEnum.GOOGLE_SPECS)],
  [EffectEnum.HONE_CLAWS]: [
    new SynergyEffect(({ pokemon }) => {
      const { critChancePercent, critPowerPercent } = EffectConfigs.HONE_CLAWS
      pokemon.addCritChance(critChancePercent, pokemon, 0, false)
      pokemon.addCritPower(critPowerPercent, pokemon, 0, false)
    })
  ],
  [EffectEnum.ASSURANCE]: [
    new SynergyEffect(({ pokemon }) => {
      const { critChancePercent, critPowerPercent } = EffectConfigs.ASSURANCE
      pokemon.addCritChance(critChancePercent, pokemon, 0, false)
      pokemon.addCritPower(critPowerPercent, pokemon, 0, false)
    })
  ],
  [EffectEnum.BEAT_UP]: [
    new SynergyEffect(({ pokemon }) => {
      const { critChancePercent, critPowerPercent } = EffectConfigs.BEAT_UP
      pokemon.addCritChance(critChancePercent, pokemon, 0, false)
      pokemon.addCritPower(critPowerPercent, pokemon, 0, false)
    })
  ],
  [EffectEnum.ANCIENT_POWER]: [
    () => new FossilPowerEffect(EffectEnum.ANCIENT_POWER)
  ],
  [EffectEnum.ELDER_POWER]: [
    () => new FossilPowerEffect(EffectEnum.ELDER_POWER)
  ],
  [EffectEnum.FORGOTTEN_POWER]: [
    () => new FossilPowerEffect(EffectEnum.FORGOTTEN_POWER)
  ],
  [EffectEnum.FLAME_BODY]: [() => new FireHitEffect(EffectEnum.FLAME_BODY)],
  [EffectEnum.WILDFIRE]: [() => new FireHitEffect(EffectEnum.WILDFIRE)],
  [EffectEnum.BLAZE]: [() => new FireHitEffect(EffectEnum.BLAZE)],
  [EffectEnum.DESOLATE_LAND]: [
    () => new FireHitEffect(EffectEnum.DESOLATE_LAND)
  ],
  [EffectEnum.INGRAIN]: [growBerryTreesEffect, grassHealEffect],
  [EffectEnum.GROWTH]: [growBerryTreesEffect, grassHealEffect],
  [EffectEnum.SPORE]: [growBerryTreesEffect, grassHealEffect],
  [EffectEnum.OVERGROW]: [growBerryTreesEffect, grassHealEffect],
  [EffectEnum.STAMINA]: [normalShieldEffect],
  [EffectEnum.STRENGTH]: [normalShieldEffect],
  [EffectEnum.ENDURE]: [normalShieldEffect],
  [EffectEnum.PURE_POWER]: [normalShieldEffect],
  [EffectEnum.RISING_VOLTAGE]: [electricTripleAttackEffect],
  [EffectEnum.POWER_SURGE]: [electricTripleAttackEffect],
  [EffectEnum.SUPERCHARGED]: [electricTripleAttackEffect],
  [EffectEnum.GUTS]: [(effect) => new FightingKnockbackEffect(effect)],
  [EffectEnum.STURDY]: [(effect) => new FightingKnockbackEffect(effect)],
  [EffectEnum.DEFIANT]: [(effect) => new FightingKnockbackEffect(effect)],
  [EffectEnum.COACHING]: [(effect) => new FightingKnockbackEffect(effect)],
  [EffectEnum.BULK_UP]: [() => new OnFieldDeathEffect(EffectEnum.BULK_UP)],
  [EffectEnum.RAGE]: [() => new OnFieldDeathEffect(EffectEnum.RAGE)],
  [EffectEnum.ANGER_POINT]: [
    () => new OnFieldDeathEffect(EffectEnum.ANGER_POINT)
  ],
  [EffectEnum.HEART_OF_THE_SWARM]: [bugSwarmSpawnEffect],
  [EffectEnum.PURSUIT]: [
    monsterFlinchOnAttackEffect(EffectEnum.PURSUIT),
    () => new MonsterKillEffect(EffectEnum.PURSUIT)
  ],
  [EffectEnum.BRUTAL_SWING]: [
    monsterFlinchOnAttackEffect(EffectEnum.BRUTAL_SWING),
    () => new MonsterKillEffect(EffectEnum.BRUTAL_SWING)
  ],
  [EffectEnum.POWER_TRIP]: [
    monsterFlinchOnAttackEffect(EffectEnum.POWER_TRIP),
    () => new MonsterKillEffect(EffectEnum.POWER_TRIP)
  ],
  [EffectEnum.MERCILESS]: [
    monsterFlinchOnAttackEffect(EffectEnum.MERCILESS),
    () => new MonsterKillEffect(EffectEnum.MERCILESS)
  ],
  [EffectEnum.PRECOGNITION]: [
    new SynergyEffect(({ pokemon }) =>
      pokemon.addAbilityPower(
        EffectConfigs.PRECOGNITION.abilityPower,
        pokemon,
        0,
        false
      )
    )
  ],
  [EffectEnum.AURA]: [
    new SynergyEffect(({ pokemon }) =>
      pokemon.addAbilityPower(
        EffectConfigs.AURA.abilityPower,
        pokemon,
        0,
        false
      )
    )
  ],
  [EffectEnum.TRANSCENDENCE]: [
    new SynergyEffect(({ pokemon }) =>
      pokemon.addAbilityPower(
        EffectConfigs.TRANSCENDENCE.abilityPower,
        pokemon,
        0,
        false
      )
    )
  ],
  [EffectEnum.MEDITATE]: [humanHealEffect],
  [EffectEnum.FOCUS_ENERGY]: [humanHealEffect],
  [EffectEnum.CALM_MIND]: [humanHealEffect],
  [EffectEnum.TAILWIND]: [(effect) => new FlyingProtectionEffect(effect)],
  [EffectEnum.FEATHER_DANCE]: [(effect) => new FlyingProtectionEffect(effect)],
  [EffectEnum.MAX_AIRSTREAM]: [(effect) => new FlyingProtectionEffect(effect)],
  [EffectEnum.SKYDIVE]: [(effect) => new FlyingProtectionEffect(effect)],
  [EffectEnum.COTTONWEED]: [onFlowerMonDeath],
  [EffectEnum.FLYCATCHER]: [onFlowerMonDeath],
  [EffectEnum.FRAGRANT]: [onFlowerMonDeath],
  [EffectEnum.FLOWER_POWER]: [onFlowerMonDeath],
  [EffectEnum.BATTLE_ARMOR]: [
    new SynergyEffect(({ pokemon }) =>
      pokemon.addDefense(EffectConfigs.BATTLE_ARMOR.defense, pokemon, 0, false)
    )
  ],
  [EffectEnum.MOUTAIN_RESISTANCE]: [
    new SynergyEffect(({ pokemon }) =>
      pokemon.addDefense(
        EffectConfigs.MOUTAIN_RESISTANCE.defense,
        pokemon,
        0,
        false
      )
    )
  ],
  [EffectEnum.DIAMOND_STORM]: [
    new SynergyEffect(({ pokemon }) =>
      pokemon.addDefense(EffectConfigs.DIAMOND_STORM.defense, pokemon, 0, false)
    )
  ],
  [EffectEnum.AROMATIC_MIST]: [fairyWandsEffects],
  [EffectEnum.FAIRY_AURA]: [fairyWandsEffects],
  [EffectEnum.PIXILATE]: [fairyWandsEffects],
  [EffectEnum.MOON_FORCE]: [
    fairyWandsEffects,
    new SynergyEffect(({ pokemon }) => {
      pokemon.addLuck(EffectConfigs.MOON_FORCE.luck, pokemon, 0, false)
    })
  ],
  [EffectEnum.LARGO]: [() => new SoundCryEffect(EffectEnum.LARGO)],
  [EffectEnum.ALLEGRO]: [() => new SoundCryEffect(EffectEnum.ALLEGRO)],
  [EffectEnum.PRESTO]: [() => new SoundCryEffect(EffectEnum.PRESTO)],
  [EffectEnum.TILLER]: [
    groundDigEffect,
    () => new GroundHoleEffect(EffectEnum.TILLER)
  ],
  [EffectEnum.DIGGER]: [
    groundDigEffect,
    () => new GroundHoleEffect(EffectEnum.DIGGER)
  ],
  [EffectEnum.DRILLER]: [
    groundDigEffect,
    () => new GroundHoleEffect(EffectEnum.DRILLER)
  ],
  [EffectEnum.DEEP_MINER]: [
    groundDigEffect,
    () => new GroundHoleEffect(EffectEnum.DEEP_MINER)
  ]
}

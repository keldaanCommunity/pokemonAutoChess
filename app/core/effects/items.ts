import { SetSchema } from "@colyseus/schema"
import { ARMOR_FACTOR, RegionDetails } from "../../config"
import { STAGE_ATLAS_UNLOCKED } from "../../config/game/atlas"
import { DishByPkm } from "../../config/game/dishes"
import { StatusConfigs } from "../../config/game/statuses"
import {
  GOURMET_COOK_DEFAULT_DURATION,
  NB_DISHES_PER_GOURMET_SYNERGY
} from "../../config/game/synergies"
import type { TreasureBoxReward } from "../../config/game/town-encounters"
import type Player from "../../models/colyseus-models/player"
import { PlayerChoice } from "../../models/colyseus-models/player-choice"
import {
  type Pokemon,
  PokemonClasses
} from "../../models/colyseus-models/pokemon"
import PokemonFactory from "../../models/pokemon-factory"
import { getPokemonData } from "../../models/precomputed/precomputed-pokemon-data"
import { PVEStages } from "../../models/pve-stages"
import type GameRoom from "../../rooms/game-room"
import {
  FossilStones,
  ItemComponentsNoScarf,
  MemoryDiscsBySynergy,
  SynergyByTeraShards,
  TeraShards,
  Title,
  TMPerAbility,
  Transfer
} from "../../types"
import {
  type EvolutionContext,
  EvolutionType,
  type MegaEvolutionRule
} from "../../types/EvolutionRules"
import { Ability } from "../../types/enum/Ability"
import { DungeonPMDO } from "../../types/enum/Dungeon"
import { EffectEnum } from "../../types/enum/Effect"
import {
  AttackType,
  GamePhaseState,
  Orientation,
  PokemonActionState,
  Team
} from "../../types/enum/Game"
import {
  AbilityPerTM,
  CraftableNoStonesOrScarves,
  type Dish,
  DishesGoingToInventory,
  type FishingRod,
  Flavors,
  HerbaMysticas,
  Item,
  ItemComponents,
  ItemRecipe,
  MemoryDiscs,
  NonSpecialBerries,
  OgerponMasks,
  Scarves,
  Sweets,
  SynergyGivenByItem,
  SynergyStones,
  type TeraShard,
  TMs,
  ZCrystalsBySynergy
} from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { NonPkm, Pkm, PkmFamily } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { WandererBehavior, WandererType } from "../../types/enum/Wanderer"
import { isIn, removeFromArray } from "../../utils/array"
import { getFreeSpaceOnBench, isOnBench } from "../../utils/board"
import { distanceC, distanceM } from "../../utils/distance"
import { clamp, max, min } from "../../utils/number"
import {
  chance,
  pickNRandomIn,
  pickRandomIn,
  randomBetween,
  randomWeighted
} from "../../utils/random"
import { schemaValues } from "../../utils/schemas"
import { AbilityStrategies } from "../abilities/abilities"
import { type Cell, effectInOrientation } from "../board"
import { EvolutionManager } from "../evolution-logic/evolution-manager"
import {
  isMegaPokemon,
  MegaEvolutionHandler
} from "../evolution-logic/mega-evolution"
import { FlowerPotMons } from "../flower-pots"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { getSynergyTier } from "../synergies"
import { getUnitScore } from "../unit-score"
import {
  type Effect,
  OnAbilityCastEffect,
  OnAttackEffect,
  OnAttackReceivedEffect,
  OnBurnEffect,
  OnDamageDealtEffect,
  OnDamageReceivedEffect,
  OnDeathEffect,
  type OnDeathEffectArgs,
  OnHitEffect,
  OnItemDroppedEffect,
  OnItemGainedEffect,
  OnItemLostInCombatEffect,
  OnItemUnequippedEffect,
  OnKillEffect,
  OnMoveEffect,
  OnResurrectingEffect,
  OnShieldDepletedEffect,
  OnShieldGainedEffect,
  OnSimulationStartEffect,
  OnStageStartEffect,
  PeriodicEffect
} from "./effect"

export function equipItem(pokemon: Pokemon, item: Item, player: Player) {
  equipItems(pokemon, [item], player)
}

export function equipItems(pokemon: Pokemon, items: Item[], player: Player) {
  if (pokemon.canHoldItems === false) return
  for (const item of items) {
    pokemon.items.add(item)
  }
  player.updateSynergies()
}

export function unequipItem(pokemon: Pokemon, item: Item, player: Player) {
  unequipItems(pokemon, [item], player)
}

export function unequipItems(pokemon: Pokemon, items: Item[], player: Player) {
  /* onItemUnequipped effects need to be called after removing all items in case they trigger transformations (Pikachu Surfer, etc.)
     in order:
     1) remove items from the pokemon
     2) check if any synergy should be removed
     3) call onItemUnequipped effects for each item removed
    */
  for (const item of items) {
    pokemon.items.delete(item)
  }

  const nativeTypes = new PokemonClasses[pokemon.name](pokemon.name).types
  for (const item of items) {
    const synergyRemoved = SynergyGivenByItem[item]
    const otherSynergyItemsHeld = schemaValues(pokemon.items).filter(
      (i) => SynergyGivenByItem[i] === synergyRemoved
    )

    if (synergyRemoved && otherSynergyItemsHeld.length === 0) {
      if (nativeTypes.has(synergyRemoved) === false) {
        pokemon.types.delete(synergyRemoved)
      }
      if (synergyRemoved === Synergy.STELLAR) {
        pokemon.types.delete(synergyRemoved)
        // give back native types removed by Stellar
        pokemon.types = new SetSchema([
          ...nativeTypes,
          ...schemaValues(pokemon.types)
        ])
      }
      if (pokemon.passive === Passive.RKS_SYSTEM) {
        const memory = MemoryDiscsBySynergy[synergyRemoved]
        if (player.items.includes(memory) === false && memory) {
          player.items.push(memory)
        }
      }
    }
  }

  for (const item of items) {
    const itemEffects =
      ItemEffects[item]?.filter((p) => p instanceof OnItemUnequippedEffect) ??
      []
    itemEffects.forEach((effect) => {
      effect.apply({ pokemon, player, item })
    })
  }
}

export const blueOrbOnAttackEffect = new OnAttackEffect(
  ({ pokemon, target, board }) => {
    pokemon.count.staticHolderCount++
    if (pokemon.count.staticHolderCount >= 3) {
      pokemon.count.staticHolderCount = 0
      const nbBounces = 2
      const closestEnemies = board.getClosestEnemies(
        pokemon.positionX,
        pokemon.positionY,
        pokemon.team === Team.BLUE_TEAM ? Team.RED_TEAM : Team.BLUE_TEAM
      )

      let previousTg: PokemonEntity = pokemon
      let secondaryTargetHit: PokemonEntity | null = target

      for (let i = 0; i < nbBounces; i++) {
        secondaryTargetHit = closestEnemies[i]
        if (secondaryTargetHit) {
          pokemon.broadcastAbility({
            skill: "LINK_CABLE_link",
            positionX: previousTg.positionX,
            positionY: previousTg.positionY,
            targetX: secondaryTargetHit.positionX,
            targetY: secondaryTargetHit.positionY
          })
          secondaryTargetHit.handleSpecialDamage(
            10,
            board,
            AttackType.SPECIAL,
            pokemon,
            false,
            false
          )
          secondaryTargetHit.addPP(-15, pokemon, 0, false)
          secondaryTargetHit.count.manaBurnCount++
          previousTg = secondaryTargetHit
        } else {
          break
        }
      }
    }
  }
)

export const loadedDiceOnAttackEffect = new OnAttackEffect(
  ({
    pokemon,
    target,
    board,
    totalDamage,
    physicalDamage,
    specialDamage,
    trueDamage
  }) => {
    if (totalDamage > 0 && target && chance(0.5, pokemon)) {
      const cells = board.getAdjacentCells(pokemon.targetX, pokemon.targetY)
      const candidateTargets = cells
        .filter(
          (cell) =>
            cell.value &&
            cell.value !== target && // it may have flown to an adjacent cell
            pokemon.team !== cell.value.team
        )
        .map((cell) => cell.value!)
      candidateTargets.sort((a, b) => a.hp - b.hp) // target lowest life first

      const nbBounces = 1
      const secondHitPhysicalDamage = Math.round(physicalDamage * 0.75)
      const secondHitSpecialDamage = Math.round(specialDamage * 0.75)
      const secondHitTrueDamage = Math.round(trueDamage * 0.75)
      for (let i = 0; i < nbBounces; i++) {
        const secondHitTarget = candidateTargets.shift()
        if (!secondHitTarget) break
        let totalTakenDamage = 0
        if (physicalDamage > 0) {
          const { takenDamage } = secondHitTarget.handleDamage({
            damage: secondHitPhysicalDamage,
            board,
            attackType: AttackType.PHYSICAL,
            attacker: pokemon,
            shouldTargetGainMana: true
          })
          totalTakenDamage += takenDamage
        }
        if (secondHitSpecialDamage > 0) {
          const { takenDamage } = secondHitTarget.handleDamage({
            damage: secondHitSpecialDamage,
            board,
            attackType: AttackType.SPECIAL,
            attacker: pokemon,
            shouldTargetGainMana: true
          })
          totalTakenDamage += takenDamage
          if (
            secondHitTarget.items.has(Item.POWER_LENS) &&
            !pokemon.items.has(Item.PROTECTIVE_PADS)
          ) {
            const armorFactor =
              1 - StatusConfigs.ARMOR_BREAK.effectivenessReductionPercent / 100
            const speDef = secondHitTarget.status.armorReduction
              ? Math.round(secondHitTarget.speDef * armorFactor)
              : secondHitTarget.speDef
            const damageAfterReduction =
              secondHitSpecialDamage / (1 + ARMOR_FACTOR * speDef)
            const damageBlocked = min(0)(
              secondHitSpecialDamage - damageAfterReduction
            )
            pokemon.broadcastAbility({ skill: "POWER_LENS" })
            pokemon.handleDamage({
              damage: Math.round(damageBlocked),
              board,
              attackType: AttackType.SPECIAL,
              attacker: secondHitTarget,
              shouldTargetGainMana: true,
              isRetaliation: true
            })
          }
        }
        if (secondHitTrueDamage > 0) {
          const { takenDamage } = secondHitTarget.handleDamage({
            damage: secondHitTrueDamage,
            board,
            attackType: AttackType.TRUE,
            attacker: pokemon,
            shouldTargetGainMana: true
          })
          totalTakenDamage += takenDamage
        }
        pokemon.onHit({
          target: secondHitTarget,
          board,
          totalTakenDamage,
          physicalDamage: secondHitPhysicalDamage,
          specialDamage: secondHitSpecialDamage,
          trueDamage: secondHitTrueDamage
        })
        pokemon.broadcastAbility({
          skill: "LOADED_DICE",
          positionX: pokemon.targetX,
          positionY: pokemon.targetY,
          targetX: secondHitTarget.positionX,
          targetY: secondHitTarget.positionY
        })

        if (pokemon.items.has(Item.RAZOR_FANG)) {
          secondHitTarget.status.triggerArmorReduction(2000, secondHitTarget)
        }
      }
    }
  }
)

export const pokemonomiconOnDamageEffect = new OnDamageDealtEffect(
  ({ attackType, target, pokemon }) => {
    if (attackType === AttackType.SPECIAL) {
      target.status.triggerBurn(3000, target, pokemon)
      target.addSpecialDefense(-1, pokemon, 0, false)
    }
  }
)

const redBuffOnHitEffect = new OnHitEffect(({ target, attacker }) =>
  target.status.triggerBurn(3000, target, attacker)
)

const goldBuffOnKillEffect = new OnKillEffect(({ attacker }) => {
  if (attacker.player) {
    attacker.player.addMoney(1, true, attacker)
    attacker.count.moneyCount += 1
  }
})

const greenBuffHealEffect = new OnDamageDealtEffect(
  ({ pokemon, damage, target }) => {
    if (target.id === pokemon.id) return // prevent healing from self-inflicted damage (e.g. Flame Orb)
    pokemon.handleHeal(Math.ceil(0.3 * damage), pokemon, 0, false)
  }
)

const blueBuffOnAttackEffect = new OnAttackEffect(({ pokemon }) => {
  pokemon.addPP(5, pokemon, 0, false)
})

export class SoulDewEffect extends PeriodicEffect {
  constructor() {
    super(
      ({ pokemon }) => {
        pokemon.addAbilityPower(5, pokemon, 0, false)
        pokemon.addPP(4, pokemon, 0, false)
        pokemon.count.soulDewCount++
      },
      Item.SOUL_DEW,
      1000
    )
  }
}

export class MachRibbonEffect extends PeriodicEffect {
  constructor() {
    super(
      ({ pokemon }) => {
        pokemon.addSpeed(20, pokemon, 0, false)
        pokemon.count.machRibbonCount++
        if (pokemon.count.machRibbonCount >= 10 && pokemon.player) {
          pokemon.player.titles.add(Title.TOP_GUN)
        }
      },
      Item.MACH_RIBBON,
      3000
    )
  }
}

export class GreenOrbEffect extends PeriodicEffect {
  constructor() {
    super(
      ({ pokemon, board }) => {
        const adjacentCells = board.getAdjacentCells(
          pokemon.positionX,
          pokemon.positionY,
          true
        )
        for (const cell of adjacentCells) {
          if (cell.value && cell.value.team === pokemon.team) {
            const { overheal } = cell.value.handleHeal(
              0.05 * cell.value.maxHP,
              pokemon,
              0,
              false
            )
            if (overheal > 0) {
              cell.value.addPP(0.3 * overheal, pokemon, 0, false)
            }
          }
        }
        pokemon.broadcastAbility({ skill: "GREEN_ORB" })
      },
      Item.GREEN_ORB,
      2000
    )
  }
}

export class ProgressDeviceEffect extends PeriodicEffect {
  savedHP: number = 0
  stacks: number = 0
  constructor() {
    super(
      ({ pokemon }) => {
        if (this.savedHP === 0) {
          this.savedHP = pokemon.hp
        } else if (this.stacks < 5) {
          this.stacks++
          const hpDiff = this.savedHP - pokemon.hp
          if (hpDiff > 0) {
            pokemon.broadcastAbility({ skill: "EVOLUTION" })
            pokemon.handleHeal(hpDiff, pokemon, 0, false)
          }
        }
      },
      Item.PROGRESS_DEVICE,
      5000,
      true
    )
  }
}

export class RunningShoesOnMoveEffect extends OnMoveEffect {
  stacks = 0

  constructor() {
    super(({ pokemon }) => {
      pokemon.addSpeed(5, pokemon, 0, false)
      this.stacks += 1
    })
  }
}

const smokeBallEffect = ({ pokemon, board }) => {
  const cells = board.getAdjacentCells(pokemon.positionX, pokemon.positionY)
  cells.forEach((cell) => {
    if (cell.value && cell.value.team !== pokemon.team) {
      cell.value.status.triggerParalysis(4000, cell.value, pokemon)
      cell.value.status.triggerBlinded(4000, cell.value, pokemon)
    }
  })
  pokemon.broadcastAbility({ skill: "SMOKE_BALL" })
  pokemon.removeItem(Item.SMOKE_BALL)
  if (pokemon.hp > 0) {
    pokemon.addShield(70, pokemon, 0, false)
    pokemon.flyAway(board, false, false)
  }
}

const ejectButtonEffect = new OnDamageReceivedEffect(({ pokemon, board }) => {
  if (pokemon.hp > 0 && pokemon.hp < 0.3 * pokemon.maxHP) {
    const destination = board.getFarthestTargetCoordinateAvailablePlace(pokemon)
    if (destination) {
      pokemon.broadcastAbility({
        skill: Ability.ULTRA_THRUSTERS,
        orientation: Orientation.UP
      })
      pokemon.removeItem(Item.EJECT_BUTTON)
      pokemon.status.triggerProtect(2000)
      pokemon.broadcastAbility({
        skill: "FLYING_TAKEOFF",
        targetX: destination.target.positionX,
        targetY: destination.target.positionY
      })
      pokemon.skydiveTo(destination.x, destination.y, board)
      pokemon.commands.push(
        new DelayedCommand(() => {
          pokemon.broadcastAbility({
            skill: "FLYING_SKYDIVE",
            positionX: destination.x,
            positionY: destination.y,
            targetX: destination.target.positionX,
            targetY: destination.target.positionY
          })
        }, 500)
      )

      pokemon.commands.push(
        new DelayedCommand(() => {
          if (destination.target && destination.target.hp > 0) {
            destination.target.handleSpecialDamage(
              100,
              board,
              AttackType.SPECIAL,
              pokemon,
              false
            )
          }
        }, 1000)
      )
    }
  }
})

const ogerponMaskEffect = new OnItemDroppedEffect(
  ({ pokemon, player, item }) => {
    if (
      pokemon.passive === Passive.OGERPON_TEAL ||
      pokemon.passive === Passive.OGERPON_WELLSPRING ||
      pokemon.passive === Passive.OGERPON_HEARTHFLAME ||
      pokemon.passive === Passive.OGERPON_CORNERSTONE
    ) {
      const currentMask = schemaValues(pokemon.items).find((i) =>
        OgerponMasks.includes(i)
      )
      if (currentMask) {
        pokemon.items.delete(currentMask)
      } else if (pokemon.items.size >= 3) {
        // full, can't hold mask
        return false
      }

      if (item === Item.TEAL_MASK) {
        equipItem(pokemon, Item.TEAL_MASK, player)
        player.transformPokemon(pokemon, Pkm.OGERPON_TEAL_MASK)
      } else if (item === Item.WELLSPRING_MASK) {
        equipItem(pokemon, Item.WELLSPRING_MASK, player)
        player.transformPokemon(pokemon, Pkm.OGERPON_WELLSPRING_MASK)
      } else if (item === Item.HEARTHFLAME_MASK) {
        equipItem(pokemon, Item.HEARTHFLAME_MASK, player)
        player.transformPokemon(pokemon, Pkm.OGERPON_HEARTHFLAME_MASK)
      } else if (item === Item.CORNERSTONE_MASK) {
        equipItem(pokemon, Item.CORNERSTONE_MASK, player)
        player.transformPokemon(pokemon, Pkm.OGERPON_CORNERSTONE_MASK)
      }
      return true
    }

    return false // prevent item from being equipped
  }
)

export class DojoTicketOnItemDroppedEffect extends OnItemDroppedEffect {
  constructor(ticketLevel: number) {
    super(({ pokemon, player, room, item }) => {
      if (NonPkm.includes(pokemon.name)) return false
      const substitute = PokemonFactory.createPokemonFromName(
        Pkm.SUBSTITUTE,
        player
      )
      const items = schemaValues(pokemon.items)
      equipItems(substitute, items, player)
      unequipItems(pokemon, items, player)
      const pokemonLeaving =
        player.getPokemonAt(pokemon.positionX, pokemon.positionY) || pokemon // re-fetch pokemon in case it has been transformed
      substitute.id = pokemonLeaving.id
      substitute.evolution = pokemonLeaving.name
      substitute.evolutionRule = {
        type: EvolutionType.STATE,
        condition: () => false
      } // used only to store the original pokemon
      substitute.positionX = pokemonLeaving.positionX
      substitute.positionY = pokemonLeaving.positionY
      player.board.delete(pokemonLeaving.id)
      player.board.set(substitute.id, substitute)
      const trainingDuration = player.atlasManager.unlockedNodes.has("makuhita")
        ? 2
        : 3
      player.pokemonsTrainingInDojo.push({
        pokemon: pokemonLeaving,
        ticketLevel,
        returnStage: room.state.stageLevel + trainingDuration
      })
      removeFromArray(player.items, item)
      player.updateSynergies()
      return false // prevent item from being equipped
    })
  }
}

const cookDish = ({
  pokemon,
  player,
  room,
  cookDuration
}: {
  pokemon: Pokemon
  player: Player
  room: GameRoom
  cookDuration: number
}) => {
  const chef = pokemon

  let dish = DishByPkm[chef.name]
  if (chef.items.has(Item.COOKING_POT)) {
    dish = Item.HEARTY_STEW
  } else if (chef.types.has(Synergy.STELLAR)) {
    dish = Item.RAINBOW_BEAN
  } else if (
    chef.name.startsWith("ARCEUS") ||
    chef.name === Pkm.KECLEON ||
    chef.items.has(Item.GOURMET_MEMORY)
  ) {
    dish = Item.SANDWICH
  }

  if (chef.passive === Passive.GLUTTON) {
    chef.addMaxHP(30)
    if (chef.maxHP > 750) {
      player.titles.add(Title.GLUTTON)
    }
  }

  if (dish) {
    let t = 0
    const cookInterval = room.clock.setInterval(() => {
      chef.action = PokemonActionState.COOK
      t += 500
      if (t >= cookDuration) {
        cookInterval.clear()
        chef.pp = chef.maxPP

        // check again the gourmet tier in case it changed during cooking
        const gourmetTier = getSynergyTier(player.synergies, Synergy.GOURMET)
        const nbDishes = NB_DISHES_PER_GOURMET_SYNERGY[gourmetTier] ?? 2
        let dishes: Item[] = Array.from({ length: nbDishes }, () => dish!)
        if (dish === Item.BERRIES) {
          dishes = pickNRandomIn(
            NonSpecialBerries.filter((i) => pokemon.items.has(i) === false),
            nbDishes
          )
        }
        if (dish === Item.MUSHROOMS) {
          dishes = Array.from(
            { length: nbDishes },
            () =>
              randomWeighted({
                [Item.TINY_MUSHROOM]: 77,
                [Item.BIG_MUSHROOM]: 20,
                [Item.BALM_MUSHROOM]: 3
              }) ?? Item.TINY_MUSHROOM
          )
        }
        if (dish === Item.SWEETS) {
          dishes = pickNRandomIn(Sweets, nbDishes)
        }

        room.broadcast(Transfer.COOK, {
          pokemonId: chef.id,
          dishes,
          cookDuration
        })

        dishes.forEach((dish, i) => {
          if (pokemon.name === Pkm.SKWOVET || pokemon.name === Pkm.GREEDENT) {
            if (pokemon.items.size < 3) {
              equipItem(pokemon, dish, player)
            } else {
              player.items.push(dish)
            }
          } else if (isIn(DishesGoingToInventory, dish)) {
            player.items.push(dish)
            chef.cook!.dishesMade.push(dish)
          } else {
            let candidates = schemaValues(player.board).filter(
              (p) =>
                p.canEat &&
                !p.dishes.has(dish) &&
                isOnBench(chef) === isOnBench(p) &&
                distanceC(
                  chef.positionX,
                  chef.positionY,
                  p.positionX,
                  p.positionY
                ) === 1
            )
            if (dish === Item.HERBA_MYSTICA) {
              candidates = candidates.filter((p) =>
                HerbaMysticas.every((herba) => p.dishes.has(herba) === false)
              )
            }
            candidates.sort((a, b) => getUnitScore(b) - getUnitScore(a))
            const pokemon = candidates[0] ?? chef // idx 0 equals the strongest unit
            if (!pokemon.canEat) return
            if (dish === Item.HERBA_MYSTICA) {
              const flavors: Dish[] = []
              if (pokemon.hasSynergy(Synergy.FAIRY))
                flavors.push(Item.HERBA_MYSTICA_SWEET)
              if (pokemon.hasSynergy(Synergy.PSYCHIC))
                flavors.push(Item.HERBA_MYSTICA_SPICY)
              if (pokemon.hasSynergy(Synergy.ELECTRIC))
                flavors.push(Item.HERBA_MYSTICA_SOUR)
              if (pokemon.hasSynergy(Synergy.GRASS))
                flavors.push(Item.HERBA_MYSTICA_BITTER)
              if (flavors.length === 0) flavors.push(Item.HERBA_MYSTICA_SALTY)
              dish = pickRandomIn(flavors)
            }
            pokemon.dishes.add(dish)
            pokemon.action = PokemonActionState.EAT
            if (chef.cook) {
              chef.cook.fedPokemonsId.push(pokemon.id)
              chef.cook.dishesMade.push(dish)
            } else {
              console.warn(
                `chef.cook is undefined for ${chef.name} (${chef.id})`
              )
            }
          }
        })
        room.clock.setTimeout(() => {
          chef.action =
            chef.dishes.size > 0
              ? PokemonActionState.EAT
              : PokemonActionState.IDLE
        }, 2000)
      } else {
        chef.pp = Math.round((t / cookDuration) * chef.maxPP)
      }
    }, 500)

    chef.cook = {
      dishesMade: [],
      fedPokemonsId: [],
      nbDishesRecycled: 0,
      cookingProcess: cookInterval
    }
  }
}

const cookWhenStageStartsEffect = new OnStageStartEffect(
  ({ pokemon, player, room }) => {
    if (!pokemon) return
    room.clock.setTimeout(() => {
      if (pokemon.items.has(Item.CHEF_HAT)) {
        cookDish({
          pokemon,
          player,
          room,
          cookDuration: GOURMET_COOK_DEFAULT_DURATION
        })
      }
    }, 2000)
  }
)

const cookWhenGivenHatEffect = new OnItemDroppedEffect(
  ({ pokemon, player, room }) => {
    const canEquip =
      pokemon.canHoldItems &&
      pokemon.hasSynergy(Synergy.GOURMET) &&
      !pokemon.items.has(Item.CHEF_HAT) &&
      pokemon.items.size < 3
    if (!canEquip) return false // prevent item effect if not equipped
    const { cook } = pokemon
    if (cook && cook.dishesMade.length + cook.nbDishesRecycled > 0) {
      const nbDishes =
        NB_DISHES_PER_GOURMET_SYNERGY[
          getSynergyTier(player.synergies, Synergy.GOURMET)
        ] ?? 0
      cook.dishesMade.forEach((dishToAddBack, i) => {
        // gourmet tier decreased, don't give more dishes than allowed
        if (i + cook.nbDishesRecycled >= nbDishes) return
        if (isIn(DishesGoingToInventory, dishToAddBack)) {
          player.items.push(dishToAddBack)
        } else if (cook.fedPokemonsId[i]) {
          let pokemonEating = player.board.get(cook.fedPokemonsId[i])
          if (!pokemonEating || !pokemonEating.canEat) {
            // find another pokemon to give the dish to
            const candidates = schemaValues(player.board).filter(
              (p) => p.canEat && !p.dishes.has(dishToAddBack)
            )
            candidates.sort((a, b) => getUnitScore(b) - getUnitScore(a))
            pokemonEating = candidates[0]
          }
          if (pokemonEating && pokemonEating.canEat) {
            pokemonEating?.dishes.add(dishToAddBack)
            pokemonEating.action = PokemonActionState.EAT
          }
        }
      })
    } else {
      const cookDuration = clamp(
        room.state.roundTime * 1000 - 2000,
        0,
        GOURMET_COOK_DEFAULT_DURATION
      )
      cookDish({ pokemon, player, room, cookDuration })
    }
    return canEquip
  }
)

const cancelCookWhenHatUnequippedEffect = new OnItemUnequippedEffect(
  ({ pokemon, player }) => {
    const { cook } = pokemon
    if (cook) {
      cook.cookingProcess?.clear()
      if (pokemon.action === PokemonActionState.COOK) {
        pokemon.action =
          pokemon.dishes.size > 0
            ? PokemonActionState.EAT
            : PokemonActionState.IDLE
      }
      cook.dishesMade.forEach((dish, i) => {
        if (isIn(DishesGoingToInventory, dish) && player.items.includes(dish)) {
          removeFromArray(player.items, dish)
          return
        }
        const has = (p: Pokemon) => p.dishes.has(dish) || p.items.has(dish)
        // the unit this chef fed, not another chef's: if it left the board (an
        // evolution gives its dishes to a new unit), the first one with the dish
        const fedId = cook.fedPokemonsId[i]
        const pkm =
          (fedId ? player.board.get(fedId) : undefined) ??
          schemaValues(player.board).find(has)
        if (pkm && has(pkm)) {
          pkm.dishes.delete(dish)
          pkm.items.delete(dish)
          pkm.action =
            pkm.dishes.size > 0
              ? PokemonActionState.EAT
              : PokemonActionState.IDLE
        }
      })
    }
    pokemon.action = PokemonActionState.IDLE
  }
)

export class FishingRodEffect extends OnStageStartEffect {
  constructor(rod: FishingRod) {
    super(({ player, room }) => {
      const isAfterPVE = room.state.stageLevel - 1 in PVEStages
      if (
        rod &&
        getFreeSpaceOnBench(player.board) > 0 &&
        !isAfterPVE &&
        room.state.stageLevel > 3 &&
        !player.isBot
      ) {
        const fish = room.state.shop.pickFish(player, rod, room.state)
        room.spawnOnBench(player, fish, "fishing")
      }
    })
  }
}

function dropComfey({ pokemon, board }: OnDeathEffectArgs) {
  const nearestAvailableCoordinate =
    pokemon.state.getNearestAvailablePlaceCoordinates(pokemon, board, 2)
  if (nearestAvailableCoordinate) {
    pokemon.removeItem(Item.COMFEY)
    pokemon.simulation.addPokemon(
      PokemonFactory.createPokemonFromName(Pkm.COMFEY, pokemon.player),
      nearestAvailableCoordinate.x,
      nearestAvailableCoordinate.y,
      pokemon.team,
      false
    )
  }
}

export const ItemEffects: {
  [i in Item]?: (Effect<any> | (() => Effect<any>))[]
} = {
  ...Object.fromEntries(
    SynergyStones.map((stone) => [
      stone,
      [
        // prevent adding a synergy stone on a pokemon that already has this synergy
        new OnItemDroppedEffect(
          ({ pokemon, item }) => !pokemon.hasSynergy(SynergyGivenByItem[item])
        )
      ]
    ])
  ),

  ...Object.fromEntries(
    TMs.map((tm) => [
      tm,
      [
        new OnItemDroppedEffect(({ pokemon, player, item }) => {
          const ability = AbilityPerTM[item]
          if (!ability || pokemon.hasSynergy(Synergy.HUMAN) === false)
            return false // prevent equipping TMs on non-human pokemon
          if (pokemon.items.has(Item.Z_RING)) return false // prevent equipping TMs on pokemon with a Z-Move
          if (pokemon.tm !== Ability.DEFAULT && TMPerAbility.has(pokemon.tm)) {
            // give back the previous TM
            player.items.push(TMPerAbility.get(pokemon.tm)!)
          }
          pokemon.tm = ability
          pokemon.skill = ability
          pokemon.maxPP = 100
          removeFromArray(player.items, item)
          return false
        })
      ]
    ])
  ),

  ...Object.fromEntries(
    TeraShards.map((shard: TeraShard) => [
      shard,
      [
        new OnItemDroppedEffect(({ pokemon, player, item }) => {
          const shardType = SynergyByTeraShards.get(shard)
          if (!shardType) return false
          if (pokemon.types.has(shardType)) {
            return false // prevent consumming Tera Shards on pokemon that already have this type
          }
          pokemon.types.add(shardType)
          removeFromArray(player.items, item)
          player.updateSynergies()
          return false
        })
      ]
    ])
  ),

  [Item.RUSTED_SWORD]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.addAttack(pokemon.baseAtk * 0.5, pokemon, 0, false)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.addAttack(-pokemon.baseAtk * 0.5, pokemon, 0, false)
    }),
    new OnDeathEffect(({ pokemon, board }) => {
      pokemon.items.delete(Item.RUSTED_SWORD)
      const alliesSortByLowestAtk = (
        board.cells.filter(
          (p) =>
            p &&
            p.team === pokemon.team &&
            p.id !== pokemon.id &&
            p.items.size < 3
        ) as PokemonEntity[]
      ).sort((a, b) => a.atk - b.atk)

      const swordReceiver = alliesSortByLowestAtk[0]
      if (swordReceiver) {
        swordReceiver.addItem(Item.RUSTED_SWORD)
      }
    })
  ],

  [Item.SOUL_DEW]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effectsSet.add(new SoulDewEffect())
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      for (const effect of pokemon.effectsSet) {
        if (effect instanceof SoulDewEffect) {
          pokemon.addAbilityPower(-5 * effect.count, pokemon, 0, false)
          pokemon.effectsSet.delete(effect)
          pokemon.count.soulDewCount = 0
          break
        }
      }
    })
  ],

  [Item.SHELL_BELL]: [
    new OnDamageDealtEffect(({ pokemon, damage, target }) => {
      if (target.id === pokemon.id) return // prevent healing from self-inflicted damage (e.g. Flame Orb)
      pokemon.handleHeal(Math.ceil(0.33 * damage), pokemon, 0, false)
    })
  ],

  [Item.BLACK_BELT]: [
    new OnAttackEffect(({ pokemon, totalTakenDamage, crit }) => {
      if (crit) {
        pokemon.addShield(Math.ceil(0.33 * totalTakenDamage), pokemon, 0, false)
      }
    })
  ],

  [Item.MAX_REVIVE]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.status.addResurrection(pokemon)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.status.resurrection = false
    })
  ],

  [Item.AIR_BALLOON]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.addDodgeChance(0.1, pokemon, 0, false)
      pokemon.effects.add(EffectEnum.IMMUNITY_BOARD_EFFECTS)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.addDodgeChance(-0.1, pokemon, 0, false)
      if (!pokemon.items.has(Item.HEAVY_DUTY_BOOTS)) {
        pokemon.effects.delete(EffectEnum.IMMUNITY_BOARD_EFFECTS)
      }
    })
  ],

  [Item.FLAME_ORB]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effects.add(EffectEnum.IMMUNITY_FREEZE)
      pokemon.addAttack(pokemon.baseAtk, pokemon, 0, false)
      pokemon.status.triggerBurn(
        300000,
        pokemon as PokemonEntity,
        pokemon as PokemonEntity
      )
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.effects.delete(EffectEnum.IMMUNITY_FREEZE)
      pokemon.addAttack(-pokemon.baseAtk, pokemon, 0, false)
      pokemon.status.burnCooldown = 0
    })
  ],

  [Item.HEAVY_DUTY_BOOTS]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effects.add(EffectEnum.IMMUNITY_LOCKED)
      pokemon.effects.add(EffectEnum.IMMUNITY_BOARD_EFFECTS)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.effects.delete(EffectEnum.IMMUNITY_LOCKED)
      if (!pokemon.items.has(Item.AIR_BALLOON)) {
        pokemon.effects.delete(EffectEnum.IMMUNITY_BOARD_EFFECTS)
      }
    })
  ],

  [Item.XRAY_VISION]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effects.add(EffectEnum.IMMUNITY_SLEEP)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.effects.delete(EffectEnum.IMMUNITY_SLEEP)
    })
  ],

  [Item.POKERUS_VIAL]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.status.triggerPokerus(pokemon)
    })
    // intentionally no item removal effect
  ],

  [Item.SAFETY_GOGGLES]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effects.add(EffectEnum.IMMUNITY_WEATHER)
      pokemon.status.triggerSafeguard(60000, pokemon, pokemon)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.effects.delete(EffectEnum.IMMUNITY_WEATHER)
      pokemon.status.safeguardCooldown = 0
    })
  ],

  [Item.KINGS_ROCK]: [
    new OnSimulationStartEffect(({ entity }) => {
      entity.addShield(0.2 * entity.maxHP, entity, 0, false)
    })
  ],

  [Item.DYNAMAX_BAND]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.addMaxHP(2 * pokemon.baseHP, pokemon, 0, false)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.addMaxHP(-2 * pokemon.baseHP, pokemon, 0, false)
    })
  ],

  [Item.UPGRADE]: [
    new OnAttackEffect(({ pokemon }) => {
      pokemon.addSpeed(5, pokemon, 0, false)
      pokemon.count.upgradeCount++
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.addSpeed(-5 * pokemon.count.upgradeCount, pokemon, 0, false)
      pokemon.count.upgradeCount = 0
    })
  ],

  [Item.DUBIOUS_DISC]: [
    new OnAttackEffect(({ pokemon }) => {
      switch (randomBetween(1, 4)) {
        case 1:
          pokemon.addAttack(3, pokemon, 0, false)
          break
        case 2:
          pokemon.addSpeed(5, pokemon, 0, false)
          break
        case 3:
          pokemon.addCritChance(5, pokemon, 0, false)
          break
        case 4:
          pokemon.addCritPower(10, pokemon, 0, false)
          break
      }
    })
  ],

  [Item.DIRE_HIT]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.status.triggerPoison(
        300000,
        pokemon as PokemonEntity,
        pokemon as PokemonEntity
      )
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.status.poisonCooldown = 0
    })
  ],

  [Item.MUSCLE_BAND]: [
    new OnDamageReceivedEffect(({ pokemon, damage }) => {
      if (pokemon.count.muscleBandCount < 20 && damage > 0) {
        pokemon.count.muscleBandCount++
        if (pokemon.count.muscleBandCount % 2 === 0) {
          pokemon.addAttack(1, pokemon, 0, false)
          pokemon.addDefense(2, pokemon, 0, false)
          pokemon.addSpeed(5, pokemon, 0, false)
        }
      }
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      const stacks = Math.floor(pokemon.count.muscleBandCount / 2)
      pokemon.addAttack(-stacks, pokemon, 0, false)
      pokemon.addDefense(-2 * stacks, pokemon, 0, false)
      pokemon.addSpeed(-5 * stacks, pokemon, 0, false)
      pokemon.count.muscleBandCount = 0
    })
  ],

  [Item.MACH_RIBBON]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effectsSet.add(new MachRibbonEffect())
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      for (const effect of pokemon.effectsSet) {
        if (effect instanceof MachRibbonEffect) {
          pokemon.addSpeed(-20 * effect.count, pokemon, 0, false)
          pokemon.effectsSet.delete(effect)
          pokemon.count.machRibbonCount = 0
          break
        }
      }
    })
  ],

  [Item.GREEN_ORB]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effectsSet.add(new GreenOrbEffect())
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      for (const effect of pokemon.effectsSet) {
        if (effect instanceof GreenOrbEffect) {
          pokemon.effectsSet.delete(effect)
          break
        }
      }
    })
  ],

  [Item.DEEP_SEA_TOOTH]: [
    new OnAttackEffect(({ pokemon, hasAttackKilled }) => {
      pokemon.addPP(5, pokemon, 0, false)

      if (hasAttackKilled) {
        pokemon.addPP(15, pokemon, 0, false)
      }
    })
  ],

  [Item.AMULET_COIN]: [
    new OnKillEffect(({ attacker }) => {
      if (attacker.player) {
        attacker.player.addMoney(1, true, attacker)
        attacker.count.moneyCount += 1
        attacker.count.amuletCoinCount += 1
        if (attacker.count.amuletCoinCount >= 5) {
          attacker.player.titles.add(Title.LUCKY)
        }
      }
    })
  ],

  [Item.SMOKE_BALL]: [
    new OnDamageReceivedEffect(({ pokemon, board }) => {
      if (pokemon.hp > 0 && pokemon.hp < 0.4 * pokemon.maxHP) {
        smokeBallEffect({ pokemon, board })
      }
    }),
    new OnDeathEffect(({ pokemon, board }) => {
      if (pokemon.items.has(Item.SMOKE_BALL)) {
        smokeBallEffect({ pokemon, board })
      }
    })
  ],

  [Item.EJECT_BUTTON]: [ejectButtonEffect],

  [Item.COMFEY]: [
    new OnItemGainedEffect(({ pokemon }) => {
      const comfey = PokemonFactory.createPokemonFromName(Pkm.COMFEY)
      pokemon.addMaxHP(comfey.maxHP, pokemon, 0, false)
      pokemon.addAttack(comfey.atk, pokemon, 0, false)
      pokemon.addDefense(comfey.def, pokemon, 0, false)
      pokemon.addSpecialDefense(comfey.speDef, pokemon, 0, false)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      const comfey = PokemonFactory.createPokemonFromName(Pkm.COMFEY)
      pokemon.addMaxHP(-comfey.maxHP, pokemon, 0, false)
      pokemon.addAttack(-comfey.atk, pokemon, 0, false)
      pokemon.addDefense(-comfey.def, pokemon, 0, false)
      pokemon.addSpecialDefense(-comfey.speDef, pokemon, 0, false)
    }),
    new OnAbilityCastEffect(({ pokemon, board, target, crit }) => {
      if (pokemon.items.has(Item.COMFEY) === false) return
      AbilityStrategies[Ability.FLORAL_HEALING].process(
        pokemon,
        board,
        target,
        crit,
        true
      )
    }, Item.COMFEY),
    new OnResurrectingEffect(dropComfey, Item.COMFEY),
    new OnDeathEffect(dropComfey, Item.COMFEY)
  ],

  [Item.ELECTIRIZER]: [
    new OnAttackEffect(({ pokemon, target, isAttackSuccessful }) => {
      if (target && isAttackSuccessful && pokemon.count.attackCount % 3 === 0) {
        target.status.triggerParalysis(2000, target, pokemon)
      }
    })
  ],

  [Item.TERRAIN_EXTENDER]: [
    new OnSimulationStartEffect(({ entity }) => {
      const terrainTypes = [
        Synergy.ELECTRIC,
        Synergy.GRASS,
        Synergy.PSYCHIC,
        Synergy.FAIRY
      ]
      const fieldEffect = schemaValues(entity.types).find((type) =>
        terrainTypes.includes(type)
      )
      switch (fieldEffect) {
        case Synergy.ELECTRIC:
          entity.status.addElectricField(entity)
          break
        case Synergy.GRASS:
          entity.status.addGrassField(entity)
          break
        case Synergy.PSYCHIC:
          entity.status.addPsychicField(entity)
          break
        case Synergy.FAIRY:
          entity.status.addFairyField(entity)
          break
      }
    }),
    new OnAbilityCastEffect(({ pokemon, board }) => {
      board.cells.forEach((ally) => {
        if (ally && ally.team === pokemon.team && ally.id !== pokemon.id) {
          if (
            pokemon.status.electricField &&
            !ally.status.electricField &&
            ally.hasSynergy(Synergy.ELECTRIC)
          ) {
            ally.status.addElectricField(ally)
          }
          if (
            pokemon.status.grassField &&
            !ally.status.grassField &&
            ally.hasSynergy(Synergy.GRASS)
          ) {
            ally.status.addGrassField(ally)
          }
          if (
            pokemon.status.psychicField &&
            !ally.status.psychicField &&
            ally.hasSynergy(Synergy.PSYCHIC)
          ) {
            ally.status.addPsychicField(ally)
          }
          if (
            pokemon.status.fairyField &&
            !ally.status.fairyField &&
            ally.hasSynergy(Synergy.FAIRY)
          ) {
            ally.status.addFairyField(ally)
          }
        }
      })
    })
  ],

  [Item.RUNNING_SHOES]: [
    () => new RunningShoesOnMoveEffect(), // needs new instance of effect for each pokemon due to internal stack counter
    new OnItemLostInCombatEffect(({ pokemon }) => {
      const stacks =
        Object.values(pokemon.effectsSet).find(
          (effect) => effect instanceof RunningShoesOnMoveEffect
        )?.stacks ?? 0
      pokemon.addSpeed(-5 * stacks, pokemon, 0, false)
    })
  ],

  [Item.REAPER_CLOTH]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effects.add(EffectEnum.ABILITY_CRIT)
      if (AbilityStrategies[pokemon.skill].canCritByDefault) {
        pokemon.addCritPower(50, pokemon, 0, false)
      }
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.effects.delete(EffectEnum.ABILITY_CRIT)
      if (AbilityStrategies[pokemon.skill].canCritByDefault) {
        pokemon.addCritPower(-50, pokemon, 0, false)
      }
    })
  ],

  [Item.BLUE_ORB]: [blueOrbOnAttackEffect],

  [Item.POKEMONOMICON]: [pokemonomiconOnDamageEffect],

  [Item.LOADED_DICE]: [loadedDiceOnAttackEffect],

  [Item.STICKY_BARB]: [
    new OnAttackReceivedEffect(({ pokemon, attacker }) => {
      if (
        attacker &&
        attacker.items.has(Item.PROTECTIVE_PADS) === false &&
        distanceC(
          pokemon.positionX,
          pokemon.positionY,
          attacker.positionX,
          attacker.positionY
        ) === 1
      ) {
        const damage = Math.round(3 + 0.15 * pokemon.def)
        attacker.handleDamage({
          damage,
          board: pokemon.simulation.board,
          attackType: AttackType.TRUE,
          attacker: pokemon,
          shouldTargetGainMana: true
        })
        attacker.status.triggerWound(3000, attacker, pokemon)
      }
    })
  ],

  [Item.AQUA_EGG]: [
    new OnAbilityCastEffect(({ pokemon }) => {
      const ppRegained = max(pokemon.maxPP - 10)(
        Math.round(0.2 * pokemon.maxPP + 2 * pokemon.count.ult)
      )
      pokemon.addPP(ppRegained, pokemon, 0, false)
    })
  ],

  [Item.SCOPE_LENS]: [
    new OnAttackEffect(({ pokemon, target, crit, isAttackSuccessful }) => {
      if (crit && target && isAttackSuccessful) {
        const ppStolen = max(target.pp)(10)
        pokemon.addPP(ppStolen, pokemon, 0, false)
        target.addPP(-ppStolen, pokemon, 0, false)
        target.count.manaBurnCount++
      }
    })
  ],

  [Item.STAR_DUST]: [
    new OnAbilityCastEffect(({ pokemon }) => {
      pokemon.addShield(Math.round(0.5 * pokemon.maxPP), pokemon, 0, false)
      pokemon.count.starDustCount++
    })
  ],

  [Item.LEPPA_BERRY]: [
    new OnAbilityCastEffect(({ pokemon }) => {
      pokemon.eatBerry(Item.LEPPA_BERRY)
    })
  ],

  [Item.BABIRI_BERRY]: [
    new OnAttackReceivedEffect(({ pokemon, crit }) => {
      if (crit) {
        pokemon.eatBerry(Item.BABIRI_BERRY)
      }
    })
  ],

  [Item.MAX_ELIXIR]: [
    new OnAbilityCastEffect(({ pokemon }) => {
      if (pokemon.count.ult === 1) {
        pokemon.commands.push(
          new DelayedCommand(() => {
            pokemon.addPP(pokemon.maxPP, pokemon, 0, false)
            pokemon.removeItem(Item.MAX_ELIXIR, false)
          }, 1000)
        )
      }
    })
  ],

  [Item.METEORITE]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (player.choices.some((choice) => choice.type === "form_change"))
        return false
      const DeoxysForms = [
        Pkm.DEOXYS,
        Pkm.DEOXYS_ATTACK,
        Pkm.DEOXYS_DEFENSE,
        Pkm.DEOXYS_SPEED
      ] satisfies Pkm[]
      if (pokemon?.passive === Passive.ALIEN_DNA) {
        player.choices.push(
          new PlayerChoice({
            type: "form_change",
            pokemons: DeoxysForms,
            onChoice: (choiceIndex) => {
              if (player.board.has(pokemon.id)) {
                player.transformPokemon(pokemon, DeoxysForms[choiceIndex])
              }
            }
          })
        )
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.ROTOM_CATALOG]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (player.choices.some((choice) => choice.type === "form_change"))
        return false
      const RotomForms = [
        Pkm.ROTOM,
        Pkm.ROTOM_HEAT,
        Pkm.ROTOM_WASH,
        Pkm.ROTOM_FROST,
        Pkm.ROTOM_FAN,
        Pkm.ROTOM_MOW,
        Pkm.ROTOM_DRONE
      ] satisfies Pkm[]
      if (pokemon?.passive === Passive.ROTOM) {
        player.choices.push(
          new PlayerChoice({
            type: "form_change",
            pokemons: RotomForms,
            onChoice: (choiceIndex) => {
              if (player.board.has(pokemon.id)) {
                player.transformPokemon(pokemon, RotomForms[choiceIndex])
              }
            }
          })
        )
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.ZYGARDE_CUBE]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (pokemon?.passive === Passive.ZYGARDE) {
        if (pokemon.name === Pkm.ZYGARDE_10) {
          player.transformPokemon(pokemon, Pkm.ZYGARDE_50)
        } else if (pokemon.name === Pkm.ZYGARDE_50) {
          player.transformPokemon(pokemon, Pkm.ZYGARDE_10)
        }
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.PINK_NECTAR]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (
        pokemon?.passive === Passive.NECTAR &&
        pokemon.name !== Pkm.ORICORIO_PA_U
      ) {
        player.transformPokemon(pokemon, Pkm.ORICORIO_PA_U)
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.YELLOW_NECTAR]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (
        pokemon?.passive === Passive.NECTAR &&
        pokemon.name !== Pkm.ORICORIO_POMPOM
      ) {
        player.transformPokemon(pokemon, Pkm.ORICORIO_POMPOM)
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.RED_NECTAR]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (
        pokemon?.passive === Passive.NECTAR &&
        pokemon.name !== Pkm.ORICORIO_BAILE
      ) {
        player.transformPokemon(pokemon, Pkm.ORICORIO_BAILE)
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.PURPLE_NECTAR]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (
        pokemon?.passive === Passive.NECTAR &&
        pokemon.name !== Pkm.ORICORIO_SENSU
      ) {
        player.transformPokemon(pokemon, Pkm.ORICORIO_SENSU)
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.TEAL_MASK]: [ogerponMaskEffect],
  [Item.WELLSPRING_MASK]: [ogerponMaskEffect],
  [Item.CORNERSTONE_MASK]: [ogerponMaskEffect],
  [Item.HEARTHFLAME_MASK]: [ogerponMaskEffect],

  [Item.CELL_BATTERY]: [
    new OnItemDroppedEffect(({ pokemon, player, item }) => {
      if (pokemon.hasSynergy(Synergy.ELECTRIC) && !pokemon.supercharged) {
        pokemon.supercharged = true
        removeFromArray(player.items, item)
      }

      return false // prevent item from being equipped
    })
  ],

  [Item.RECYCLE_TICKET]: [
    new OnItemDroppedEffect(({ pokemon, player, item }) => {
      let consummed = false
      pokemon.items.forEach((heldItem) => {
        const recipe = ItemRecipe[heldItem]?.map((component) => {
          if (component === Item.FOSSIL_STONE) return Item.HELIX_FOSSIL // generic fossil stone can't be used for crafting
          return component
        })
        if (recipe) {
          player.items.push(...recipe)
          unequipItem(pokemon, heldItem, player)
          consummed = true
        } else if (isIn(ItemComponents, heldItem)) {
          player.items.push(heldItem)
          unequipItem(pokemon, heldItem, player)
        }
        if (Scarves.includes(heldItem)) {
          removeFromArray(player.scarvesItems, heldItem)
        }
      })

      if (consummed) {
        removeFromArray(player.items, item)
      }

      return false // prevent item from being equipped
    })
  ],

  [Item.EXCHANGE_TICKET]: [
    new OnItemDroppedEffect(({ pokemon, player, item, room }) => {
      return false // prevent item from being equipped
    })
  ],

  [Item.SOOTHE_BELL]: [
    new OnItemDroppedEffect(({ player, pokemon, room, item }) => {
      room.state.shop.assignSootheBellShop(
        player,
        room.state,
        schemaValues(pokemon.types)
      )
      removeFromArray(player.items, item)
      return false // prevent item from being equipped
    })
  ],

  [Item.CHEF_HAT]: [
    cookWhenStageStartsEffect,
    cookWhenGivenHatEffect,
    cancelCookWhenHatUnequippedEffect
  ],

  [Item.PICNIC_SET]: [
    new OnItemDroppedEffect(({ pokemon, player, item }) => {
      if (pokemon.canEat) {
        let nbSandwiches = 0
        schemaValues(player.board).forEach((pkm) => {
          if (
            pkm.canEat &&
            pokemon &&
            distanceC(
              pkm.positionX,
              pkm.positionY,
              pokemon.positionX,
              pokemon.positionY
            ) <= 1
          ) {
            pkm.dishes.add(Item.SANDWICH)
            pkm.action = PokemonActionState.EAT
            nbSandwiches++
          }
        })
        removeFromArray(player.items, item)
        if (nbSandwiches >= 9) {
          player.titles.add(Title.PICNICKER)
        }
      }

      return false // prevent item from being equipped
    })
  ],

  [Item.LAPRAS_PASSPORT]: [
    new OnItemDroppedEffect(({ pokemon, player, item, room }) => {
      const previousMap = player.map
      const chosenSynergies = schemaValues(pokemon.types)
      const maps = Object.values(DungeonPMDO).filter(
        (map) => map !== previousMap
      )
      let nbMaxInCommon = 0,
        candidateMaps: DungeonPMDO[] = []
      maps.forEach((map) => {
        const synergies = RegionDetails[map].synergies
        const inCommon = synergies.filter((s) => chosenSynergies.includes(s))

        if (inCommon.length > nbMaxInCommon) {
          nbMaxInCommon = inCommon.length
          candidateMaps = [map]
        } else if (inCommon.length === nbMaxInCommon) {
          candidateMaps.push(map)
        }
      })

      const newMap = pickRandomIn(candidateMaps)
      room.broadcast(Transfer.PRELOAD_MAPS, [newMap])

      player.spawnWanderingPokemon({
        pkm: Pkm.LAPRAS,
        type: WandererType.DIALOG,
        behavior: WandererBehavior.SPECTATE,
        data: newMap
      })

      if (room.state.stageLevel >= STAGE_ATLAS_UNLOCKED) {
        player.atlasManager.resetLegendaries()
      }

      room.clock.setTimeout(() => {
        player.map = newMap
        player.regions.push(newMap)
        player.updateRegionalPool(room.state, true, previousMap)
        if (room.state.stageLevel >= STAGE_ATLAS_UNLOCKED) {
          player.atlasManager.assignLegendaries(player, chosenSynergies)
        }
      }, 10000)

      removeFromArray(player.items, item)
      return false // prevent item from being equipped
    })
  ],

  ...Object.fromEntries(
    Flavors.map((flavor) => [
      flavor,
      [
        new OnItemDroppedEffect(
          ({ pokemon }) => pokemon.skill === Ability.DECORATE
        ) // is then consummed by ItemEvolutionRule
      ]
    ])
  ),

  [Item.ENERGY_ROOT]: [
    new OnItemGainedEffect(({ pokemon }) => {
      // convert pre-existing shield
      const amountConverted = Math.round(pokemon.shield / 2)
      pokemon.shield = min(0)(pokemon.shield - amountConverted)
      pokemon.addMaxHP(amountConverted, pokemon, 0, false)
    }),
    new OnShieldGainedEffect(({ pokemon, shieldAmountGained }) => {
      const amountConverted = Math.round(shieldAmountGained / 2)
      pokemon.shield = min(0)(pokemon.shield - amountConverted)
      pokemon.addMaxHP(amountConverted, pokemon, 0, false)
    })
  ],

  [Item.SURFBOARD]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (pokemon.name === Pkm.PIKACHU && pokemon.items.size < 3) {
        const transform = player.transformPokemon(pokemon, Pkm.PIKACHU_SURFER)
        transform.items.add(Item.SURFBOARD)
      }
      return true
    }),
    new OnItemUnequippedEffect(({ pokemon, player }) => {
      if (pokemon.name === Pkm.PIKACHU_SURFER) {
        player.transformPokemon(pokemon, Pkm.PIKACHU)
      }
    })
  ],

  [Item.MALICIOUS_ARMOR]: [
    new OnItemDroppedEffect(({ pokemon, player, room, item }) => {
      return pokemon.passive === Passive.CHARCADET // is then consummed by ItemEvolutionRule
    })
  ],

  [Item.AUSPICIOUS_ARMOR]: [
    new OnItemDroppedEffect(({ pokemon, player, room, item }) => {
      return pokemon.passive === Passive.CHARCADET // is then consummed by ItemEvolutionRule
    })
  ],

  [Item.SCROLL_OF_DARKNESS]: [
    new OnItemDroppedEffect(({ pokemon, player, room, item }) => {
      return pokemon.passive === Passive.KUBFU // is then consummed by ItemEvolutionRule
    })
  ],

  [Item.SCROLL_OF_WATERS]: [
    new OnItemDroppedEffect(({ pokemon, player, room, item }) => {
      return pokemon.passive === Passive.KUBFU // is then consummed by ItemEvolutionRule
    })
  ],

  [Item.RARE_CANDY]: [
    new OnItemDroppedEffect(({ pokemon, player, room, item }) => {
      const evolutionContext: EvolutionContext = {
        type: EvolutionType.ONE_TIME_EFFECT
      }
      const evolution = EvolutionManager.getEvolution(
        pokemon,
        player,
        evolutionContext
      )
      if (
        !evolution ||
        evolution === Pkm.DEFAULT ||
        isMegaPokemon(evolution) ||
        pokemon.items.size >= 3
      ) {
        return false // prevent item from being equipped
      }
      pokemon.items.add(item)
      removeFromArray(player.items, item)
      const pokemonEvolved = EvolutionManager.evolve(
        pokemon,
        player,
        evolutionContext
      )
      if (pokemonEvolved.items.has(Item.SHINY_CHARM)) {
        pokemonEvolved.shiny = true
      }

      return false // prevent default logic after item equipped due to pokemon having evolved
    })
  ],

  [Item.STAR_PIECE]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.stars = max(5)(pokemon.stars + 1)
      if (pokemon.stars === 5 && pokemon.player) {
        pokemon.player.titles.add(Title.FIVE_STARS)
      }
      // the pink Mission Order counts the Star Piece when it is equipped (Player.updateSynergies)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.stars = min(1)(pokemon.stars - 1)
    })
  ],

  [Item.OLD_ROD]: [new FishingRodEffect(Item.OLD_ROD)],
  [Item.GOOD_ROD]: [new FishingRodEffect(Item.GOOD_ROD)],
  [Item.SUPER_ROD]: [new FishingRodEffect(Item.SUPER_ROD)],

  [Item.RICH_MULCH]: [
    new OnItemDroppedEffect(() => {
      return false // prevent item from being equipped
    })
  ],
  [Item.AMAZE_MULCH]: [
    new OnItemDroppedEffect(({ pokemon, player, item }) => {
      if (FlowerPotMons.includes(pokemon.name)) {
        pokemon.addMaxHP(50)
        pokemon.ap += 30
        removeFromArray(player.items, item)
      }
      return false // prevent item from being equipped
    })
  ],

  [Item.BRONZE_DOJO_TICKET]: [new DojoTicketOnItemDroppedEffect(1)],
  [Item.SILVER_DOJO_TICKET]: [new DojoTicketOnItemDroppedEffect(2)],
  [Item.GOLD_DOJO_TICKET]: [new DojoTicketOnItemDroppedEffect(3)],

  ...Object.fromEntries(
    MemoryDiscs.map((memory) => [
      memory,
      [
        new OnItemDroppedEffect(
          ({ pokemon }) => PkmFamily[pokemon.name] === Pkm.TYPE_NULL
        )
      ]
    ])
  ),
  [Item.SPELL_TAG]: [
    new OnDeathEffect(({ attacker }) => {
      attacker?.status.triggerCurse(10000, attacker)
    })
  ],

  [Item.EXPLOSIVE_BAND]: [
    new OnShieldDepletedEffect(({ pokemon, board }) => {
      if (!pokemon.items.has(Item.EXPLOSIVE_BAND)) {
        return // failsafe
      }
      // The first time user shield is depleted, this item explodes,
      // dealing 50% of all shield gained so far as special damage to adjacent enemies.
      const adjacentCells = board.getAdjacentCells(
        pokemon.positionX,
        pokemon.positionY
      )
      const dps =
        pokemon.team === Team.BLUE_TEAM
          ? pokemon.simulation.blueDpsMeter
          : pokemon.simulation.redDpsMeter
      const shieldGained = dps.get(pokemon.id)?.shield ?? 0
      const explosionDamage = Math.round(0.5 * shieldGained)

      pokemon.broadcastAbility({ skill: "EXPLOSION" })
      pokemon.removeItem(Item.EXPLOSIVE_BAND)

      adjacentCells.forEach((cell) => {
        if (cell.value && cell.value.team !== pokemon.team) {
          cell.value.handleSpecialDamage(
            explosionDamage,
            board,
            AttackType.SPECIAL,
            pokemon,
            false,
            false
          )
        }
      })
    })
  ],

  [Item.EFFICIENT_BANDANNA]: [
    new OnSimulationStartEffect(({ entity, simulation }) => {
      ;[-1, 0, 1].forEach((offset) => {
        const ally = simulation.board.getEntityOnCell(
          entity.positionX + offset,
          entity.positionY
        )
        if (ally) {
          ally.maxPP = Math.round(0.85 * ally.maxPP)
        }
      })
    }, Item.EFFICIENT_BANDANNA)
  ],

  [Item.LUCKY_RIBBON]: [
    new OnSimulationStartEffect(({ entity }) => {
      entity.addDodgeChance(0.15, entity, 0, false)
    })
  ],

  [Item.BALL]: [
    new OnAbilityCastEffect(({ pokemon, board }) => {
      // When casting ability, throws the ball to the furthest FIELD ally to grant them the BALL and 50 SHIELD.

      const fieldAllies = board.cells.filter<PokemonEntity>(
        (p): p is PokemonEntity =>
          p != null &&
          p.id !== pokemon.id &&
          p.team === pokemon.team &&
          p.items.size < 3 &&
          p.items.has(Item.BALL) === false &&
          p.hasSynergy(Synergy.FIELD)
      )

      let furthestFieldAlly: PokemonEntity | null = null
      let maxDistance = 0
      for (const ally of fieldAllies) {
        const distance = distanceM(
          ally.positionX,
          ally.positionY,
          pokemon.positionX,
          pokemon.positionY
        )
        if (distance > maxDistance) {
          furthestFieldAlly = ally
          maxDistance = distance
        }
      }

      if (furthestFieldAlly) {
        const travelTime = Math.round(
          (maxDistance * 1000) / (4 * (1 + pokemon.speed / 100))
        )
        pokemon.broadcastAbility({
          skill: "BALL",
          positionX: pokemon.positionX,
          positionY: pokemon.positionY,
          targetX: furthestFieldAlly.positionX,
          targetY: furthestFieldAlly.positionY,
          delay: travelTime
        })
        furthestFieldAlly.commands.push(
          new DelayedCommand(() => {
            furthestFieldAlly.addItem(Item.BALL)
            furthestFieldAlly.addShield(50, pokemon, 0, false)
          }, 500)
        )
        pokemon.removeItem(Item.BALL)
      } else {
        // If no FIELD ally with a free item slot at sight, throws the ball to the furthest enemy instead,
        // dealing [30,SP]% of user's SPEED as PHYSICAL

        const enemies = board.cells.filter<PokemonEntity>(
          (p): p is PokemonEntity => p != null && p.team !== pokemon.team
        )
        let furthestEnemy: PokemonEntity | null = null
        let maxDistance = 0
        for (const enemy of enemies) {
          const distance = distanceM(
            enemy.positionX,
            enemy.positionY,
            pokemon.positionX,
            pokemon.positionY
          )
          if (distance > maxDistance) {
            furthestEnemy = enemy
            maxDistance = distance
          }
        }

        if (furthestEnemy) {
          const damage = Math.round(
            0.3 * pokemon.speed * (1 + pokemon.ap / 100)
          )
          const travelTime = Math.round(
            (maxDistance * 1000) / (4 * (1 + pokemon.speed / 100))
          )
          pokemon.broadcastAbility({
            skill: "BALL",
            positionX: pokemon.positionX,
            positionY: pokemon.positionY,
            targetX: furthestEnemy.positionX,
            targetY: furthestEnemy.positionY,
            delay: travelTime
          })
          furthestEnemy.commands.push(
            new DelayedCommand(() => {
              furthestEnemy.handleDamage({
                damage,
                attackType: AttackType.PHYSICAL,
                attacker: pokemon,
                board,
                shouldTargetGainMana: true
              })
            }, travelTime)
          )
          pokemon.removeItem(Item.BALL)
        }
      }
    })
  ],

  [Item.Z_RING]: [
    new OnItemDroppedEffect(({ pokemon, player }) => {
      if (pokemon.canHoldItems && pokemon.items.size < 3) {
        player.choices.push(
          new PlayerChoice({
            type: "zmoves",
            items: schemaValues(pokemon.types).map(
              (type) => ZCrystalsBySynergy[type]
            )
          })
        )
      }
      return true
    }),
    new OnItemUnequippedEffect(({ pokemon }) => {
      const baseData = getPokemonData(pokemon.name)
      pokemon.skill = baseData.skill
      pokemon.maxPP = baseData.pp
    })
  ],

  [Item.GRIP_CLAW]: [
    new OnAttackEffect(({ pokemon, target }) => {
      // ON_ATTACK at close range, holder has [30,LK]% chance to inflict LOCKED for 5 seconds to both the attacker and the target.
      if (
        target &&
        chance(0.3, pokemon) &&
        distanceC(
          pokemon.positionX,
          pokemon.positionY,
          target.positionX,
          target.positionY
        ) <= 1
      ) {
        target.status.triggerLocked(5000, target)
        pokemon.status.triggerLocked(5000, pokemon)
      }
    })
  ],

  [Item.LUCKY_PUNCH]: [
    // ON_ATTACK, holder has [5,LK]% chance to trigger a super attack that can kick the target out of the board.
    new OnAttackEffect(({ pokemon, target, board }) => {
      if (!target || !chance(0.05, pokemon)) return
      let farthestEmptyCell: Cell | null = null
      let blocked = false
      effectInOrientation(board, pokemon, target, (cell) => {
        if (cell.value && cell.value.id !== target.id) {
          blocked = true
        } else {
          farthestEmptyCell = cell
        }
      })
      pokemon.broadcastAbility({ skill: "FOCUS_PUNCH" })

      const canBeMoved = farthestEmptyCell != null && target.canBeMoved
      const willEject =
        canBeMoved &&
        !blocked &&
        !target.status.resurrection &&
        !target.status.magicBounce &&
        !target.status.protect

      if (willEject) {
        // eject from the board
        pokemon.broadcastAbility({ skill: "BOARD_EJECT_ORIENTED" })
        target.cooldown = 9999
        const { death } = target.handleSpecialDamage(
          9999,
          board,
          AttackType.TRUE,
          pokemon,
          false
        )
        if (!death) {
          // force death even with shiny charm
          pokemon.state.triggerDeath(target, pokemon, board, AttackType.TRUE)
        }
      } else {
        // push as far as possible
        if (canBeMoved && farthestEmptyCell) {
          const { x, y } = farthestEmptyCell as Cell
          const initialTargetX = target.positionX
          const initialTargetY = target.positionY
          target.moveTo(x, y, board, true)
          pokemon.moveTo(initialTargetX, initialTargetY, board, true)
        }
      }
    })
  ],

  [Item.PROGRESS_DEVICE]: [
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effectsSet.add(new ProgressDeviceEffect())
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      for (const effect of pokemon.effectsSet) {
        if (effect instanceof ProgressDeviceEffect) {
          pokemon.effectsSet.delete(effect)
          break
        }
      }
    })
  ],

  [Item.UTILITY_UMBRELLA]: [
    // Holder is immune to all negative status effects and sandstorm damage. When receiving a hit, the attacker has [5,LK]% chance of being struck by lightning, receiving [100,SP] SPECIAL.
    new OnItemGainedEffect(({ pokemon }) => {
      pokemon.effects.add(EffectEnum.IMMUNITY_WEATHER)
      pokemon.status.triggerSafeguard(60000, pokemon, pokemon)
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      pokemon.effects.delete(EffectEnum.IMMUNITY_WEATHER)
      pokemon.status.safeguardCooldown = 0
    }),
    new OnDamageReceivedEffect(({ pokemon, attacker, board }) => {
      if (attacker && chance(0.05, pokemon)) {
        pokemon.broadcastAbility({
          skill: Ability.THUNDER_SHOCK,
          targetX: attacker.positionX,
          targetY: attacker.positionY
        })
        attacker.handleSpecialDamage(
          100,
          board,
          AttackType.SPECIAL,
          pokemon,
          false
        )
      }
    })
  ],

  [Item.MEGA_STONE]: [
    new OnItemDroppedEffect(({ pokemon, player, room, item }) => {
      let evolutionRule = pokemon.evolutionRule
      if (
        evolutionRule.type === EvolutionType.ITEM &&
        evolutionRule.itemsTriggeringEvolution.includes(item)
      ) {
        // Rayquaza can evolve both with Green Orb and with Mega Stone
        evolutionRule = {
          type: EvolutionType.MEGA
        } satisfies MegaEvolutionRule
      }
      const evolutionContext: EvolutionContext = {
        type: EvolutionType.MEGA,
        megaStoneUsed: true
      }
      // Glalie is an exception because it has a divergent evo rule that is both a MegaEvolutionRule and a CountBasedEvolutionRule
      if (pokemon.name === Pkm.GLALIE) {
        evolutionRule = {
          ...evolutionRule,
          type: EvolutionType.MEGA
        } as MegaEvolutionRule
      } else if (evolutionRule.type !== EvolutionType.MEGA) {
        return false
      }
      const megaEvoHandler = new MegaEvolutionHandler(evolutionRule)
      if (
        room.state.phase === GamePhaseState.PICK &&
        megaEvoHandler.canEvolve(pokemon, player, evolutionContext)
      ) {
        removeFromArray(player.items, item)
        megaEvoHandler.evolve(pokemon, player, evolutionContext)
      }
      return false
    })
  ],

  [Item.LOOPLET]: [
    new OnItemGainedEffect(({ pokemon }) => {
      if (pokemon.player) {
        const pinkBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_pink_buff")
        const redBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_red_buff")
        const goldBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_gold_buff")
        const greenBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_green_buff")
        const blueBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_blue_buff")

        if (pinkBuff) {
          pokemon.addLuck(30, pokemon, 0, false)
          pokemon.effects.add(EffectEnum.IMMUNITY_CRIT_ATTACKS)
        }
        if (redBuff) {
          pokemon.addAttack(
            Math.round(pokemon.baseAtk * 0.3),
            pokemon,
            0,
            false
          )
          pokemon.effectsSet.add(redBuffOnHitEffect)
        }
        if (goldBuff) {
          pokemon.addSpeed(30, pokemon, 0, false)
          pokemon.effectsSet.add(goldBuffOnKillEffect)
        }
        if (greenBuff) {
          pokemon.addMaxHP(Math.round(0.3 * pokemon.baseHP), pokemon, 0, false)
          pokemon.effectsSet.add(greenBuffHealEffect)
        }
        if (blueBuff) {
          pokemon.addPP(30, pokemon, 0, false)
          pokemon.effectsSet.add(blueBuffOnAttackEffect)
        }
        if (pinkBuff && redBuff && goldBuff && greenBuff && blueBuff) {
          pokemon.status.triggerSafeguard(5000, pokemon, pokemon)
        }
      }
    }),
    new OnItemLostInCombatEffect(({ pokemon }) => {
      if (pokemon.player) {
        const pinkBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_pink_buff")
        const redBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_red_buff")
        const goldBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_gold_buff")
        const greenBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_green_buff")
        const blueBuff =
          pokemon.player.atlasManager.unlockedNodes.has("looplet_blue_buff")

        if (pinkBuff) {
          pokemon.addLuck(-20, pokemon, 0, false)
          pokemon.effects.delete(EffectEnum.IMMUNITY_CRIT_ATTACKS)
        }
        if (redBuff) {
          pokemon.addAttack(
            -Math.round(pokemon.baseAtk * 0.2),
            pokemon,
            0,
            false
          )
          pokemon.effectsSet.delete(redBuffOnHitEffect)
        }
        if (goldBuff) {
          pokemon.addSpeed(-20, pokemon, 0, false)
          pokemon.effectsSet.delete(goldBuffOnKillEffect)
        }
        if (greenBuff) {
          pokemon.addMaxHP(Math.round(-0.2 * pokemon.baseHP), pokemon, 0, false)
          pokemon.effectsSet.delete(greenBuffHealEffect)
        }
        if (blueBuff) {
          pokemon.addPP(-20, pokemon, 0, false)
          pokemon.effectsSet.delete(blueBuffOnAttackEffect)
        }
      }
    })
  ],

  [Item.MAGMARIZER]: [
    new OnBurnEffect(({ pokemon }) => {
      pokemon.addSpeed(30, pokemon, 0, false)
    })
  ],

  [Item.RAWST_BERRY]: [
    new OnBurnEffect(({ pokemon }) => {
      pokemon.eatBerry(Item.RAWST_BERRY)
    })
  ]
}

export function openTreasureChest(
  player: Player,
  room: GameRoom,
  reward: TreasureBoxReward
) {
  let rewards: Item[] = []
  let rewardsIcons: Item[] | undefined
  switch (reward) {
    case "sweets":
      rewardsIcons = [Item.SWEETS]
      rewards = pickNRandomIn(Sweets, 5)
      break
    case "itemComponents":
      rewards = pickNRandomIn(ItemComponents, 4)
      break
    case "componentsAndTickets":
      rewards = [
        ...pickNRandomIn(ItemComponentsNoScarf, 2).map((item) =>
          item === Item.FOSSIL_STONE ? pickRandomIn(FossilStones) : item
        ),
        Item.RECYCLE_TICKET,
        Item.EXCHANGE_TICKET
      ]
      break
    case "craftableItems":
      rewards = pickNRandomIn(CraftableNoStonesOrScarves, 2)
      break
    case "mushrooms":
      rewardsIcons = [Item.MUSHROOMS]
      rewards = [Item.TINY_MUSHROOM, Item.BIG_MUSHROOM, Item.BALM_MUSHROOM]
      break
    case "goldBow":
      rewards = [Item.GOLD_BOW]
      break
    case "gold":
    default:
      rewards = [Item.BIG_NUGGET]
      break
  }

  player.spawnWanderingPokemon({
    pkm: Pkm.XATU,
    shiny: false,
    type: WandererType.DIALOG,
    behavior: WandererBehavior.SPECTATE,
    data: (rewardsIcons ?? rewards).join(";"),
    delay: 3000
  })

  setTimeout(() => {
    if (rewards[0] === Item.BIG_NUGGET) {
      const moneyGained = 10
      player.addMoney(moneyGained, true, null)
      const client = room.clients.find((cli) => cli.auth.uid === player.id)
      client?.send(Transfer.PLAYER_INCOME, moneyGained)
    } else {
      player.items.push(...rewards)
    }
  }, 10000)
}

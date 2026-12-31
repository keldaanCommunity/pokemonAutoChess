import {
  FIGHTING_PHASE_DURATION,
  GOURMET_COOK_DEFAULT_DURATION,
  getBaseAltForm,
  NB_DISHES_PER_GOURMET_SYNERGY
} from "../../config"
import { DishByPkm } from "../../config/game/dishes"
import type Player from "../../models/colyseus-models/player"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import type GameRoom from "../../rooms/game-room"
import {
  type Dish,
  DishesGoingToInventory,
  HerbaMysticas,
  NonSpecialBerries,
  Sweets,
  Title,
  Transfer
} from "../../types"
import { EffectEnum } from "../../types/enum/Effect"
import { PokemonActionState } from "../../types/enum/Game"
import { Berries, type Dishes, Item } from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { isIn, removeFromArray } from "../../utils/array"
import { isOnBench } from "../../utils/board"
import { distanceC } from "../../utils/distance"
import { clamp } from "../../utils/number"
import {
  chance,
  pickNRandomIn,
  pickRandomIn,
  randomWeighted
} from "../../utils/random"
import { schemaValues } from "../../utils/schemas"
import { AbilityStrategies } from "./../abilities/abilities"
import {
  type Effect,
  OnAbilityCastEffect,
  OnDishConsumedEffect,
  OnHitEffect,
  OnItemDroppedEffect,
  OnItemUnequippedEffect,
  OnSpawnEffect,
  OnStageStartEffect,
  PeriodicEffect
} from "./../effects/effect"
import { getSynergyTier } from "../synergies"
import { getUnitScore } from "../unit-score"
import { equipItem } from "./items"
import { FlyingProtectionEffect } from "./synergies"

export const DishEffects: Record<(typeof Dishes)[number], Effect<any>[]> = {
  [Item.BERRY_JUICE]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addShield(100, entity, 0, false)
      entity.effects.add(EffectEnum.BERRY_JUICE)
    })
  ],
  [Item.BIG_MUSHROOM]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addMaxHP(0.3 * entity.baseHP, entity, 0, false)
    })
  ],
  [Item.BALM_MUSHROOM]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.triggerSafeguard(60000, entity, entity)
      entity.addSpeed(30, entity, 0, false)
      entity.effects.add(EffectEnum.BALM_MUSHROOM)
      entity.effectsSet.add(
        new PeriodicEffect(
          ({ pokemon }) => {
            pokemon.handleHeal(0.1 * pokemon.maxHP, pokemon, 0, false)
          },
          Item.BALM_MUSHROOM,
          1000
        )
      )
    })
  ],
  [Item.BERRIES]: [],
  [Item.BINDING_MOCHI]: [
    new OnSpawnEffect(({ entity }) => {
      entity.effects.add(EffectEnum.BINDING_MOCHI)
    }),
    new OnHitEffect(({ attacker, target }) => {
      if (attacker.effects.has(EffectEnum.BINDING_MOCHI)) {
        target.status.triggerPossessed(5000, target, attacker)
        attacker.effects.delete(EffectEnum.BINDING_MOCHI)
      }
    })
  ],
  [Item.BLACK_SLUDGE]: [
    new OnSpawnEffect(({ entity }) => {
      entity.effects.add(EffectEnum.BLACK_SLUDGE)
      if (entity.hasSynergy(Synergy.POISON)) {
        entity.effectsSet.add(
          new PeriodicEffect(
            ({ pokemon }) => {
              pokemon.handleHeal(0.05 * pokemon.maxHP, pokemon, 0, false)
            },
            Item.BLACK_SLUDGE,
            2000
          )
        )
      } else {
        entity.status.triggerPoison(30000, entity, entity)
      }
    }),
    new OnHitEffect(({ attacker, target }) => {
      if (
        attacker.effects.has(EffectEnum.BLACK_SLUDGE) ||
        chance(0.3, attacker)
      ) {
        target.status.triggerPoison(5000, target, attacker)
        attacker.effects.delete(EffectEnum.BLACK_SLUDGE)
      }
    })
  ],
  [Item.CASTELIACONE]: [
    new OnSpawnEffect(({ entity }) => {
      entity.effects.add(EffectEnum.CASTELIACONE)
    }),
    new OnHitEffect(({ attacker, target }) => {
      if (
        attacker.effects.has(EffectEnum.CASTELIACONE) ||
        chance(0.3, attacker)
      ) {
        target.status.triggerFreeze(2000, target, attacker)
        attacker.effects.delete(EffectEnum.CASTELIACONE)
      }
    })
  ],
  [Item.CURRY]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.triggerRage(3000, entity)
    })
  ],
  [Item.FRUIT_JUICE]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addSpeed(50, entity, 0, false)
    })
  ],
  [Item.LUCKY_EGG]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addLuck(30, entity, 0, false)
      entity.addAbilityPower(30, entity, 0, false)
    })
  ],
  [Item.HEARTY_STEW]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addMaxHP(0.3 * entity.baseHP, entity, 0, false)
      if (entity.items.has(Item.COOKING_POT)) {
        entity.status.triggerBurn(5000, entity, entity)
      }
    })
  ],
  [Item.HERBA_MYSTICA]: [],
  [Item.HERBA_MYSTICA_SWEET]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.addFairyField(entity)
    })
  ],
  [Item.HERBA_MYSTICA_SPICY]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.addPsychicField(entity)
    })
  ],
  [Item.HERBA_MYSTICA_SOUR]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.addElectricField(entity)
    })
  ],
  [Item.HERBA_MYSTICA_BITTER]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.addGrassField(entity)
    })
  ],
  [Item.HERBA_MYSTICA_SALTY]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.triggerSafeguard(FIGHTING_PHASE_DURATION, entity, entity)
    })
  ],
  [Item.HONEY]: [],
  [Item.LARGE_LEEK]: [
    new OnSpawnEffect(({ entity }) => {
      entity.effects.add(EffectEnum.ABILITY_CRIT)
      entity.addCritPower(100, entity, 0, false)
      if (AbilityStrategies[entity.skill].canCritByDefault) {
        entity.addCritPower(50, entity, 0, false)
      }
    })
  ],
  [Item.LEEK]: [
    new OnSpawnEffect(({ entity }) => {
      entity.effects.add(EffectEnum.ABILITY_CRIT)
      entity.addCritChance(50, entity, 0, false)
      if (AbilityStrategies[entity.skill].canCritByDefault) {
        entity.addCritPower(50, entity, 0, false)
      }
    })
  ],
  [Item.LEFTOVERS]: [],
  [Item.MOOMOO_MILK]: [
    new OnDishConsumedEffect(({ entity }) => {
      entity?.addMaxHP(15, entity, 0, false, true)
    })
  ],
  [Item.MUSHROOMS]: [],
  [Item.NUTRITIOUS_EGG]: [
    new OnSpawnEffect(({ entity }) => {
      // Start the next fight with +50% base ATK, DEF, SPE_DEF and AP
      entity.addAttack(0.5 * entity.baseAtk, entity, 0, false)
      entity.addDefense(0.5 * entity.baseDef, entity, 0, false)
      entity.addSpecialDefense(0.5 * entity.baseSpeDef, entity, 0, false)
    })
  ],
  [Item.OLIVE_OIL]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addDodgeChance(0.2, entity, 0, false)
    })
  ],
  [Item.POFFIN]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addShield(100, entity, 0, false)

      if (
        !entity.isGhostOpponent &&
        entity.player &&
        entity.items.has(Item.GOLDEN_NANAB_BERRY) &&
        entity.items.has(Item.GOLDEN_PINAP_BERRY) &&
        entity.items.has(Item.GOLDEN_RAZZ_BERRY)
      ) {
        entity.player.titles.add(Title.POFFIN_MASTER)
      }

      schemaValues(entity.items)
        .filter((item) => Berries.includes(item))
        .forEach((item) => {
          entity.eatBerry(item, undefined, true, 0, false)
        })
    })
  ],
  [Item.RAGE_CANDY_BAR]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addAttack(10, entity, 0, false)
    })
  ],
  [Item.ROCK_SALT]: [
    new OnSpawnEffect(({ entity }) => {
      entity.status.triggerSafeguard(10000, entity, entity)
      entity.addShield(0.2 * entity.maxHP, entity, 0, false)
    })
  ],
  [Item.SANDWICH]: [
    new OnSpawnEffect(({ entity }) => {
      entity.types.forEach((type) => {
        switch (type) {
          case Synergy.GRASS:
          case Synergy.MONSTER:
          case Synergy.GOURMET:
          case Synergy.BUG:
          case Synergy.AMORPHOUS:
            entity.addMaxHP(20, entity, 0, false)
            break
          case Synergy.NORMAL:
          case Synergy.ARTIFICIAL:
          case Synergy.DRAGON:
          case Synergy.BABY:
            entity.addShield(30, entity, 0, false)
            break
          case Synergy.FIRE:
          case Synergy.STEEL:
          case Synergy.FOSSIL:
            entity.addAttack(5, entity, 0, false)
            break
          case Synergy.FLYING:
          case Synergy.GHOST:
            entity.addDodgeChance(0.05, entity, 0, false)
            break
          case Synergy.ELECTRIC:
          case Synergy.FIELD:
          case Synergy.WILD:
            entity.addSpeed(10, entity, 0, false)
            break
          case Synergy.ICE:
          case Synergy.AQUATIC:
          case Synergy.FLORA:
            entity.addSpecialDefense(5, entity, 0, false)
            break
          case Synergy.GROUND:
          case Synergy.FIGHTING:
          case Synergy.ROCK:
            entity.addDefense(5, entity, 0, false)
            break
          case Synergy.PSYCHIC:
          case Synergy.HUMAN:
          case Synergy.LIGHT:
            entity.addAbilityPower(20, entity, 0, false)
            break
          case Synergy.FAIRY:
          case Synergy.DARK:
            entity.addCritChance(5, entity, 0, false)
            entity.addCritPower(10, entity, 0, false)
            break
          case Synergy.WATER:
          case Synergy.SOUND:
            entity.addPP(20, entity, 0, false)
            break
          case Synergy.POISON:
          case Synergy.STELLAR:
            entity.addLuck(20, entity, 0, false)
            break
        }
      })
    })
  ],
  [Item.SMOKED_FILET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      if (entity) {
        entity.addMaxHP(-5, entity, 0, false, true)
        entity.addAttack(3, entity, 0, false, true)
        entity.addAbilityPower(10, entity, 0, false, true)
      }
    })
  ],
  [Item.SPINDA_COCKTAIL]: [
    new OnSpawnEffect(({ entity }) => {
      if (chance(0.8, entity)) {
        entity.addAttack(10, entity, 0, false)
      }
      if (chance(0.8, entity)) {
        entity.addSpeed(50, entity, 0, false)
      }
      if (chance(0.8, entity)) {
        entity.addAbilityPower(50, entity, 0, false)
      }
      if (chance(0.8, entity)) {
        entity.addShield(100, entity, 0, false)
      }

      if (!chance(0.8, entity)) {
        entity.status.triggerConfusion(5000, entity, entity)
      } else if (!chance(0.8, entity)) {
        entity.status.triggerBlinded(5000, entity, entity)
      } else if (!chance(0.8, entity)) {
        entity.status.triggerSleep(5000, entity)
      }
    })
  ],
  [Item.SIRUPY_APPLE]: [
    new OnHitEffect(({ attacker, target }) => {
      if (chance(0.3, attacker)) {
        target.status.triggerParalysis(3000, target, attacker)
      }
    })
  ],
  [Item.SWEET_APPLE]: [
    new OnHitEffect(({ attacker, target }) => {
      target.addSpecialDefense(-2, attacker, 0, false)
    })
  ],
  [Item.TART_APPLE]: [
    new OnHitEffect(({ attacker, target }) => {
      target.addDefense(-2, attacker, 0, false)
    })
  ],
  [Item.TEA]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addPP(60, entity, 0, false)
    })
  ],
  [Item.TINY_MUSHROOM]: [
    new OnSpawnEffect(({ entity }) => {
      entity.addMaxHP(-0.3 * entity.baseHP, entity, 0, false)
      entity.addSpeed(30, entity, 0, false)
    })
  ],
  [Item.WHIPPED_DREAM]: [
    new OnSpawnEffect(({ entity }) => {
      entity.effects.add(EffectEnum.WHIPPED_DREAM)
    }),
    new OnHitEffect(({ attacker, target }) => {
      if (
        attacker.effects.has(EffectEnum.WHIPPED_DREAM) ||
        chance(0.3, attacker)
      ) {
        target.status.triggerCharm(2000, target, attacker)
        attacker.effects.delete(EffectEnum.WHIPPED_DREAM)
      }
    })
  ],
  [Item.SWEETS]: [],
  [Item.STRAWBERRY_SWEET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addAttack(3, entity, 0, false, true)
    })
  ],
  [Item.LOVE_SWEET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addDefense(3, entity, 0, false, true)
    })
  ],
  [Item.BERRY_SWEET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addMaxHP(15, entity, 0, false, true)
    })
  ],
  [Item.CLOVER_SWEET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addLuck(10, entity, 0, false, true)
    })
  ],
  [Item.FLOWER_SWEET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addSpeed(10, entity, 0, false, true)
    })
  ],
  [Item.STAR_SWEET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addAbilityPower(10, entity, 0, false, true)
    })
  ],
  [Item.RIBBON_SWEET]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addSpecialDefense(3, entity, 0, false, true)
    })
  ],
  [Item.RICE]: [
    new OnDishConsumedEffect(({ pokemon, entity, player }) => {
      entity?.addMaxHP(50, entity, 0, false)
      entity?.effects.add(EffectEnum.RICE)
      if (!player) return
      const tatsugiriOnBoard = schemaValues(player.board).find(
        (e) => e && getBaseAltForm(e.name) === Pkm.TATSUGIRI_CURLY
      )
      if (tatsugiriOnBoard?.name === Pkm.TATSUGIRI_CURLY) {
        entity?.addAttack(8, entity, 0, false)
      } else if (tatsugiriOnBoard?.name === Pkm.TATSUGIRI_DROOPY) {
        entity?.addDefense(8, entity, 0, false)
      } else if (tatsugiriOnBoard?.name === Pkm.TATSUGIRI_STRETCHY) {
        entity?.addSpeed(25, entity, 0, false)
      }
    })
  ],
  [Item.RAINBOW_BEAN]: [
    new OnSpawnEffect(({ entity, player }) => {
      const rewardPlayer = entity.isGhostOpponent ? undefined : player
      const activeSynergies = player
        ? player.synergies.getActiveSynergies()
        : schemaValues(entity.types)
      for (const synergy of activeSynergies) {
        switch (synergy) {
          case Synergy.AMORPHOUS:
            entity.addMaxHP(1 * activeSynergies.length, entity, 0, false)
            break
          case Synergy.ARTIFICIAL:
            entity.addShield(10 * entity.items.size, entity, 0, false)
            break
          case Synergy.BABY:
            if (rewardPlayer) {
              rewardPlayer.goldenEggChance += 0.1
            }
            break
          case Synergy.AQUATIC:
            entity.effects.add(EffectEnum.RAINBOW_BEAN_AQUATIC)
            break
          case Synergy.BUG:
            // handled in cloneBugs
            break
          case Synergy.DARK:
            entity.addCritChance(10, entity, 0, false)
            break
          case Synergy.DRAGON:
            entity.addShield(10 * entity.stars, entity, 0, false)
            break
          case Synergy.ELECTRIC:
            entity.effects.add(EffectEnum.RAINBOW_BEAN_ELECTRIC)
            break
          case Synergy.FAIRY:
            entity.addLuck(10, entity, 0, false)
            break
          case Synergy.FIELD:
            entity.addSpeed(10, entity, 0, false)
            break
          case Synergy.FIGHTING:
            entity.effects.add(EffectEnum.RAINBOW_BEAN_FIGHTING)
            break
          case Synergy.FIRE:
            entity.addAttack(5, entity, 0, false)
            break
          case Synergy.FLORA:
            rewardPlayer?.collectMulch(1)
            break
          case Synergy.FLYING:
            entity.getEffects(FlyingProtectionEffect).forEach((ef) => {
              ef.flyingProtection += 1
            })
            break
          case Synergy.FOSSIL:
            entity.status.addResurrection(entity)
            break
          case Synergy.GHOST:
            entity.addDodgeChance(0.05, entity, 0, false)
            break
          case Synergy.GOURMET:
            if (rewardPlayer) {
              rewardPlayer.items.push(pickRandomIn(Sweets))
            }
            break
          case Synergy.GRASS:
            entity.addMaxHP(0.05 * entity.maxHP, entity, 0, false)
            break
          case Synergy.GROUND:
            entity.addAttack(1, entity, 0, false)
            entity.addDefense(1, entity, 0, false)
            entity.addSpecialDefense(1, entity, 0, false)
            break
          case Synergy.HUMAN:
            entity.effects.add(EffectEnum.RAINBOW_BEAN_HUMAN)
            break
          case Synergy.ICE:
            entity.addSpecialDefense(5, entity, 0, false)
            break
          case Synergy.LIGHT:
            if (entity.inSpotlight) {
              entity.addAbilityPower(10, entity, 0, false)
              entity.addAttack(0.1 * entity.baseAtk, entity, 0, false)
            }
            break
          case Synergy.MONSTER:
            entity.addMaxHP(0.05 * entity.maxHP, entity, 0, false)
            break
          case Synergy.NORMAL:
            entity.addShield(0.05 * entity.maxHP, entity, 0, false)
            break
          case Synergy.POISON:
            entity.effects.add(EffectEnum.IMMUNITY_POISON)
            break
          case Synergy.PSYCHIC:
            entity.addAbilityPower(15, entity, 0, false)
            break
          case Synergy.ROCK:
            entity.addDefense(5, entity, 0, false)
            break
          case Synergy.SOUND:
            entity.effectsSet.add(
              new OnAbilityCastEffect(({ pokemon }) => {
                pokemon.addAbilityPower(5, pokemon, 0, false)
              })
            )
            break
          case Synergy.STEEL:
            entity.effects.add(EffectEnum.RAINBOW_BEAN_STEEL)
            break
          case Synergy.WATER:
            entity.addPP(15, entity, 0, false)
            break
          case Synergy.WILD:
            entity.status.triggerRage(1500, entity)
            break
        }
      }
    })
  ]
}

export const cookDish = ({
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

export const cookWhenStageStartsEffect = new OnStageStartEffect(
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

export const cookWhenGivenHatEffect = new OnItemDroppedEffect(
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

export const cancelCookWhenHatUnequippedEffect = new OnItemUnequippedEffect(
  ({ pokemon, player }) => cancelCook({ pokemon, player })
)

export const cancelCook = ({
  pokemon,
  player
}: {
  pokemon: Pokemon
  player: Player
}) => {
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
          pkm.dishes.size > 0 ? PokemonActionState.EAT : PokemonActionState.IDLE
      }
    })
  }
  pokemon.action = PokemonActionState.IDLE
}

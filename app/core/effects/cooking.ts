import {
  GOURMET_COOK_DEFAULT_DURATION,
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
import { PokemonActionState } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { isIn, removeFromArray } from "../../utils/array"
import { isOnBench } from "../../utils/board"
import { distanceC } from "../../utils/distance"
import { clamp } from "../../utils/number"
import { pickNRandomIn, pickRandomIn, randomWeighted } from "../../utils/random"
import { schemaValues } from "../../utils/schemas"
import { getSynergyTier } from "../synergies"
import { getUnitScore } from "../unit-score"
import {
  OnItemDroppedEffect,
  OnItemUnequippedEffect,
  OnStageStartEffect
} from "./effect"
import { equipItem } from "./equip-items"

/*
NOTE: items.ts puts these effects in ItemEffects as soon as it is loaded, so this
file must not import items.ts, even through another file: if it was loaded first,
items.ts would read the effects before they exist and crash.
*/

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

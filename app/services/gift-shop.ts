import { EvolutionTime, getBaseAltForm, PkmsWithAltForms } from "../config"
import { LegendaryPool, UniquePool } from "../config/game/pools"
import { giveRandomEgg } from "../core/eggs"
import { EvolutionManager } from "../core/evolution-logic/evolution-manager"
import type Player from "../models/colyseus-models/player"
import type { Pokemon } from "../models/colyseus-models/pokemon"
import PokemonFactory from "../models/pokemon-factory"
import { getPokemonData } from "../models/precomputed/precomputed-pokemon-data"
import { PRECOMPUTED_POKEMONS_PER_RARITY } from "../models/precomputed/precomputed-rarity"
import type GameRoom from "../rooms/game-room"
import {
  AtlasItems,
  Berries,
  CraftableItemsNoScarves,
  Dishes,
  type Gift,
  type IPokemon,
  Item,
  ItemComponentsNoFossilOrScarf,
  NonSpecialBerries,
  Sweets,
  SynergyGems,
  SynergyGivenByGem,
  Tools
} from "../types"
import { EvolutionType } from "../types/EvolutionRules"
import { Rarity } from "../types/enum/Game"
import {
  Pkm,
  PkmFamily,
  type PkmProposition,
  pkmsFromProposition
} from "../types/enum/Pokemon"
import { Synergy } from "../types/enum/Synergy"
import { isIn } from "../utils/array"
import {
  getFirstAvailablePositionInBench,
  getFreeSpaceOnBench,
  isOnBench
} from "../utils/board"
import { max } from "../utils/number"
import {
  chance,
  pickNRandomIn,
  pickRandomIn,
  randomWeighted
} from "../utils/random"

const giftAmountOfItem =
  (amount: number, itemsSet: Item[]) => (toPlayer: Player) => {
    const itemsGiven = pickNRandomIn(itemsSet, amount)
    itemsGiven.forEach((item) => toPlayer.items.push(item))
    if (itemsGiven.some((item) => isIn(SynergyGems, item))) {
      itemsGiven.forEach((gem) => {
        const type = SynergyGivenByGem[gem]
        if (type) {
          toPlayer.bonusSynergies.set(
            type,
            (toPlayer.bonusSynergies.get(type) ?? 0) + 1
          )
        }
      })
      toPlayer.updateSynergies()
    }
  }

const giftAmountOfPokemon =
  (amount: number, pokemon: Pkm) => (toPlayer: Player) => {
    for (let i = 0; i < amount; i++) {
      const replacement = PokemonFactory.createPokemonFromName(
        pokemon,
        toPlayer
      )
      const freeCellX = getFirstAvailablePositionInBench(toPlayer.board)

      if (freeCellX === null) {
        toPlayer.pendingPokemonsToGive.push(replacement)
      } else {
        replacement.positionX = freeCellX
        replacement.positionY = 0
        toPlayer.board.set(replacement.id, replacement)
        replacement.onAcquired(toPlayer)
      }
    }
  }

const giftHatchPokemon = (amount: number) => (toPlayer: Player) => {
  if (chance(0.1)) {
    giveRandomEgg(toPlayer, true)
  } else {
    // 10% chance of getting a golden egg
    const hatchList = PRECOMPUTED_POKEMONS_PER_RARITY.HATCH.filter(
      (p) => getPokemonData(p).stars === 1
    )

    const randomHatches = pickNRandomIn(hatchList, amount)

    randomHatches.forEach((pkm) => {
      const replacement = PokemonFactory.createPokemonFromName(
        getPokemonData(pkm).name,
        toPlayer
      )
      const freeCellX = getFirstAvailablePositionInBench(toPlayer.board)

      if (freeCellX === null) {
        toPlayer.pendingPokemonsToGive.push(replacement)
      } else {
        replacement.stacksRequired = EvolutionTime.EVOLVE_HATCH
        replacement.positionX = freeCellX
        replacement.positionY = 0
        replacement.addMaxHP(50)
        replacement.addAttack(5)
        replacement.addAbilityPower(15)
        toPlayer.board.set(replacement.id, replacement)
        replacement.onAcquired(toPlayer)
      }
    })
  }
}

const giftRandomPokemonByRarity =
  (rarity: Rarity) =>
  (toPlayer: Player, fromPlayer: Player | null, room: GameRoom) => {
    let wantedStars: number
    let shouldBeRegionalOrAdditional = false

    switch (rarity) {
      case Rarity.COMMON:
      case Rarity.UNIQUE:
      case Rarity.LEGENDARY:
        wantedStars = 3
        break
      case Rarity.UNCOMMON:
      case Rarity.RARE:
      case Rarity.EPIC:
        wantedStars = 2
        shouldBeRegionalOrAdditional = true
        break
      case Rarity.ULTRA:
      default:
        wantedStars = 1
        break
    }

    const nbOfSynergies =
      rarity === Rarity.ULTRA || rarity === Rarity.LEGENDARY ? 2 : 1
    let wantedSynergies = toPlayer.synergies
      .getTopSynergies(nbOfSynergies)
      .filter((type) => toPlayer.synergies.hasSynergyActive(type)) // only consider active types
    if (wantedSynergies.includes(Synergy.BABY)) {
      wantedSynergies = toPlayer.synergies.getTopSynergies(nbOfSynergies + 1)
      wantedSynergies.splice(wantedSynergies.indexOf(Synergy.BABY), 1)
    }

    const pool: PkmProposition[] =
      rarity === Rarity.LEGENDARY
        ? LegendaryPool
        : rarity === Rarity.UNIQUE
          ? UniquePool
          : PRECOMPUTED_POKEMONS_PER_RARITY[rarity]

    const eligiblePool = pool.filter((proposition) => {
      const p = pkmsFromProposition(proposition)[0]
      const pkmData = getPokemonData(p)
      if (PkmsWithAltForms.includes(p) && getBaseAltForm(p) !== p) return false
      if (pkmData.stars !== wantedStars) return false
      if (
        shouldBeRegionalOrAdditional &&
        !(pkmData.additional || pkmData.regional)
      )
        return false
      if (
        !shouldBeRegionalOrAdditional &&
        (pkmData.additional || pkmData.regional)
      )
        return false
      if (
        shouldBeRegionalOrAdditional &&
        pkmData.regional &&
        !toPlayer.regionalPokemons.some((r) => PkmFamily[r] === PkmFamily[p]) // the list holds one member per family, e.g. Doduo for Dodrio
      )
        return false
      return true
    })

    const poolWithWantedSyns = eligiblePool.filter((proposition) => {
      const types = getPokemonData(pkmsFromProposition(proposition)[0]).types
      return wantedSynergies.some((type) => types.includes(type))
    })

    const candidates =
      poolWithWantedSyns.length === 0 ? eligiblePool : poolWithWantedSyns //Fallback if no Pokémon satisfy the filter
    const selectedProposition = pickRandomIn(candidates) ?? Pkm.DITTO

    const pokemonsObtained = pkmsFromProposition(selectedProposition).map((p) =>
      PokemonFactory.createPokemonFromName(p, toPlayer)
    )

    room.givePokemons(pokemonsObtained, toPlayer)
  }

const giftPotion = (toPlayer: Player, fromPlayer: Player | null) => {
  toPlayer.life = max(100)(toPlayer.life + 10)
  if (fromPlayer != null) {
    fromPlayer.life = max(100)(fromPlayer.life + 10)
  }
}

const evolveRandomPokemonInBoard = (toPlayer: Player) => {
  const pokemonThatCanEvolve: Pokemon[] = []
  const otherPokemon: Pokemon[] = []
  toPlayer.board.forEach((pkm: Pokemon) => {
    if (pkm.evolutionRule.type === EvolutionType.COUNT && EvolutionManager.hasEvolution(pkm)) {
      pokemonThatCanEvolve.push(pkm)
    } else if (!isOnBench(pkm)) {
      otherPokemon.push(pkm)
    }
  })

  if (pokemonThatCanEvolve.length > 0) {
    const randomPkm = pickRandomIn(pokemonThatCanEvolve)
    EvolutionManager.evolve(randomPkm, toPlayer, {
      type: EvolutionType.ONE_TIME_EFFECT
    })
  } else {
    if (otherPokemon.length === 0) return
    const randomPkm2 = pickRandomIn(otherPokemon)
    randomPkm2.addMaxHP(200)
    randomPkm2.addAttack(10)
    randomPkm2.addAbilityPower(50)
    randomPkm2.addDefense(5)
    randomPkm2.addSpecialDefense(5)
    randomPkm2.addSpeed(20)
  }
}

const giftFoodAndPicnic = (toPlayer: Player) => {
  toPlayer.board.forEach((p: IPokemon) => {
    if (p.canEat) {
      let randomDish = pickRandomIn(
        Dishes.filter((d) => d !== Item.HERBA_MYSTICA)
      )
      if (randomDish === Item.SWEETS) {
        randomDish = pickRandomIn(Sweets)
      } else if (randomDish === Item.MUSHROOMS) {
        randomDish =
          randomWeighted({
            [Item.TINY_MUSHROOM]: 77,
            [Item.BIG_MUSHROOM]: 20,
            [Item.BALM_MUSHROOM]: 3
          }) ?? Item.TINY_MUSHROOM
      }

      p.dishes.add(randomDish)
    }
  })

  toPlayer.items.push(Item.TINY_MUSHROOM)
  toPlayer.items.push(Item.BIG_MUSHROOM)
  toPlayer.items.push(Item.BALM_MUSHROOM)
  toPlayer.items.push(Item.PICNIC_SET)
}

const giftXP = (amount: number) => (toPlayer: Player) => {
  const xpActuallyGained = toPlayer.addExperience(amount)
  if (xpActuallyGained < amount) {
    toPlayer.addMoney(amount - xpActuallyGained, true, null)
  }
}

const giftEmera = (amount: number) => (toPlayer: Player) => {
  toPlayer.atlasManager.emera += amount
}

type GiftEffect = (
  toPlayer: Player,
  fromPlayer: Player | null,
  room: GameRoom
) => void

export const GiftEffects: {
  [key in Gift]: GiftEffect | GiftEffect[]
} = {
  [Item.BERRIES_GIFT]: giftAmountOfItem(7, Berries),
  [Item.SWEETS_GIFT]: giftAmountOfItem(7, Sweets),
  [Item.DITTO_GIFT]: giftAmountOfPokemon(1, Pkm.DITTO),
  [Item.TICKET_BUNDLE]: (toPlayer: Player) => {
    toPlayer.items.push(Item.EXCHANGE_TICKET)
    toPlayer.items.push(Item.RECYCLE_TICKET)
    toPlayer.items.push(Item.BRONZE_DOJO_TICKET)
  },
  [Item.HATCH_BUNDLE]: giftHatchPokemon(2),
  [Item.REGIONAL_TOUR]: (toPlayer: Player) => {
    toPlayer.items.push(Item.LAPRAS_PASSPORT)
    toPlayer.shopFreeRolls += 10
  },
  [Item.BANQUET]: giftFoodAndPicnic,
  [Item.STAR_GIFT]: evolveRandomPokemonInBoard,
  [Item.GEMS_BUNDLE]: giftAmountOfItem(3, SynergyGems),
  [Item.POTION]: giftPotion,
  [Item.FORAGE_BAG]: giftAmountOfItem(3, ItemComponentsNoFossilOrScarf),
  [Item.COLLECTION_BOX]: [
    giftAmountOfItem(1, [Item.SWEET_APPLE, Item.TART_APPLE, Item.SIRUPY_APPLE]),
    giftAmountOfItem(1, [Item.SILK_SCARF]),
    giftAmountOfItem(1, CraftableItemsNoScarves),
    giftAmountOfItem(1, Tools),
    giftAmountOfItem(2, NonSpecialBerries)
  ],
  [Item.PRETTY_BOX]: giftAmountOfItem(2, CraftableItemsNoScarves),
  [Item.DELUXE_BOX]: giftAmountOfItem(
    1,
    AtlasItems.filter((i) => i !== Item.AWAKENING_EMERA)
  ),
  [Item.TOOLBOX]: giftAmountOfItem(3, Tools),
  [Item.COMMON_GIFT]: giftRandomPokemonByRarity(Rarity.COMMON),
  [Item.UNCOMMON_GIFT]: giftRandomPokemonByRarity(Rarity.UNCOMMON),
  [Item.RARE_GIFT]: giftRandomPokemonByRarity(Rarity.RARE),
  [Item.EPIC_GIFT]: giftRandomPokemonByRarity(Rarity.EPIC),
  [Item.ULTRA_GIFT]: giftRandomPokemonByRarity(Rarity.ULTRA),
  [Item.UNIQUE_GIFT]: giftRandomPokemonByRarity(Rarity.UNIQUE),
  [Item.LEGENDARY_GIFT]: giftRandomPokemonByRarity(Rarity.LEGENDARY),
  [Item.SMALL_EXP_GIFT]: giftXP(8),
  [Item.LARGE_EXP_GIFT]: giftXP(24),
  [Item.EMERA]: giftEmera(1),
  [Item.GOLDEN_EMERA]: giftEmera(3)
}

export const openGift = (
  gift: Gift,
  toPlayer: Player,
  fromPlayer: Player | null,
  room: GameRoom
) => {
  const benchSpace = getFreeSpaceOnBench(toPlayer.board)
  if (
    [
      Item.COMMON_GIFT,
      Item.UNCOMMON_GIFT,
      Item.RARE_GIFT,
      Item.EPIC_GIFT,
      Item.LEGENDARY_GIFT,
      Item.UNIQUE_GIFT,
      Item.LEGENDARY_GIFT
    ].includes(gift) &&
    benchSpace === 0
  ) {
    toPlayer.items.push(gift) // player will open gift when they can
  } else {
    const giftEffect = GiftEffects[gift]
    if (Array.isArray(giftEffect)) {
      giftEffect.forEach((effect) => effect(toPlayer, fromPlayer, room))
    } else {
      giftEffect(toPlayer, fromPlayer, room)
    }
  }
}

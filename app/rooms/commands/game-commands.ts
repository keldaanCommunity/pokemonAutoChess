import { Command } from "@colyseus/command"
import { SetSchema, StateView } from "@colyseus/schema"
import { type Client, updateLobby } from "colyseus"
import {
  AdditionalPicksStages,
  BOARD_SIDE_HEIGHT,
  BOARD_WIDTH,
  FIGHTING_PHASE_DURATION,
  GiftShopStages,
  GOLDEN_BERRY_TREE_TYPES,
  ITEM_CAROUSEL_BASE_DURATION,
  ItemCarouselStages,
  ItemSellPricesAtTown,
  OUTLAW_GOLD_REWARD,
  PkmsWithAltForms,
  PORTAL_CAROUSEL_BASE_DURATION,
  PortalCarouselStages,
  SHARDS_PER_SHINY_UNOWN_WANDERER,
  SHARDS_PER_UNOWN_WANDERER,
  SHINY_UNOWN_ENCOUNTER_CHANCE,
  StageDuration,
  TREASURE_BOX_LIFE_THRESHOLD,
  UNOWN_ENCOUNTER_CHANCE
} from "../../config"
import {
  SPOINK_REROLLS_PER_EMERA,
  STAGE_ATLAS_UNLOCKED
} from "../../config/game/atlas"
import { EffectConfigs } from "../../config/game/effects"
import { AbilityStrategies } from "../../core/abilities/abilities"
import { castAbility } from "../../core/abilities/cast"
import { getAltFormForPlayer } from "../../core/alt-form-logic"
import {
  OnChangePositionEffect,
  OnItemDroppedEffect,
  OnSpotlightChangeEffect,
  OnStageStartEffect
} from "../../core/effects/effect"
import {
  equipItem,
  equipItems,
  ItemEffects,
  openTreasureChest,
  unequipItems
} from "../../core/effects/items"
import { PassiveEffects } from "../../core/effects/passives"
import { SynergyEffects } from "../../core/effects/synergies"
import { giveRandomEgg } from "../../core/eggs"
import { EvolutionManager } from "../../core/evolution-logic/evolution-manager"
import { getFlowerPotsUnlocked } from "../../core/flower-pots"
import { selectDoubleUpMatchups, selectMatchups } from "../../core/matchmaking"
import { canSell, PokemonEntity } from "../../core/pokemon-entity"
import Simulation from "../../core/simulation"
import { getSynergyTier } from "../../core/synergies"
import { getLevelUpCost } from "../../models/colyseus-models/experience-manager"
import type Player from "../../models/colyseus-models/player"
import {
  PlayerChoice,
  type PlayerChoiceType
} from "../../models/colyseus-models/player-choice"
import {
  type Pokemon,
  PokemonClasses
} from "../../models/colyseus-models/pokemon"
import UserMetadata from "../../models/mongo-models/user-metadata"
import PokemonFactory, {
  getPokemonBaseline
} from "../../models/pokemon-factory"
import { getPokemonData } from "../../models/precomputed/precomputed-pokemon-data"
import { PVEStages } from "../../models/pve-stages"
import { getBuyPrice, getSellPrice } from "../../models/shop"
import { updatePlayerTitlesAfterFight } from "../../models/titles"
import { openGift } from "../../services/gift-shop"
import {
  FlowerPot,
  FossilStones,
  type IClient,
  type IDragDropCombineMessage,
  type IDragDropItemMessage,
  type IDragDropMessage,
  RemovableItems,
  Role,
  Title,
  TMPerAbility,
  Transfer
} from "../../types"
import { EvolutionType } from "../../types/EvolutionRules"
import { Ability } from "../../types/enum/Ability"
import { DungeonPMDO } from "../../types/enum/Dungeon"
import { EffectEnum } from "../../types/enum/Effect"
import { FlowerPots } from "../../types/enum/FlowerPot"
import {
  BattleResult,
  GameMode,
  GamePhaseState,
  PokemonActionState,
  Team
} from "../../types/enum/Game"
import {
  GiftShopPrices,
  GiftsTier1,
  GiftsTier2,
  GiftsTier3
} from "../../types/enum/GiftShop"
import {
  ConsumableItems,
  CraftableItemsNoScarves,
  CraftableNoStonesOrScarves,
  Dishes,
  type Gift,
  Gifts,
  Item,
  ItemComponents,
  ItemComponentsNoFossilOrScarf,
  ItemComponentsNoScarf,
  ItemRecipe,
  ItemsSoldAtTown,
  Mulches,
  Scarves,
  SynergyGivenByItem,
  SynergyStones,
  Tools,
  UnholdableItems
} from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import {
  Pkm,
  PkmIndex,
  PkmRegionalVariants,
  Unowns,
  UnownsForScribble
} from "../../types/enum/Pokemon"
import { SpecialGameRule } from "../../types/enum/SpecialGameRule"
import { Synergy } from "../../types/enum/Synergy"
import { TownEncounters } from "../../types/enum/TownEncounter"
import { TradeStatus } from "../../types/enum/TradeStatus"
import { WandererBehavior, WandererType } from "../../types/enum/Wanderer"
import type { IDetailledPokemon } from "../../types/interfaces/IDetailledPokemon"
import type { DisplayText } from "../../types/strings/DisplayText"
import { isIn, removeFromArray } from "../../utils/array"
import { getAvatarString } from "../../utils/avatar"
import {
  getFirstAvailablePositionInBench,
  getFirstAvailablePositionOnBoard,
  getFreeSpaceOnBench,
  getMaxTeamSize,
  isOnBench,
  isPositionEmpty
} from "../../utils/board"
import { repeat } from "../../utils/function"
import { logger } from "../../utils/logger"
import { max } from "../../utils/number"
import {
  chance,
  pickNRandomIn,
  pickRandomIn,
  randomBetween
} from "../../utils/random"
import { resetArraySchema, schemaValues } from "../../utils/schemas"
import { getWeather } from "../../utils/weather"
import type GameRoom from "../game-room"
import type GameState from "../states/game-state"

export class OnBuyPokemonCommand extends Command<
  GameRoom,
  {
    playerId: string
    index: number
  }
> {
  execute({ playerId, index }) {
    if (
      playerId === undefined ||
      index === undefined ||
      !this.state.players.has(playerId)
    )
      return
    const player = this.state.players.get(playerId)
    const name = player?.shop[index]
    if (!player?.alive || !name || name === Pkm.DEFAULT) return

    const pokemon = PokemonFactory.createPokemonFromName(name, player)
    const isEvolution =
      pokemon.evolutionRule &&
      pokemon.evolutionRule.type === EvolutionType.COUNT &&
      EvolutionManager.canEvolveIfGettingOne(pokemon, player)

    const cost = getBuyPrice(name, this.state.specialGameRule)
    const freeSpaceOnBench = getFreeSpaceOnBench(player.board)
    const hasSpaceOnBench = freeSpaceOnBench > 0 || isEvolution

    const canBuy = player.money >= cost && hasSpaceOnBench
    if (!canBuy) return

    player.money -= cost

    const x = getFirstAvailablePositionInBench(player.board)
    pokemon.positionX = x !== null ? x : -1
    pokemon.positionY = 0
    player.board.set(pokemon.id, pokemon)
    pokemon.onAcquired(player)

    if (
      pokemon.passive === Passive.UNOWN &&
      (player.effects.has(EffectEnum.TRANSCENDENCE) ||
        player.shopsSinceLastUnownShop === 0) &&
      player.shopFreeRolls > 0 &&
      player.shop.every((p) => Unowns.includes(p) || p === Pkm.DEFAULT)
    ) {
      // reset shop after picking in a unown shop
      this.state.shop.assignShop(player, true, this.state)
      player.shopFreeRolls -= 1
    } else {
      player.shop[index] = Pkm.DEFAULT
    }

    this.room.checkEvolutionsAfterPokemonAcquired(playerId)
  }
}

export class OnRemoveFromShopCommand extends Command<
  GameRoom,
  {
    playerId: string
    index: number
  }
> {
  execute({ playerId, index }) {
    if (
      playerId === undefined ||
      index === undefined ||
      !this.state.players.has(playerId)
    )
      return
    const player = this.state.players.get(playerId)
    const name = player?.shop[index]
    if (!player || !player.alive || !name || name === Pkm.DEFAULT) return

    const cost = getBuyPrice(name, this.state.specialGameRule)
    if (player.money >= cost) {
      player.shop[index] = Pkm.DEFAULT
      player.shopLocked = true
      this.state.shop.releasePokemon(name, player, this.state)
    }
  }
}

export class OnPokemonCatchCommand extends Command<
  GameRoom,
  {
    client: Client
    playerId: string
    id: string
  }
> {
  async execute({ client, playerId, id }) {
    if (playerId === undefined || !this.state.players.has(playerId)) return
    const player = this.state.players.get(playerId)
    const wanderer = player?.wanderers.get(id)

    if (!player || !player.alive || !wanderer) return
    player.wanderers.delete(id)

    if (wanderer.type === WandererType.UNOWN) {
      const unownIndex = PkmIndex[wanderer.pkm]
      if (client.auth) {
        const shardsGained = wanderer.shiny
          ? SHARDS_PER_SHINY_UNOWN_WANDERER
          : SHARDS_PER_UNOWN_WANDERER
        // $inc instead of loading the whole user document to read dust, add to it and
        // save it back. It cannot lose a concurrent update, it transfers nothing, and it
        // creates a thin { dust } entry for a pokemon the user does not own yet - which
        // the collection readers treat as 0 dust and no unlocked emotion.
        await UserMetadata.updateOne(
          { uid: client.auth.uid },
          { $inc: { [`pokemonCollection.${unownIndex}.dust`]: shardsGained } }
        )
      }
    } else if (wanderer.type === WandererType.CATCHABLE) {
      const pokemon = PokemonFactory.createPokemonFromName(wanderer.pkm, player)
      const freeSpaceOnBench = getFreeSpaceOnBench(player.board)
      const hasSpaceOnBench =
        freeSpaceOnBench > 0 ||
        (pokemon.evolutionRule &&
          pokemon.evolutionRule.type === EvolutionType.COUNT &&
          EvolutionManager.canEvolveIfGettingOne(pokemon, player))

      if (hasSpaceOnBench) {
        const x = getFirstAvailablePositionInBench(player.board)
        pokemon.positionX = x !== null ? x : -1
        pokemon.positionY = 0
        player.board.set(pokemon.id, pokemon)
        pokemon.onAcquired(player)
        this.room.checkEvolutionsAfterPokemonAcquired(playerId)
      } else {
        this.state.shop.releasePokemon(wanderer.pkm, player, this.state)
      }
    } else if (wanderer.type === WandererType.OUTLAW) {
      player.addMoney(OUTLAW_GOLD_REWARD, true, null)
      removeFromArray(player.items, Item.WANTED_NOTICE)
    }
  }
}
export class OnCancelTradeOfferCommand extends Command<
  GameRoom,
  { playerId: string }
> {
  execute({ playerId }) {
    const player = this.state.players.get(playerId)
    if (!player?.doubleUpPartnerId) return
    // TODO
  }
}

export class OnDragDropPokemonCommand extends Command<
  GameRoom,
  {
    client: IClient
    detail: IDragDropMessage
  }
> {
  execute({ client, detail }) {
    const commands = []
    let success = false
    let dittoReplaced = false
    const message = {
      updateBoard: true,
      updateItems: true
    }
    const playerId = client.auth.uid
    const player = this.state.players.get(playerId)

    if (player && player.alive) {
      message.updateItems = false
      const pokemon = player.board.get(detail.id)
      const { x, y } = detail

      if (
        pokemon &&
        x != null &&
        x >= 0 &&
        x < BOARD_WIDTH &&
        y != null &&
        y >= 0 &&
        y < BOARD_SIDE_HEIGHT
      ) {
        const dropOnBench = y == 0
        const dropFromBench = isOnBench(pokemon)

        if (
          pokemon.name === Pkm.DITTO &&
          dropFromBench &&
          !isPositionEmpty(x, y, player.board) &&
          !(this.state.phase === GamePhaseState.FIGHT && y > 0)
        ) {
          const pokemonToClone = player.getPokemonAt(x, y)
          if (pokemonToClone && pokemonToClone.canBeCloned) {
            dittoReplaced = true
            player.gameStats.dittosUsed += 1
            let pkm = getPokemonBaseline(pokemonToClone.name)
            if (PkmsWithAltForms.includes(pkm)) {
              pkm = getAltFormForPlayer(pkm, player)
            }
            const replaceDitto = PokemonFactory.createPokemonFromName(
              pkm,
              player
            )
            replaceDitto.onAcquired(player)
            pokemon.items.forEach((item) => {
              player.items.push(item)
            })
            player.board.delete(detail.id)
            const position = getFirstAvailablePositionInBench(player.board)
            if (position !== null) {
              replaceDitto.positionX = position
              replaceDitto.positionY = 0
              player.board.set(replaceDitto.id, replaceDitto)
              success = true
              message.updateBoard = false
            }
          } else if (dropOnBench) {
            this.swapPokemonPositions(player, pokemon, x, y)
            success = true
          }
        } else if (
          pokemon.name === Pkm.MELTAN &&
          player.getPokemonAt(x, y)?.name === Pkm.MELMETAL
        ) {
          // Meltan can merge with Melmetal
          const melmetal = player.getPokemonAt(x, y)!
          melmetal.addMaxHP(50)
          pokemon.items.forEach((item) => {
            player.items.push(item)
          })
          player.board.delete(pokemon.id)
          success = true
        } else if (dropOnBench && dropFromBench) {
          // Drag and drop pokemons through bench has no limitation
          this.swapPokemonPositions(player, pokemon, x, y)
          success = true
        } else if (this.state.phase == GamePhaseState.PICK) {
          // On pick, allow to drop on / from board
          const teamSize = this.room.getTeamSize(player.board)
          const isBoardFull =
            teamSize >=
            getMaxTeamSize(
              player.experienceManager.level,
              this.room.state.specialGameRule
            )
          const dropToEmptyPlace = isPositionEmpty(x, y, player.board)
          const target = player.getPokemonAt(x, y)

          if (dropOnBench) {
            if (
              pokemon.canBeBenched &&
              (!target || target.canBePlaced) &&
              !(
                isBoardFull &&
                target &&
                pokemon?.doesCountForTeamSize === false
              )
            ) {
              // From board to bench (bench to bench is already handled)
              this.swapPokemonPositions(player, pokemon, x, y)
              success = true
            }
          } else if (
            pokemon.canBePlaced &&
            (!target || target.canBeBenched) &&
            !(
              dropFromBench &&
              dropToEmptyPlace &&
              isBoardFull &&
              pokemon.doesCountForTeamSize
            ) &&
            !(
              dropFromBench &&
              isBoardFull &&
              target?.doesCountForTeamSize === false
            )
          ) {
            // Prevents a pokemon to go on the board only if it's adding a pokemon from the bench on a full board
            this.swapPokemonPositions(player, pokemon, x, y)
            success = true
          }
        }
      }

      if (!success && client.send) {
        client.send(Transfer.DRAG_DROP_CANCEL, message)
      }
      if (dittoReplaced) {
        this.room.checkEvolutionsAfterPokemonAcquired(playerId)
      }

      if (success) {
        this.room.givePendingPokemons(player)
        player.updateSynergies()
        player.boardSize = this.room.getTeamSize(player.board)
      }
    }
    if (commands.length > 0) {
      return commands
    }
  }

  swapPokemonPositions(player: Player, pokemon: Pokemon, x: number, y: number) {
    const pokemonToSwap = player.getPokemonAt(x, y)
    const oldX = pokemon.positionX
    const oldY = pokemon.positionY
    // move both units before any hook runs: a hook can evolve a Mantyke, which needs the final cells
    pokemon.positionX = x
    pokemon.positionY = y
    if (pokemonToSwap) {
      pokemonToSwap.positionX = oldX
      pokemonToSwap.positionY = oldY
      onPokemonChangePosition({
        pokemon: pokemonToSwap,
        newX: oldX,
        newY: oldY,
        oldX: x,
        oldY: y,
        player,
        state: this.state,
        room: this.room
      })
    }
    onPokemonChangePosition({
      pokemon,
      newX: x,
      newY: y,
      oldX,
      oldY,
      player,
      state: this.state,
      room: this.room
    })
  }
}

export class OnSwitchBenchAndBoardCommand extends Command<
  GameRoom,
  {
    client: Client
    pokemonId: string
  }
> {
  execute({ client, pokemonId }) {
    const playerId = client.auth.uid
    const player = this.room.state.players.get(playerId)
    if (!player || !player.alive) return

    const pokemon = player.board.get(pokemonId)
    if (!pokemon) return

    if (this.state.phase !== GamePhaseState.PICK) return // can't switch pokemons if not in pick phase

    if (pokemon.positionY === 0) {
      // pokemon is on bench, switch to board
      const teamSize = this.room.getTeamSize(player.board)
      const isBoardFull =
        teamSize >=
        getMaxTeamSize(
          player.experienceManager.level,
          this.room.state.specialGameRule
        )
      const destination = getFirstAvailablePositionOnBoard(
        player.board,
        pokemon.range
      )
      if (
        pokemon.canBePlaced &&
        destination &&
        !(isBoardFull && pokemon.doesCountForTeamSize)
      ) {
        const [x, y] = destination
        const oldX = pokemon.positionX
        const oldY = pokemon.positionY
        pokemon.positionX = x
        pokemon.positionY = y
        onPokemonChangePosition({
          pokemon,
          newX: x,
          newY: y,
          oldX,
          oldY,
          player,
          state: this.state,
          room: this.room
        })
      }
    } else {
      // pokemon is on board, switch to bench
      const x = getFirstAvailablePositionInBench(player.board)
      if (x !== null) {
        const oldX = pokemon.positionX
        const oldY = pokemon.positionY
        pokemon.positionX = x
        pokemon.positionY = 0
        onPokemonChangePosition({
          pokemon,
          newX: x,
          newY: 0,
          oldX: oldX,
          oldY: oldY,
          player,
          state: this.state,
          room: this.room
        })
      }
    }

    this.room.givePendingPokemons(player)
    player.updateSynergies()
    player.boardSize = this.room.getTeamSize(player.board)
  }
}

export class OnDragDropCombineCommand extends Command<
  GameRoom,
  {
    client: Client
    detail: IDragDropCombineMessage
  }
> {
  execute({ client, detail }) {
    const playerId = client.auth.uid
    const message = {
      updateBoard: true,
      updateItems: true
    }
    const player = this.state.players.get(playerId)

    if (!player || !player.alive) return

    message.updateBoard = false
    message.updateItems = true

    const itemA = detail.itemA
    const itemB = detail.itemB

    //verify player has both items
    if (!player.items.includes(itemA) || !player.items.includes(itemB)) {
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    }
    // check for two if both items are same
    else if (itemA == itemB) {
      let count = 0
      player.items.forEach((item) => {
        if (item == itemA) {
          count++
        }
      })

      if (count < 2) {
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        return
      }
    }

    let result: Item | undefined

    if (itemA === Item.EXCHANGE_TICKET || itemB === Item.EXCHANGE_TICKET) {
      const exchangedItem = itemA === Item.EXCHANGE_TICKET ? itemB : itemA
      if (
        ItemComponentsNoFossilOrScarf.includes(exchangedItem) ||
        [...FossilStones, Item.FOSSIL_STONE].includes(exchangedItem)
      ) {
        result = pickRandomIn(
          ItemComponentsNoFossilOrScarf.filter((i) => i !== exchangedItem)
        )
      } else if (SynergyStones.includes(exchangedItem)) {
        result = pickRandomIn(SynergyStones.filter((i) => i !== exchangedItem))
      } else if (CraftableItemsNoScarves.includes(exchangedItem)) {
        result = pickRandomIn(
          CraftableNoStonesOrScarves.filter((i) => i !== exchangedItem)
        )
      } else {
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        return
      }
    } else if (itemA === Item.RECYCLE_TICKET || itemB === Item.RECYCLE_TICKET) {
      const recycledItem = itemA === Item.RECYCLE_TICKET ? itemB : itemA
      const recipe = ItemRecipe[recycledItem]
      if (!recipe) {
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        return
      }
      if (Scarves.includes(recycledItem)) {
        removeFromArray(player.scarvesItems, recycledItem)
      }
      removeFromArray(player.items, itemA)
      removeFromArray(player.items, itemB)
      player.items.push(recipe[0])
      player.items.push(recipe[1])
      player.updateSynergies()
      return
    } else {
      // find recipe result
      const _itemA = isIn(FossilStones, itemA) ? Item.FOSSIL_STONE : itemA
      const _itemB = isIn(FossilStones, itemB) ? Item.FOSSIL_STONE : itemB
      const recipes = Object.entries(ItemRecipe) as [Item, Item[]][]
      for (const [key, value] of recipes) {
        if (
          (value[0] == _itemA && value[1] == _itemB) ||
          (value[0] == _itemB && value[1] == _itemA)
        ) {
          result = key
          break
        }
      }
    }

    if (!result) {
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    } else {
      if (itemA === Item.SILK_SCARF || itemB === Item.SILK_SCARF) {
        const nbScarvesBasedOnNormalSynergy = getSynergyTier(
          player.synergies,
          Synergy.NORMAL
        )
        if (player.scarvesItems.length < nbScarvesBasedOnNormalSynergy) {
          player.scarvesItems.push(result)
        }
      }

      player.items.push(result)
      removeFromArray(player.items, itemA)
      removeFromArray(player.items, itemB)
    }

    player.updateSynergies()
  }
}

export class OnDragDropItemCommand extends Command<
  GameRoom,
  {
    client: Client
    detail: IDragDropItemMessage
  }
> {
  execute({
    client,
    detail
  }: {
    client: Client
    detail: IDragDropItemMessage
  }) {
    const playerId = client.auth.uid
    const message = {
      updateBoard: true,
      updateItems: true
    }
    const player = this.state.players.get(playerId)
    if (!player || !player.alive) return

    message.updateBoard = false
    message.updateItems = true

    const { zone, index, id: item } = detail

    if (!player.items.includes(item)) {
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    }

    let pokemon: Pokemon | undefined
    if (zone === "flower-pot-zone") {
      const nbPots = getFlowerPotsUnlocked(player).length
      if (index >= nbPots) {
        // has not unlocked that flower pot yet
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        return
      }
      pokemon = player.flowerPots[index]
      if (!pokemon || isIn(Mulches, item) === false) {
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        return
      }
      if (item === Item.RICH_MULCH) {
        if (pokemon.evolution === Pkm.DEFAULT) {
          client.send(Transfer.DRAG_DROP_CANCEL, {
            ...message,
            text: "fully_grown" satisfies DisplayText,
            pokemonId: pokemon.id
          })
          return
        }
        const potEvolution = PokemonFactory.createPokemonFromName(
          pokemon.evolution,
          player
        )
        potEvolution.action = PokemonActionState.SLEEP
        player.flowerPots[index] = potEvolution
        removeFromArray(player.items, item)
        client.send(Transfer.DRAG_DROP_CANCEL, message)

        if (potEvolution.evolution === Pkm.DEFAULT) {
          const oricorios = schemaValues(player.board).filter(
            (p) => p.passive === Passive.NECTAR
          )
          oricorios.forEach(() => {
            const nectar = {
              [FlowerPot.BLUE]: Item.PURPLE_NECTAR,
              [FlowerPot.PINK]: Item.RED_NECTAR,
              [FlowerPot.WHITE]: Item.PINK_NECTAR,
              [FlowerPot.YELLOW]: Item.YELLOW_NECTAR
            }[FlowerPots[index]]
            if (nectar && player.items.includes(nectar) === false) {
              player.items.push(nectar)
            }
          })
        }
        return
      }
    } else if (zone === "berry-tree-zone") {
      const nbTrees = getSynergyTier(player.synergies, Synergy.GRASS)

      if (item === Item.RICH_MULCH && index < nbTrees) {
        player.berryTreesStages[index] = 3
        removeFromArray(player.items, item)
      } else if (item === Item.AMAZE_MULCH && index < nbTrees) {
        player.berryTreesType[index] = pickRandomIn(
          GOLDEN_BERRY_TREE_TYPES.filter(
            (b) => player.berryTreesType.includes(b) === false
          )
        )
        player.berryTreesStages[index] = 3
        removeFromArray(player.items, item)
      }
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    } else {
      const x = index % BOARD_WIDTH
      const y = Math.floor(index / BOARD_WIDTH)
      pokemon = player.getPokemonAt(x, y)
    }

    if (!pokemon) {
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    }

    if (!isOnBench(pokemon) && this.room.state.phase === GamePhaseState.FIGHT) {
      // with the latency, user can time precisely to drop the item when fight is already started
      // this can give some advantages like dojo ticket or perishable items, so we prevent that
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    }

    const onItemDroppedEffects: OnItemDroppedEffect[] = [
      ...(ItemEffects[item]?.filter(
        (effect) => effect instanceof OnItemDroppedEffect
      ) ?? []),
      ...(PassiveEffects[pokemon.passive]?.filter(
        (effect) => effect instanceof OnItemDroppedEffect
      ) ?? [])
    ]

    let shouldEquipItem = true
    for (const onItemDroppedEffect of onItemDroppedEffects) {
      const didThatEffectAllowToEquipItem = onItemDroppedEffect.apply({
        pokemon,
        player,
        item,
        room: this.room
      })
      if (!didThatEffectAllowToEquipItem) shouldEquipItem = false
    }

    if (shouldEquipItem === false) {
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    }

    if (isIn(Dishes, item)) {
      if (pokemon.canEat && !pokemon.dishes.has(item)) {
        pokemon.dishes.add(item)
        pokemon.action = PokemonActionState.EAT
        removeFromArray(player.items, item)
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        pokemon.items.add(item) // add the item just in time for the evolution
        const pokemonEvolved = this.room.checkEvolutionsAfterItemAcquired(
          playerId,
          pokemon,
          item
        )
        if (pokemonEvolved) pokemonEvolved.items.delete(item)
        else pokemon.items.delete(item)
        return
      } else {
        client.send(Transfer.DRAG_DROP_CANCEL, {
          ...message,
          text: (pokemon.dishes.size > 0
            ? "belly_full"
            : "not_hungry") satisfies DisplayText,
          pokemonId: pokemon.id
        })
        return
      }
    }

    if (isIn(UnholdableItems, item) && !ConsumableItems.includes(item)) {
      // Unholdable and non-consumable items should have zero interaction on any Pokémon
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    }

    if (
      pokemon.canHoldItems === false &&
      !(isIn(UnholdableItems, item) && isIn(ConsumableItems, item)) // unholdable consumable items like dishes or dojo tickets can still be used on pokemon that can't hold items, since they are consumed right away and don't actually get held by the pokemon
    ) {
      client.send(Transfer.DRAG_DROP_CANCEL, message)
      return
    }

    const isBasicItem = ItemComponents.includes(item)
    const existingBasicItemToCombine = schemaValues(pokemon.items).find((i) =>
      ItemComponents.includes(i)
    )

    // check if full items and nothing to combine
    if (
      pokemon.items.size >= 3 &&
      !(isBasicItem && existingBasicItemToCombine) &&
      !isIn(UnholdableItems, item)
    ) {
      client.send(Transfer.DRAG_DROP_CANCEL, {
        ...message,
        text: "full" satisfies DisplayText,
        pokemonId: pokemon.id
      })
      return
    }

    if (!isBasicItem && pokemon.items.has(item)) {
      // prevent adding twice the same item
      client.send(Transfer.DRAG_DROP_CANCEL, {
        ...message,
        text: "already_held" satisfies DisplayText,
        pokemonId: pokemon.id
      })
      return
    }

    if (isBasicItem && existingBasicItemToCombine) {
      const itemA = isIn(FossilStones, item) ? Item.FOSSIL_STONE : item
      const itemB = isIn(FossilStones, existingBasicItemToCombine)
        ? Item.FOSSIL_STONE
        : existingBasicItemToCombine
      const recipe = Object.entries(ItemRecipe).find(
        ([_result, recipe]) =>
          (recipe[0] === itemA && recipe[1] === itemB) ||
          (recipe[0] === itemB && recipe[1] === itemA)
      )

      if (!recipe) {
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        return
      }

      const itemCombined = recipe[0] as Item

      if (recipe[1].includes(Item.SILK_SCARF)) {
        const nbScarvesBasedOnNormalSynergy = getSynergyTier(
          player.synergies,
          Synergy.NORMAL
        )
        if (player.scarvesItems.length < nbScarvesBasedOnNormalSynergy) {
          player.scarvesItems.push(itemCombined)
        }
      }

      pokemon.items.delete(existingBasicItemToCombine)
      removeFromArray(player.items, item)

      if (pokemon.items.has(itemCombined)) {
        // pokemon already has the combined item so the second one pops off and go to player inventory
        player.items.push(itemCombined)
      } else if (
        (isIn(SynergyStones, itemCombined) ||
          itemCombined === Item.FRIEND_BOW) &&
        pokemon.hasSynergy(SynergyGivenByItem[itemCombined])
      ) {
        // combining into a synergy stone on a pokemon that already has this synergy makes the stone pops off and go to player inventory
        player.items.push(itemCombined)
      } else {
        equipItem(pokemon, itemCombined, player)
      }
    } else {
      if (
        isIn(SynergyStones, item) &&
        pokemon.hasSynergy(SynergyGivenByItem[item])
      ) {
        // prevent combining into a synergy stone on a pokemon that already has this synergy
        client.send(Transfer.DRAG_DROP_CANCEL, message)
        return
      }
      equipItem(pokemon, item, player)
      removeFromArray(player.items, item)
    }

    if (pokemon.items.has(Item.SHINY_CHARM)) {
      pokemon.shiny = true
    }

    this.room.checkEvolutionsAfterItemAcquired(playerId, pokemon, item)

    if (pokemon.items.has(item) && isIn(UnholdableItems, item)) {
      // if the item is not holdable, we immediately remove it from the pokemon items
      // It is added just in time for ItemEvolutionRule to be checked
      pokemon.items.delete(item)
      if (!isIn(ConsumableItems, item) && !isIn(Mulches, item)) {
        // item is not holdable and has not been consumed, so we add it back to player items
        player.items.push(item)
      }
    }

    player.updateSynergies()
  }
}

export class OnSellPokemonCommand extends Command<
  GameRoom,
  {
    client: Client
    pokemonId: string
  }
> {
  execute({ client, pokemonId }) {
    const player = this.state.players.get(client.auth.uid)

    if (!player || !player.alive) return

    const pokemon = player.board.get(pokemonId)
    if (!pokemon) return
    if (!isOnBench(pokemon) && this.state.phase === GamePhaseState.FIGHT) {
      return // can't sell a pokemon currently fighting
    }

    if (canSell(pokemon.name, this.state.specialGameRule) === false) {
      return
    }

    player.board.delete(pokemonId)
    this.state.shop.releasePokemon(pokemon.name, player, this.state)
    const zMoveChoice = player.choices.find(
      (choice) => choice.zMoveHolderId === pokemonId
    )
    if (zMoveChoice) removeFromArray(player.choices, zMoveChoice) // its Z-Ring goes back to the items

    const sellPrice = getSellPrice(pokemon, this.state.specialGameRule)
    player.addMoney(sellPrice, false, null)
    pokemon.items.forEach((it) => {
      player.items.push(it)
    })
    if (pokemon.tm && TMPerAbility.has(pokemon.tm)) {
      // give back the TM, as when moving the pokemon to the bench
      player.items.push(TMPerAbility.get(pokemon.tm)!)
    }

    player.updateSynergies()
    player.boardSize = this.room.getTeamSize(player.board)
    pokemon.afterSell(player)
    this.room.givePendingPokemons(player)

    if (
      player.doubleUpPartnerId &&
      pokemon.positionY === 0 &&
      pokemon.positionX === BOARD_WIDTH - 1
    ) {
      //cancel trade
      player.tradeStatus = TradeStatus.PENDING
      const partner = this.state.players.get(player.doubleUpPartnerId)
      if (partner) {
        partner.tradeStatus = TradeStatus.PENDING
      }
    }
  }
}

export class OnUseItemCommand extends Command<
  GameRoom,
  {
    client: Client
    item: Item
  }
> {
  execute({ client, item }) {
    const player = this.state.players.get(client.auth.uid)
    if (!player || !player.alive || !player.doubleUpPartnerId) return
    if (!player.items.includes(item)) return

    const fromPlayer = this.state.players.get(player?.doubleUpPartnerId)
    if (!fromPlayer) return

    let used = false

    if (isIn(Gifts, item)) {
      openGift(item, player, fromPlayer, this.room)
      used = true
    }

    if (used) {
      removeFromArray(player.items, item)
    }
  }
}

export class OnShopRerollCommand extends Command<GameRoom, string> {
  execute(id) {
    const player = this.state.players.get(id)
    if (!player || !player.alive) return
    const rollCost = player.shopFreeRolls > 0 ? 0 : 1
    const canRoll = (player?.money ?? 0) >= rollCost

    if (canRoll) {
      player.gameStats.rerollCount++
      player.gameStats.rerollCountSinceLastDitto++
      player.money -= rollCost
      if (player.shopFreeRolls > 0) {
        player.shopFreeRolls--
      } else {
        const repeatBalls = schemaValues(player.items).filter(
          (i) => i === Item.REPEAT_BALL
        )
        if (repeatBalls.length > 0) player.shopFreeRolls += repeatBalls.length
      }
      this.state.shop.assignShop(player, true, this.state)
      if (
        player.gameStats.rerollCount % SPOINK_REROLLS_PER_EMERA === 0 &&
        player.atlasManager.unlockedNodes.has("spoink")
      ) {
        player.atlasManager.emera += 1
      }
    }
  }
}

export class OnLockCommand extends Command<GameRoom, string> {
  execute(id) {
    const player = this.state.players.get(id)
    if (!player || !player.alive) return
    player.shopLocked = !player.shopLocked
  }
}

export class OnSpectateCommand extends Command<
  GameRoom,
  {
    id: string
    spectatedPlayerId: string
  }
> {
  execute({ id, spectatedPlayerId }) {
    const player = this.state.players.get(id)
    if (!player) return
    player.spectatedPlayerId = spectatedPlayerId
  }
}

export class OnLevelUpCommand extends Command<
  GameRoom,
  {
    id: string
  }
> {
  execute(id) {
    const player = this.state.players.get(id)
    if (!player || !player.alive) return

    const cost = getLevelUpCost(this.state.specialGameRule)
    if (player.money >= cost && player.experienceManager.canLevelUp()) {
      player.addExperience(4)
      player.money -= cost
    }
  }
}

export class OnPickBerryCommand extends Command<
  GameRoom,
  {
    playerId: string
    berryIndex: number
  }
> {
  execute({ playerId, berryIndex }) {
    const player = this.state.players.get(playerId)
    if (!player || !player.alive) return
    if (player.berryTreesStages[berryIndex] >= 3) {
      player.berryTreesStages[berryIndex] = 0
      const type =
        getSynergyTier(player.synergies, Synergy.GRASS) === 4
          ? GOLDEN_BERRY_TREE_TYPES[berryIndex]
          : player.berryTreesType[berryIndex]
      player.items.push(type)
    }
  }
}

export class OnJoinCommand extends Command<GameRoom, { client: Client }> {
  async execute({ client }) {
    try {
      //logger.debug("onJoin", client.auth.uid)
      if (!client.userData) client.userData = {}
      client.userData.spectatedPlayerId = client.auth.uid
      // a reconnecting client comes back with its previous view, which is replaced here
      this.room.views.get(client.sessionId)?.dispose()
      client.view = new StateView()
      const players = schemaValues(this.state.players)
      const connectedPlayer = players.find((p) => p.id === client.auth.uid)
      if (connectedPlayer) {
        /*logger.info(
          `${client.auth.displayName} (${client.sessionId}) joined game room ${this.room.roomId}`
        )*/
        client.view.add(connectedPlayer)
        this.room.views.set(client.sessionId, client.view)
      } else {
        this.state.spectators.add(client.auth.uid)
      }
    } catch (error) {
      logger.error(error)
    }
  }
}

export class OnUpdateCommand extends Command<
  GameRoom,
  {
    deltaTime: number
  }
> {
  execute({ deltaTime }) {
    if (deltaTime) {
      this.state.time -= deltaTime
      if (Math.round(this.state.time / 1000) != this.state.roundTime) {
        this.state.roundTime = Math.round(this.state.time / 1000)
      }
      if (this.state.time < 0) {
        this.state.updatePhaseNeeded = true
      } else if (this.state.phase == GamePhaseState.FIGHT) {
        let everySimulationFinished = true

        this.state.simulations.forEach((simulation) => {
          if (!simulation.finished) {
            if (simulation.started) simulation.update(deltaTime)
            everySimulationFinished = false
          }
        })

        if (this.state.gameMode === GameMode.DOUBLE_UP) {
          this.checkDoubleUpReinforcements()
        }
        if (everySimulationFinished && !this.state.updatePhaseNeeded) {
          // wait for 3 seconds victory anim before moving to next stage
          this.state.time = 3000
          this.state.updatePhaseNeeded = true
        }
      } else if (this.state.phase === GamePhaseState.TOWN) {
        this.room.miniGame.update(deltaTime)
      }
      if (this.state.updatePhaseNeeded && this.state.time < 0) {
        return [new OnUpdatePhaseCommand()]
      }
    }
  }
  checkDoubleUpReinforcements() {
    this.state.simulations.forEach((sim) => {
      if (!sim.finished || sim.reinforcementsSent) return
      if (Date.now() - sim.finishedAt < 3000) return
      if (!sim.winnerId) return // draw, no reinforcements

      // Ghost battle where the ghost side wins → no reinforcements
      if (sim.isGhostBattle && sim.winnerId === sim.redPlayerId) return

      const winnerIsBlue = sim.winnerId === sim.bluePlayerId
      const winnerPlayer = winnerIsBlue ? sim.bluePlayer : sim.redPlayer
      if (!winnerPlayer) return // PVE fight

      // Find partner's running sim via doubleUpPartnerId on the Player
      const partnerPlayer = this.state.players.get(
        winnerPlayer.doubleUpPartnerId
      )
      if (!partnerPlayer?.alive) return

      const partnerSim = this.state.simulations.get(partnerPlayer.simulationId)
      if (!partnerSim || partnerSim.finished || !partnerSim.started) return

      sim.reinforcementsSent = true
      this.sendReinforcements(sim, partnerSim)
    })
  }

  sendReinforcements(source: Simulation, target: Simulation) {
    const winnerIsBlue = source.winnerId === source.bluePlayerId
    const winnerPlayer = winnerIsBlue ? source.bluePlayer : source.redPlayer
    if (!winnerPlayer) return

    const partnerIsBlue =
      target.bluePlayer?.id === winnerPlayer.doubleUpPartnerId
    const partnerTeam = partnerIsBlue ? Team.BLUE_TEAM : Team.RED_TEAM

    if (
      !partnerIsBlue &&
      target.redPlayer?.id !== winnerPlayer.doubleUpPartnerId
    ) {
      return
    }

    const winningTeam = winnerIsBlue ? source.blueTeam : source.redTeam
    const survivors: PokemonEntity[] = schemaValues(winningTeam).filter(
      (e) => e.hp > 0
    )
    if (survivors.length === 0) return

    for (const entity of survivors) {
      const coord = target.getFirstFreeCell(partnerTeam)
      if (!coord) {
        // logger.warn(`[DoubleUp] No free cell for reinforcement — stopping`)
        break
      }
      const reinforcement = target.addPokemon(
        entity.refToBoardPokemon as Pokemon,
        coord.x,
        coord.y,
        partnerTeam,
        true,
        true // skip synergy effects from partner
      )
      reinforcement.sourcePlayer = winnerPlayer
      // e.g. comfey will be attached here
      reinforcement.items.clear()
      entity.items.forEach((item) => reinforcement.items.add(item))
      // negative status effects are not carried over, therefore do not bring over (most) positive status effects
      // positive effects we ignore: spikeArmor, magigBounce, reflect, pokerus, rage

      // bring over light status and exception for these two positive status effects: safeguard, resurrection
      reinforcement.status.light = entity.status.light
      reinforcement.status.resurrection = entity.status.resurrection
      reinforcement.status.safeguard = entity.status.safeguard
      reinforcement.status.safeguardCooldown = entity.status.safeguardCooldown

      // bring other tree status
      reinforcement.status.tree = entity.status.tree

      // bring over current active fields (debatable, since technically positie status in wiki)
      reinforcement.status.grassField = entity.status.grassField
      reinforcement.status.fairyField = entity.status.fairyField
      reinforcement.status.psychicField = entity.status.psychicField
      reinforcement.status.electricField = entity.status.electricField

      // bring over current stats
      reinforcement.atk = entity.atk
      reinforcement.def = entity.def
      reinforcement.speDef = entity.speDef
      reinforcement.ap = entity.ap
      reinforcement.speed = entity.speed
      reinforcement.critChance = entity.critChance
      reinforcement.critPower = entity.critPower
      reinforcement.range = entity.range
      reinforcement.luck = entity.luck
      reinforcement.dodge = entity.dodge
      reinforcement.shield = entity.shield
      reinforcement.maxHP = entity.maxHP
      reinforcement.hp = Math.min(entity.hp, reinforcement.maxHP)
      reinforcement.pp = 0

      // bring over item stack counts to prevent double-stacking from current stats
      reinforcement.count.muscleBandCount = entity.count.muscleBandCount
      reinforcement.count.machRibbonCount = entity.count.machRibbonCount
      reinforcement.count.upgradeCount = entity.count.upgradeCount
      reinforcement.count.soulDewCount = entity.count.soulDewCount
      reinforcement.count.soundCryCount = entity.count.soundCryCount

      // overwrite with players synergy effects
      reinforcement.effects.clear()
      entity.effects.forEach((e) => reinforcement.effects.add(e))
      reinforcement.effectsSet = new Set(entity.effectsSet)
    }
    // apply ghost curses, outside the loop to avoid multiple applications
    const opponentTeam =
      partnerTeam === Team.BLUE_TEAM ? Team.RED_TEAM : Team.BLUE_TEAM
    const ghostCurseEffects = [
      EffectEnum.CURSE_OF_VULNERABILITY,
      EffectEnum.CURSE_OF_WEAKNESS,
      EffectEnum.CURSE_OF_TORMENT,
      EffectEnum.CURSE_OF_FATE
    ]
    ghostCurseEffects.forEach((curse) => {
      if (survivors.some((e) => e.effects.has(curse))) {
        target.applyCurse(curse, opponentTeam)
      }
    })

    const winnerClient = this.room.clients.find(
      (cli) => cli.auth.uid === winnerPlayer.id
    )
    winnerClient?.send(Transfer.DOUBLE_UP_REINFORCEMENT_SENT, {
      partnerPlayerId: winnerPlayer.doubleUpPartnerId
    })
  }
}

export class OnUpdatePhaseCommand extends Command<GameRoom> {
  execute() {
    this.state.updatePhaseNeeded = false
    if (this.state.phase === null) {
      this.initializeTownPhase()
    } else if (this.state.phase == GamePhaseState.TOWN) {
      this.stopTownPhase()
      /* Normally Stage level is bumped after a fighting phase, but since magikarp is round 1, we need to increase stage level from 0 -> 1 to avoid a PVP round 1. There is probably a better solution*/
      if (this.state.stageLevel === 0) {
        this.state.stageLevel = 1
      }
      this.initializePickingPhase()
    } else if (this.state.phase == GamePhaseState.PICK) {
      this.stopPickingPhase()
      this.checkForLazyTeam()
      this.initializeFightingPhase()
    } else if (this.state.phase == GamePhaseState.FIGHT) {
      this.stopFightingPhase()
      if (
        (ItemCarouselStages.includes(this.state.stageLevel) ||
          PortalCarouselStages.includes(this.state.stageLevel)) &&
        !this.state.gameFinished
      ) {
        this.initializeTownPhase()
      } else {
        this.initializePickingPhase()
      }
    }
  }

  computeAchievements() {
    this.state.players.forEach((player) => {
      updatePlayerTitlesAfterFight(player, this.state)
      player.updateGameStats(this.state)
    })
  }

  checkEndGame(): boolean {
    if (this.state.gameMode === GameMode.DOUBLE_UP) {
      return this.checkEndGameDoubleUp()
    }

    const playersAlive = schemaValues(this.state.players).filter((p) => p.alive)

    if (playersAlive.length <= 1) {
      this.state.gameFinished = true
      const winner = playersAlive[0]
      if (winner) {
        /* there is a case where none of the players is alive because
         all the remaining players are dead due to a draw battle.
         In that case, they all already received their rank with checkDeath function */
        const client = this.room.clients.find(
          (cli) => cli.auth.uid === winner.id
        )
        if (client) {
          client.send(Transfer.FINAL_RANK, 1)
        }
      }
      this.clock.setTimeout(() => {
        // dispose the room automatically after 30 seconds
        this.room.broadcast(Transfer.GAME_END)
        this.room.disconnect()
      }, 30 * 1000)

      return true
    }

    if (playersAlive.length <= 2) {
      playersAlive.forEach((player) => {
        if (player.items.includes(Item.MISSION_ORDER_BLACK)) {
          player.completeMissionOrder(Item.MISSION_ORDER_BLACK)
        }
      })
    }

    return false
  }

  checkEndGameDoubleUp(): boolean {
    const playersAlive = schemaValues(this.state.players).filter((p) => p.alive)
    const aliveTeams = new Set(playersAlive.map((p) => p.doubleUpTeamId))

    if (aliveTeams.size <= 1) {
      this.state.gameFinished = true
      playersAlive.forEach((winner) => {
        const client = this.room.clients.find(
          (cli) => cli.auth.uid === winner.id
        )
        if (client) client.send(Transfer.FINAL_RANK, 1)
      })
      this.clock.setTimeout(() => {
        this.room.broadcast(Transfer.GAME_END)
        this.room.disconnect()
      }, 30 * 1000)
      return true
    }

    return false
  }

  computeIncome(isPVE: boolean, specialGameRule: SpecialGameRule | null) {
    this.state.players.forEach((player) => {
      let income = 0
      if (player.alive && !player.isBot) {
        const nbGimmighoulCoins = player.items.filter(
          (item) => item === Item.GIMMIGHOUL_COIN
        ).length
        const nbAmuletCoins =
          player.items.filter((item) => item === Item.AMULET_COIN).length +
          schemaValues(player.board).filter((pokemon) =>
            pokemon.items.has(Item.AMULET_COIN)
          ).length
        player.maxInterest = 5 + nbGimmighoulCoins - nbAmuletCoins
        if (specialGameRule !== SpecialGameRule.BLOOD_MONEY) {
          player.interest = max(player.maxInterest)(
            Math.floor(player.money / 10)
          )
          income += player.interest
          if (player.interest > 0) {
            player.gameStats.totalInterestsEarned += player.interest
          }
        }
        if (!isPVE) {
          income += max(5)(player.streak)
        }
        income += 5
        player.addMoney(income, true, null)
        if (income > 0) {
          const client = this.room.clients.find(
            (cli) => cli.auth.uid === player.id
          )
          client?.send(Transfer.PLAYER_INCOME, income)
        }
        player.addExperience(2)
      }
    })
  }

  checkDeath() {
    const newlyDead: Player[] = []

    // Pass 1: mark all dead, release shop/board
    this.state.players.forEach((player: Player) => {
      if (player.life <= 0 && player.alive) {
        if (!player.isBot) {
          player.shop.forEach((pkm) => {
            this.state.shop.releasePokemon(pkm, player, this.state)
          })
          player.board.forEach((pokemon) => {
            this.state.shop.releasePokemon(pokemon.name, player, this.state)
          })
        }
        player.alive = false
        player.doubleUpEliminationRound = this.state.stageLevel
        player.spectatedPlayerId = player.id
        newlyDead.push(player)
      }
    })

    // Pass 2: rank all dead together
    if (newlyDead.length > 0 && this.state.gameMode === GameMode.DOUBLE_UP) {
      this.room.rankPlayers()
    }

    // Pass 3: send correct rank to each
    newlyDead.forEach((player) => {
      const client = this.room.clients.find((cli) => cli.auth.uid === player.id)
      if (client) {
        client.send(Transfer.FINAL_RANK, player.rank)
      }
    })
  }

  initializePickingPhase() {
    this.state.phase = GamePhaseState.PICK
    this.state.time =
      (StageDuration[this.state.stageLevel] ?? StageDuration.DEFAULT) * 1000

    if (
      [2, 4].includes(this.state.stageLevel) &&
      this.state.specialGameRule === SpecialGameRule.TECHNOLOGIC
    ) {
      this.state.players.forEach((player: Player) => {
        const itemsSet = Tools.filter(
          (item) => player.artificialItems.includes(item) === false
        )
        player.choices.push(
          new PlayerChoice({
            type: "item",
            items: pickNRandomIn(itemsSet, 3)
          })
        )
      })
    }

    // Additional pick stages
    if (AdditionalPicksStages.includes(this.state.stageLevel)) {
      const pool =
        this.state.stageLevel === AdditionalPicksStages[0]
          ? this.room.additionalUncommonPool
          : this.state.stageLevel === AdditionalPicksStages[1]
            ? this.room.additionalRarePool
            : this.room.additionalEpicPool
      let remainingAddPicks = 8
      this.state.players.forEach((player: Player) => {
        if (!player.isBot) {
          const items = pickNRandomIn(ItemComponentsNoScarf, 3).map((item) =>
            item === Item.FOSSIL_STONE ? pickRandomIn(FossilStones) : item
          )
          const pokemons: Pkm[] = []
          for (let i = 0; i < 3; i++) {
            const p = pool.pop()
            if (p) {
              // If the Pokemon has a regional variant in the player's region, show that instead of the base form.
              // Base form will still be added to the pool for all players
              const regionalVariants = (PkmRegionalVariants[p] ?? []).filter(
                (pkm) =>
                  new PokemonClasses[pkm](pkm).isInRegion(
                    player.map === "town" ? DungeonPMDO.AmpPlains : player.map
                  )
              )
              if (regionalVariants.length > 0) {
                pokemons.push(pickRandomIn(regionalVariants))
              } else {
                pokemons.push(p)
              }
            }
          }
          player.choices.push(
            new PlayerChoice({
              type: "addPick",
              pokemons,
              items
            })
          )
          remainingAddPicks--
        }
      })

      repeat(remainingAddPicks)(() => {
        const p = pool.pop()
        if (p) {
          this.state.shop.addAdditionalPokemon(p, this.state)
        }
      })

      // update regional pokemons in case some regional variants of add picks are now available
      this.state.players.forEach((p) => p.updateRegionalPool(this.state, false))
    }

    if (
      this.state.gameMode === GameMode.DOUBLE_UP &&
      GiftShopStages.includes(this.state.stageLevel)
    ) {
      const givers: Player[] = []
      const receivers: Player[] = []
      // Make groups by user id
      this.state.players.forEach((p) => {
        const partner = this.state.players.get(p.doubleUpPartnerId)
        if (!partner) return
        if (p.giftsGiven.length < partner.giftsGiven.length) {
          givers.push(p)
        }
        if (p.giftsGiven.length > partner.giftsGiven.length) {
          receivers.push(p)
        } else if (p.life > partner.life) {
          givers.push(p)
        } else if (p.life < partner.life) {
          receivers.push(p)
        } else if (p.id < p.doubleUpPartnerId) {
          givers.push(p)
        } else {
          receivers.push(p)
        }
      })

      givers.forEach((p) => {
        const giftChoices: [Gift, Gift, Gift] = [
          pickRandomIn(
            GiftsTier1.filter(
              (gift) =>
                !p.giftsGiven.includes(gift) &&
                (gift !== Item.EMERA ||
                  this.state.stageLevel > STAGE_ATLAS_UNLOCKED)
            )
          ),
          pickRandomIn(
            GiftsTier2.filter(
              (gift) =>
                !p.giftsGiven.includes(gift) &&
                (gift !== Item.GOLDEN_EMERA ||
                  this.state.stageLevel > STAGE_ATLAS_UNLOCKED)
            )
          ),
          pickRandomIn(
            GiftsTier3.filter(
              (gift) =>
                !p.giftsGiven.includes(gift) &&
                (gift !== Item.DELUXE_BOX ||
                  this.state.stageLevel > STAGE_ATLAS_UNLOCKED)
            )
          )
        ]

        p.choices.push(
          new PlayerChoice({
            type: "gifts",
            items: giftChoices,
            costs: giftChoices.map((gift) => GiftShopPrices[gift] ?? 0)
          })
        )
      })
    }

    const commands: Command[] = []

    this.state.players.forEach((p) => this.updatePlayerBetweenStages(p))

    this.spawnWanderingPokemons()

    // PvE stage initialization
    const pveStage = PVEStages[this.state.stageLevel]
    if (pveStage) {
      this.state.shinyEncounter =
        (this.state.specialGameRule === SpecialGameRule.SHINY_HUNTER &&
          pveStage.shinyChance !== undefined) ||
        chance(pveStage.shinyChance ?? 0)
    }

    return commands
  }

  updatePlayerBetweenStages(player: Player) {
    const board = schemaValues(player.board)

    // Encounter effects
    if (
      player.items.includes(Item.TREASURE_BOX) &&
      player.life <= TREASURE_BOX_LIFE_THRESHOLD
    ) {
      removeFromArray(player.items, Item.TREASURE_BOX)
      openTreasureChest(
        player,
        this.room,
        this.room.state.treasureBoxRewardGiven
      )
    }

    const rottingItems: Map<Item, Item> = new Map([
      // order matters to not convert several times in a row
      [Item.SIRUPY_APPLE, Item.LEFTOVERS],
      [Item.SWEET_APPLE, Item.SIRUPY_APPLE],
      [Item.TART_APPLE, Item.SWEET_APPLE]
    ])

    for (const rottingItem of rottingItems.keys()) {
      while (player.items.includes(rottingItem as Item)) {
        const index = player.items.indexOf(rottingItem)
        const newItem = rottingItems.get(rottingItem)
        if (index >= 0 && newItem) {
          // SEE https://github.com/colyseus/schema/issues/192
          player.items.splice(index, 1)
          player.items.push(newItem)
        }
      }
    }

    if (
      this.state.specialGameRule === SpecialGameRule.FIRST_PARTNER &&
      this.state.stageLevel > 1 &&
      this.state.stageLevel < 10 &&
      player.firstPartner
    ) {
      this.room.spawnOnBench(player, player.firstPartner, "spawn")
    }

    if (this.state.specialGameRule === SpecialGameRule.GO_BIG_OR_GO_HOME) {
      board.forEach((pokemon) => {
        pokemon.addMaxHP(5)
      })
    }

    if (
      player.pokemonsTrainingInDojo.some(
        (p) => p.returnStage <= this.state.stageLevel
      )
    ) {
      const returningPokemons = player.pokemonsTrainingInDojo.filter(
        (p) => p.returnStage <= this.state.stageLevel
      )
      returningPokemons.forEach((p) => {
        const substitute = schemaValues(player.board).find(
          (s) => s.name === Pkm.SUBSTITUTE && s.id === p.pokemon.id
        )
        if (!substitute) return
        if (p.pokemon.name === Pkm.PIKACHU) {
          p.pokemon = player.transformPokemon(p.pokemon, Pkm.PIKACHU_LIBRE)
        }
        p.pokemon.hp += [50, 100, 150][p.ticketLevel - 1] ?? 0
        p.pokemon.maxHP += [50, 100, 150][p.ticketLevel - 1] ?? 0
        p.pokemon.atk += [5, 10, 15][p.ticketLevel - 1] ?? 0
        p.pokemon.ap += [15, 30, 45][p.ticketLevel - 1] ?? 0
        p.pokemon.positionX = substitute.positionX
        p.pokemon.positionY = substitute.positionY
        player.board.delete(substitute.id)
        player.board.set(p.pokemon.id, p.pokemon)
        /* Set schemas needs to be reset to fix reactivity issues ; bug on Colyseus Schema ? */
        p.pokemon.types = new SetSchema<Synergy>(schemaValues(p.pokemon.types))
        p.pokemon.items = new SetSchema<Item>()
        equipItems(p.pokemon, schemaValues(substitute.items), player)
        substitute.items.clear()
        this.room.checkEvolutionsAfterPokemonAcquired(player.id)
        player.pokemonsTrainingInDojo.splice(
          player.pokemonsTrainingInDojo.indexOf(p),
          1
        )
      })
    }

    // Synergy effects on stage start
    player.synergies
      .getActiveSynergyTiers()
      .flatMap((synergyTier: EffectEnum) => SynergyEffects[synergyTier])
      .filter((p) => p instanceof OnStageStartEffect)
      .forEach((effect) => effect.apply({ player, room: this.room }))

    // Pokemon effects on stage start
    board.forEach((pokemon) => {
      // Passives updating every stage
      const passiveEffects =
        PassiveEffects[pokemon.passive]?.filter(
          (p) => p instanceof OnStageStartEffect
        ) ?? []
      passiveEffects.forEach((effect) =>
        effect.apply({ pokemon, player, room: this.room })
      )

      // Held item effects on stage start
      const itemEffects =
        schemaValues(pokemon.items)
          .flatMap((item) => ItemEffects[item])
          ?.filter((p) => p instanceof OnStageStartEffect) ?? []
      itemEffects.forEach((effect) =>
        effect.apply({ pokemon, player, room: this.room })
      )

      // Condition based evolutions on stage start
      if (pokemon.evolutionRule.type === EvolutionType.STACK) {
        EvolutionManager.tryEvolve(pokemon, player, {
          type: EvolutionType.STACK
        })
      }
      if (pokemon.evolutionRule.type === EvolutionType.STATE) {
        EvolutionManager.tryEvolve(pokemon, player, {
          type: EvolutionType.STATE,
          state: this.state
        })
      }
    })

    // Unholdable item effects on stage start
    player.items.forEach((item) => {
      const itemEffects =
        ItemEffects[item]?.filter((p) => p instanceof OnStageStartEffect) ?? []
      itemEffects.forEach((effect) => effect.apply({ player, room: this.room }))
    })
  }

  checkForLazyTeam() {
    // force move on board some units if room available
    this.state.players.forEach((player, key) => {
      if (player.isBot) return

      const teamSize = this.room.getTeamSize(player.board)
      const maxTeamSize = getMaxTeamSize(
        player.experienceManager.level,
        this.state.specialGameRule
      )
      if (teamSize < maxTeamSize) {
        const numberOfPokemonsToMove = maxTeamSize - teamSize
        for (let i = 0; i < numberOfPokemonsToMove; i++) {
          const pokemon = schemaValues(player.board)
            .filter((p) => isOnBench(p) && p.canBePlaced)
            .sort((a, b) => a.positionX - b.positionX)[0]
          if (pokemon) {
            const coordinates = getFirstAvailablePositionOnBoard(
              player.board,
              pokemon.hasSynergy(Synergy.DARK) && pokemon.range === 1
                ? 3
                : pokemon.range
            )

            if (coordinates) {
              const oldX = pokemon.positionX
              const oldY = pokemon.positionY
              pokemon.positionX = coordinates[0]
              pokemon.positionY = coordinates[1]
              onPokemonChangePosition({
                pokemon,
                newX: coordinates[0],
                newY: coordinates[1],
                oldX,
                oldY,
                player,
                state: this.state,
                room: this.room
              })
            }
          }
        }
        if (numberOfPokemonsToMove > 0) {
          player.updateSynergies()
          player.boardSize = this.room.getTeamSize(player.board)
        }
      }
    })
  }

  stopPickingPhase() {
    this.state.players.forEach((player) => {
      // auto pick choices if player did not choose in time
      const autoPickChoices: PlayerChoiceType[] = [
        "addPick",
        "item",
        "starter",
        "unique",
        "legendary"
      ]
      player.choices
        .filter((choice) => autoPickChoices.includes(choice.type))
        .forEach((choice) => {
          const randomPick = randomBetween(
            0,
            choice.pokemons.length > 0
              ? choice.pokemons.length - 1
              : choice.items.length - 1
          )
          this.room.pickChoice(player.id, choice.id, randomPick)
        })

      player.board.forEach((pokemon) => {
        if (pokemon.cook) {
          pokemon.cook.cookingProcess?.clear()
          delete pokemon.cook
        }
      })
    })
  }

  stopFightingPhase() {
    const isPVE = this.state.stageLevel in PVEStages

    this.state.simulations.forEach((simulation) => {
      if (!simulation.finished) {
        simulation.onFinish()
      }
    })

    if (this.state.gameMode === GameMode.DOUBLE_UP) {
      this.applyDoubleUpRoundDamage()
      this.syncTeamLife()
      this.room.rankPlayers()

      // Double Up: update trading platform cooldown
      this.state.players.forEach((player: Player) => {
        if (player.alive && player.tradeCooldown > 0) {
          player.tradeCooldown -= 1
        }
      })
    }

    // stop all simulations
    this.state.simulations.forEach((simulation) => {
      simulation.stop()
    })

    this.computeAchievements()
    this.checkDeath()
    const isGameFinished = this.checkEndGame()

    if (!isGameFinished) {
      this.state.stageLevel += 1
      this.room.setMetadata({
        ...this.room.metadata,
        stageLevel: this.state.stageLevel
      })
      this.computeIncome(isPVE, this.state.specialGameRule)
      this.state.players.forEach((player: Player) => {
        // catchables were drawn from the pool when they spawned
        player.wanderers.forEach((wanderer) => {
          if (wanderer.type === WandererType.CATCHABLE) {
            this.state.shop.releasePokemon(wanderer.pkm, player, this.state)
          }
        })
        player.wanderers.clear()
        if (player.alive) {
          // Fake bots XP bar
          if (player.isBot) {
            player.experienceManager.level = max(9)(
              Math.round(this.state.stageLevel / 2)
            )
          }

          // Give PVE rewards to players
          if (isPVE && player.history.at(-1)?.result === BattleResult.WIN) {
            while (player.pveRewards.length > 0) {
              const reward = player.pveRewards.pop()!
              player.items.push(reward)
            }

            if (player.pveRewardsPropositions.length > 0) {
              player.choices.push(
                new PlayerChoice({
                  type: "item",
                  items: schemaValues(player.pveRewardsPropositions)
                })
              )
              player.pveRewardsPropositions.clear()
            }
          }

          if (this.state.stageLevel > STAGE_ATLAS_UNLOCKED && !isPVE) {
            if (
              !(
                this.state.townEncounter === TownEncounters.DUSKNOIR &&
                this.state.stageLevel <= 24
              )
            ) {
              player.atlasManager.emera += 1
            }
          }
          if (
            player.atlasManager.unlockedNodes.has("grovyle") &&
            player.atlasManager.grovyleRewardStage === this.state.stageLevel
          ) {
            player.atlasManager.emera += 2
          }

          this.spawnBabyEggs(player, isPVE)

          // Update Pokémon that have special effects between stages
          player.board.forEach((pokemon, key) => {
            if (pokemon.evolutionRule?.type === EvolutionType.HATCH) {
              EvolutionManager.updateHatch(pokemon, player)
            }

            if (pokemon.action === PokemonActionState.TRAINING) {
              const { trainingAttack, trainingMaxHpPercent } =
                EffectConfigs.COACHING
              pokemon.addAttack(trainingAttack)
              pokemon.addMaxHP(
                Math.ceil(
                  (trainingMaxHpPercent / 100) * getPokemonData(pokemon.name).hp
                )
              )
              pokemon.action = PokemonActionState.IDLE
              if (pokemon.atk >= pokemon.baseAtk + 40) {
                player.titles.add(Title.BODYBUILDER)
              }
            }
          })

          // Refreshes effects (Tapu Terrains, or if player lost Psychic 6 after Unown diseappeared)
          player.updateSynergies()

          // Refreshes shop
          if (!player.isBot) {
            if (!player.shopLocked) {
              if (player.shop.every((p) => Unowns.includes(p))) {
                // player stayed on unown shop and did nothing, so we remove its free roll
                player.shopFreeRolls -= 1
              }

              this.state.shop.assignShop(player, false, this.state)
            } else {
              this.state.shop.refillShop(player, this.state)
              player.shopLocked = false
              player.unownReminiscences = 0
            }
          }
        }
      })
      // Update Bots after unown deletion so unown in bot boards are not deleted
      this.state.botManager.updateBots(this.room)
    }
  }

  applyDoubleUpRoundDamage() {
    this.state.simulations.forEach((sim) => {
      if (sim.isGhostBattle) return
      if (sim.redPlayerId === "pve") return

      const loserIsBlue = sim.winnerId === sim.redPlayerId
      const loserIsRed = sim.winnerId === sim.bluePlayerId
      if (!loserIsBlue && !loserIsRed) return // draw

      const losingPlayer = loserIsBlue ? sim.bluePlayer : sim.redPlayer
      const winningPlayer = loserIsBlue ? sim.redPlayer : sim.bluePlayer
      const winningTeam = loserIsBlue ? sim.redTeam : sim.blueTeam
      if (!losingPlayer?.alive) return

      const damage = this.room.computeRoundDamage(
        winningTeam,
        this.state.stageLevel,
        winningPlayer
      )
      losingPlayer.life -= damage
      losingPlayer.roundDamages.push(damage)
      if (damage > 0) {
        const client = this.room.clients.find(
          (c) => c.auth.uid === losingPlayer.id
        )
        client?.send(Transfer.PLAYER_DAMAGE, damage)
      }
    })
  }

  syncTeamLife() {
    const teams = new Map<string, Player[]>()
    this.state.players.forEach((p) => {
      if (!p.doubleUpTeamId || !p.alive) return
      if (!teams.has(p.doubleUpTeamId)) teams.set(p.doubleUpTeamId, [])
      teams.get(p.doubleUpTeamId)!.push(p)
    })
    teams.forEach((players) => {
      const minLife = Math.min(...players.map((p) => p.life))
      players.forEach((p) => {
        p.life = minLife
      })
    })
  }

  stopTownPhase() {
    this.room.miniGame.stop(this.room.state)
    this.state.players.forEach((player: Player) => {
      player.wanderers.clear()
      if (this.state.stageLevel === STAGE_ATLAS_UNLOCKED) {
        player.atlasManager.emera += 1 // only for the stage 20, gives the first emera when town phase ends and not fighting phase
      }
    })
  }

  initializeTownPhase() {
    this.state.phase = GamePhaseState.TOWN
    this.room.miniGame.initialize(this.state, this.room)

    const nbPlayersAlive = schemaValues(this.state.players).filter(
      (p) => p.alive
    ).length

    let minigamePhaseDuration = ITEM_CAROUSEL_BASE_DURATION
    if (PortalCarouselStages.includes(this.state.stageLevel)) {
      minigamePhaseDuration = PORTAL_CAROUSEL_BASE_DURATION
    } else if (this.state.stageLevel !== ItemCarouselStages[0]) {
      minigamePhaseDuration += nbPlayersAlive * 2000
    }
    if (this.state.townEncounter != null) {
      minigamePhaseDuration += 5000
    }
    this.state.time = minigamePhaseDuration

    this.state.players.forEach((player: Player) => {
      if (player.alive) {
        const itemsToSell = player.items.filter((item) =>
          isIn(ItemsSoldAtTown, item)
        )
        let totalMoneyGained = 0
        itemsToSell.forEach((item) => {
          player.money += ItemSellPricesAtTown[item] ?? 0
          totalMoneyGained += ItemSellPricesAtTown[item] ?? 0
          removeFromArray<Item>(player.items, item)
        })
        if (totalMoneyGained > 0) {
          const client = this.room.clients.find(
            (cli) => cli.auth.uid === player.id
          )
          client?.send(Transfer.PLAYER_INCOME, totalMoneyGained)
        }
      }
    })
  }

  initializeFightingPhase() {
    this.state.simulations.clear()
    this.state.phase = GamePhaseState.FIGHT
    this.state.time = FIGHTING_PHASE_DURATION
    this.state.roundTime = Math.round(this.state.time / 1000)
    updateLobby(this.room)

    this.state.players.forEach((player: Player) => {
      if (player.alive) {
        player.registerPlayedPokemons()
      }
    })

    const pveStage = PVEStages[this.state.stageLevel]
    if (pveStage) {
      this.state.players.forEach((player: Player) => {
        if (player.alive) {
          player.opponentId = "pve"
          player.opponentName = pveStage.name
          player.opponentAvatar = getAvatarString(
            PkmIndex[pveStage.avatar],
            this.state.shinyEncounter,
            pveStage.emotion
          )
          player.opponentTitle = "WILD"
          player.team = Team.BLUE_TEAM

          const rewards =
            pveStage.getRewards?.(player, this.state.shinyEncounter) ??
            ([] as Item[])
          resetArraySchema(player.pveRewards, rewards)

          const rewardsPropositions =
            pveStage.getRewardsPropositions?.(
              player,
              this.state.shinyEncounter
            ) ?? ([] as Item[])

          resetArraySchema(player.pveRewardsPropositions, rewardsPropositions)

          const pveBoard = PokemonFactory.makePveBoard(
            pveStage,
            this.state.shinyEncounter,
            this.state.townEncounter === TownEncounters.MAROWAK ||
              player.atlasManager.unlockedNodes.has("marowak")
          )
          const weather = getWeather(player, null, pveBoard)
          const simulation = new Simulation(
            crypto.randomUUID(),
            this.room,
            player,
            { id: "pve", board: pveBoard },
            this.state.stageLevel,
            weather
          )
          player.simulationId = simulation.id
          this.state.simulations.set(simulation.id, simulation)
          simulation.start()
        }
      })
    } else {
      const matchups =
        this.state.gameMode === GameMode.DOUBLE_UP
          ? selectDoubleUpMatchups(this.state)
          : selectMatchups(this.state)
      this.state.simulationPaused = true // 2 seconds pause for portal transition animation

      matchups.forEach((matchup) => {
        const { bluePlayer, redPlayer, ghost } = matchup
        const weather = getWeather(
          bluePlayer,
          redPlayer,
          redPlayer.board,
          ghost
        )
        const simulationId = crypto.randomUUID()

        bluePlayer.simulationId = simulationId
        bluePlayer.team = Team.BLUE_TEAM
        bluePlayer.opponents.set(
          redPlayer.id,
          (bluePlayer.opponents.get(redPlayer.id) ?? 0) + 1
        )
        bluePlayer.opponentId = redPlayer.id
        bluePlayer.opponentName = matchup.ghost
          ? `Ghost of ${redPlayer.name}`
          : redPlayer.name
        bluePlayer.opponentAvatar = redPlayer.avatar
        bluePlayer.opponentTitle = redPlayer.title ?? ""

        if (!matchup.ghost) {
          redPlayer.simulationId = simulationId
          redPlayer.team = Team.RED_TEAM
          redPlayer.opponents.set(
            bluePlayer.id,
            (redPlayer.opponents.get(bluePlayer.id) ?? 0) + 1
          )
          redPlayer.opponentId = bluePlayer.id
          redPlayer.opponentName = bluePlayer.name
          redPlayer.opponentAvatar = bluePlayer.avatar
          redPlayer.opponentTitle = bluePlayer.title ?? ""
        }

        const simulation = new Simulation(
          simulationId,
          this.room,
          bluePlayer,
          redPlayer,
          this.state.stageLevel,
          weather,
          matchup.ghost
        )

        this.state.simulations.set(simulation.id, simulation)
        setTimeout(() => {
          this.state.simulationPaused = false
          simulation.start()
        }, 2500) // 2 seconds for portal transition animation, 500 ms for latency
      })
    }

    if (this.state.specialGameRule === SpecialGameRule.UNOWN_SPELL) {
      this.state.simulations.forEach((simulation) => {
        const unown = pickRandomIn(UnownsForScribble)
        ;[simulation.bluePlayer, simulation.redPlayer].forEach((player) => {
          if (
            !player ||
            (simulation.isGhostBattle && player === simulation.redPlayer)
          )
            return
          const wanderer = player.spawnWanderingPokemon({
            pkm: unown,
            shiny: false,
            type: WandererType.UNOWN_SPELL,
            behavior: WandererBehavior.SPECTATE
          })
          this.clock.setTimeout(() => {
            player.wanderers.delete(wanderer.id)
            if (simulation.finished) return
            const caster = new PokemonEntity(
              PokemonFactory.createPokemonFromName(unown),
              9,
              2,
              player.team,
              simulation
            )
            castAbility(
              AbilityStrategies[caster.skill],
              caster,
              simulation.board,
              null,
              false
            )
          }, 10000)
        })
      })
    }
  }

  spawnWanderingPokemons() {
    const isPVE = this.state.stageLevel in PVEStages

    this.state.players.forEach((player: Player) => {
      if (player.alive && !player.isBot) {
        const client = this.room.clients.find(
          (cli) => cli.auth.uid === player.id
        )
        if (!client) return

        if (chance(UNOWN_ENCOUNTER_CHANCE)) {
          player.spawnWanderingPokemon({
            pkm: pickRandomIn(Unowns),
            shiny: chance(SHINY_UNOWN_ENCOUNTER_CHANCE),
            type: WandererType.UNOWN,
            behavior: WandererBehavior.RUN_THROUGH,
            delay: Math.round((5 + 15 * Math.random()) * 1000)
          })
        }

        if (this.state.outlawStage != null) {
          if (this.state.stageLevel === this.state.outlawStage) {
            player.spawnWanderingPokemon({
              pkm: Pkm.DROWZEE,
              shiny: false,
              type: WandererType.OUTLAW,
              behavior: WandererBehavior.RUN_THROUGH,
              delay: Math.round((5 + 15 * Math.random()) * 1000)
            })
          } else if (this.state.stageLevel < this.state.outlawStage) {
            const magnezoneChance = chance(this.state.stageLevel * 0.04)
            if (magnezoneChance) {
              player.spawnWanderingPokemon({
                pkm: Pkm.MAGNEZONE,
                shiny: false,
                type: WandererType.DIALOG,
                behavior: WandererBehavior.RUN_THROUGH,
                delay: Math.round((5 + 15 * Math.random()) * 1000)
              })
            } else {
              for (let i = 0; i < randomBetween(1, 3); i++) {
                player.spawnWanderingPokemon({
                  pkm: Pkm.MAGNEMITE,
                  shiny: false,
                  type: WandererType.DIALOG,
                  behavior: WandererBehavior.RUN_THROUGH,
                  delay: Math.round((5 + 15 * Math.random()) * 1000)
                })
              }
            }
          } else if (this.state.stageLevel > this.state.outlawStage) {
            removeFromArray(player.items, Item.WANTED_NOTICE)
          }
        }

        if (
          isPVE &&
          this.state.specialGameRule === SpecialGameRule.GOTTA_CATCH_EM_ALL
        ) {
          const nbPokemonsToSpawn = Math.ceil(this.state.stageLevel / 2)
          for (let i = 0; i < nbPokemonsToSpawn; i++) {
            const pkm = this.state.shop.pickPokemon(
              player,
              this.state,
              -1,
              true
            )
            player.spawnWanderingPokemon({
              pkm,
              type: WandererType.CATCHABLE,
              behavior: WandererBehavior.RUN_THROUGH,
              delay: 4000 + i * 400
            })
          }
        }
      }
    })
  }

  spawnBabyEggs(player: Player, isPVE: boolean) {
    const hasBabyActive =
      player.effects.has(EffectEnum.HATCHER) ||
      player.effects.has(EffectEnum.BREEDER) ||
      player.effects.has(EffectEnum.GOLDEN_EGGS)
    const hasLostLastBattle =
      player.history.at(-1)?.result === BattleResult.DEFEAT
    let nbEggsFound = 0
    let goldenEggFound = false

    if (hasLostLastBattle && hasBabyActive) {
      const EGG_CHANCE = EffectConfigs.HATCHER.eggChance.value / 100
      const GOLDEN_EGG_CHANCE =
        EffectConfigs.GOLDEN_EGGS.goldenEggChance.value / 100
      const playerEggChanceStacked = player.eggChance
      const playerGoldenEggChanceStacked = player.goldenEggChance
      const babies = schemaValues(player.board).filter(
        (p) => !isOnBench(p) && p.hasSynergy(Synergy.BABY)
      )

      for (const baby of babies) {
        if (
          player.effects.has(EffectEnum.GOLDEN_EGGS) &&
          chance(GOLDEN_EGG_CHANCE, baby)
        ) {
          nbEggsFound++
          goldenEggFound = true
        } else if (chance(EGG_CHANCE, baby)) {
          nbEggsFound++
        }
        if (player.effects.has(EffectEnum.GOLDEN_EGGS) && !goldenEggFound) {
          player.goldenEggChance += max(0.1)(
            GOLDEN_EGG_CHANCE ** (1 - baby.luck / 200)
          )
        } else if (
          player.effects.has(EffectEnum.HATCHER) &&
          nbEggsFound === 0
        ) {
          player.eggChance += max(0.2)(EGG_CHANCE ** (1 - baby.luck / 100))
        }
      }

      // Second chance with chance stacked after lose streaks
      if (
        nbEggsFound === 0 &&
        (player.effects.has(EffectEnum.BREEDER) ||
          player.effects.has(EffectEnum.GOLDEN_EGGS) ||
          chance(playerEggChanceStacked))
      ) {
        nbEggsFound = 1 // baby >= 5 guarantees at least 1 egg after a defeat
      }
      if (
        goldenEggFound === false &&
        player.effects.has(EffectEnum.GOLDEN_EGGS) &&
        chance(playerGoldenEggChanceStacked)
      ) {
        goldenEggFound = true
      }
    } else if (!isPVE) {
      // winning a PvP fight resets the stacked egg chance
      player.eggChance = 0
      player.goldenEggChance = 0
    }

    if (
      this.state.specialGameRule === SpecialGameRule.OMELETTE_COOK &&
      [2, 3, 4].includes(this.state.stageLevel)
    ) {
      nbEggsFound = 1
    }

    for (let i = 0; i < nbEggsFound; i++) {
      if (getFreeSpaceOnBench(player.board) === 0) continue
      const isGoldenEgg = goldenEggFound && i === 0
      giveRandomEgg(player, isGoldenEgg)
      if (player.effects.has(EffectEnum.HATCHER)) {
        player.eggChance = 0 // getting an egg resets the stacked egg chance
      }
      if (player.effects.has(EffectEnum.GOLDEN_EGGS) && isGoldenEgg) {
        player.goldenEggChance = 0 // getting a golden egg resets the stacked egg chance
      }
    }
  }
}

export class OnOverwriteBoardCommand extends Command<GameRoom> {
  execute({
    playerId,
    board
  }: {
    playerId: string
    board: IDetailledPokemon[]
  }) {
    const player = this.room.state.players.get(playerId)
    if (!player || player.role !== Role.ADMIN) return
    overwriteBoard(player, board, this.room)
  }
}

function overwriteBoard(
  player: Player,
  board: IDetailledPokemon[],
  room: GameRoom
) {
  player.board.clear()
  board.forEach((p) => {
    const pokemon = PokemonFactory.createPokemonFromName(p.name, p)
    pokemon.positionX = p.x
    pokemon.positionY = p.y
    equipItems(pokemon, p.items, player)
    player.board.set(pokemon.id, pokemon)
    pokemon.onAcquired(player)
  })
  player.updateSynergies()
  player.boardSize = room.getTeamSize(player.board)
}

// dev mode scenario builder: skip straight to a fight between two given boards
export class OnStartScenarioCommand extends OnUpdatePhaseCommand {
  execute() {
    const { blue, red } = this.room.scenario!
    this.state.players.forEach((player) => {
      overwriteBoard(player, player.isBot ? red : blue, this.room)
    })
    this.state.stageLevel = 5 // first PVP stage after the opening PVE ones
    this.initializeFightingPhase()
  }
}

export class OnDevCommand extends Command<GameRoom> {
  execute(msg: { action: string }) {
    if (msg.action === "skipStage") {
      this.room.state.time = 0
    }
  }
}

export function onPokemonChangePosition({
  pokemon,
  newX,
  newY,
  player,
  oldX,
  oldY,
  state,
  room,
  doNotRemoveItems = false
}: {
  pokemon: Pokemon
  newX: number
  newY: number
  player: Player
  oldX: number
  oldY: number
  state: GameState
  room: GameRoom
  doNotRemoveItems?: boolean
}) {
  // called after manually changing position of the pokemon on board

  if (newY === 0 && !doNotRemoveItems) {
    const itemsToRemove = schemaValues(pokemon.items).filter((item) => {
      return (
        isIn(RemovableItems, item) ||
        (state?.specialGameRule === SpecialGameRule.SLAMINGO &&
          item !== Item.RARE_CANDY)
      )
    })
    player.items.push(...itemsToRemove)
    unequipItems(pokemon, itemsToRemove, player)

    if (
      pokemon.items.has(Item.Z_RING) &&
      pokemon.tm === Ability.KNOWLEDGE_IS_POWER
    ) {
      pokemon.skill = Ability.KNOWLEDGE_IS_POWER
    }

    if (pokemon.tm !== Ability.DEFAULT && TMPerAbility.has(pokemon.tm)) {
      player.items.push(TMPerAbility.get(pokemon.tm)!)
      pokemon.tm = Ability.DEFAULT
      pokemon.skill = pokemon.baseSkill
      pokemon.maxPP = pokemon.baseMaxPP
    }
  }

  if (pokemon.passive !== Passive.NONE) {
    const hasLight = player.synergies.hasSynergyActive(Synergy.LIGHT)
    const inSpotlight =
      hasLight && newX === player.lightX && newY === player.lightY

    PassiveEffects[pokemon.passive]?.forEach((effect) => {
      if (effect instanceof OnChangePositionEffect) {
        effect.apply({
          pokemon,
          player,
          state,
          room,
          oldX,
          oldY,
          newX,
          newY
        })
      }

      if (effect instanceof OnSpotlightChangeEffect) {
        effect.apply({
          pokemon,
          player,
          inSpotlight
        })
      }
    })
  }

  if (pokemon.name === Pkm.MANTYKE || pokemon.name === Pkm.REMORAID) {
    // can't be done as an OnChangePositionEffect because of circular dependency with evolution manager, so we do it here manually
    for (const pokemon of player.board.values()) {
      if (pokemon.name === Pkm.MANTYKE) {
        EvolutionManager.tryEvolve(pokemon, player, {
          type: EvolutionType.PLACEMENT,
          board: player.board
        })
      }
    }
  }

  if (
    (player.doubleUpPartnerId && newY === 0 && newX === BOARD_WIDTH - 1) ||
    (oldY === 0 && oldX === BOARD_WIDTH - 1)
  ) {
    //cancel trade
    player.tradeStatus = TradeStatus.PENDING
    const partner = state.players.get(player.doubleUpPartnerId)
    if (partner) {
      partner.tradeStatus = TradeStatus.PENDING
    }
  }
}

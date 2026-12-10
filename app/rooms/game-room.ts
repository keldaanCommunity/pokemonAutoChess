import { Dispatcher } from "@colyseus/command"
import type { MapSchema, StateView } from "@colyseus/schema"
import { type Client, CloseCode, Room } from "colyseus"
import { getAuth } from "firebase-admin/auth"
import {
  ALLOWED_GAME_RECONNECTION_TIME,
  BOARD_WIDTH,
  ExpPlace,
  getCurrentGameEvent,
  MAX_LOADING_TIME,
  MAX_SIMULATION_DELTA_TIME,
  MinStageForGameToCount,
  PokepalsPointsPerRank,
  RAINBOW_PEAK_MAX_EVENT_POINTS,
  THEME_BY_TITLE,
  TITLES_UNLOCKING_THEMES,
  VICTORY_ROAD_MAX_EVENT_POINTS,
  VictoryRoadPointsPerRank
} from "../config"
import { type AtlasNodeId, STAGE_ATLAS_UNLOCKED } from "../config/game/atlas"
import { GADGETS } from "../config/game/gadgets"
import { unequipItems } from "../core/effects/items"
import { computeElo } from "../core/elo"
import { updatePlayerExpeditionsAfterGame } from "../core/events/expeditions"
import {
  getRainbowPeakTargetSynergy,
  isRainbowPeakObjectiveComplete
} from "../core/events/rainbow-peak"
import { EvolutionManager } from "../core/evolution-logic/evolution-manager"
import { MiniGame } from "../core/mini-game"
import {
  clearPendingGame,
  clearPendingGamesOnRoomDispose,
  getPendingGame,
  givePlayerTimeout,
  setPendingGame
} from "../core/pending-game-manager"
import type { PokemonEntity } from "../core/pokemon-entity"
import { canBeTraded, computeTradeCooldown } from "../core/trade-logic"
import type { IGameUser } from "../models/colyseus-models/game-user"
import Player from "../models/colyseus-models/player"
import type { Pokemon } from "../models/colyseus-models/pokemon"
import { BotV2 } from "../models/mongo-models/bot-v2"
import DetailledStatistic from "../models/mongo-models/detailled-statistic-v2"
import UserMetadata, {
  getPlayedPokemonIndexes,
  giveUserExp,
  toPlayerCollection
} from "../models/mongo-models/user-metadata"
import PokemonFactory from "../models/pokemon-factory"
import {
  getAdditionalsTier1,
  getPokemonData,
  PRECOMPUTED_REGIONAL_MONS
} from "../models/precomputed/precomputed-pokemon-data"
import { PRECOMPUTED_POKEMONS_PER_RARITY } from "../models/precomputed/precomputed-rarity"
import {
  updatePlayerCollectorTitle,
  updatePlayerTitlesAfterGame
} from "../models/titles"
import { openGift } from "../services/gift-shop"
import { fetchEventLeaderboard } from "../services/leaderboard"
import { notificationsService } from "../services/notifications"
import {
  type IDragDropCombineMessage,
  type IDragDropItemMessage,
  type IDragDropMessage,
  type IGameHistoryPokemonRecord,
  type IGameHistorySimplePlayer,
  type IGameMetadata,
  type IPokemon,
  type ISimplePlayer,
  Role,
  SynergyGems,
  SynergyGivenByGem,
  Title,
  Transfer
} from "../types"
import { EvolutionType } from "../types/EvolutionRules"
import { CloseCodes } from "../types/enum/CloseCodes"
import type { DungeonPMDO } from "../types/enum/Dungeon"
import type { EloRank } from "../types/enum/EloRank"
import { GameMode, PokemonActionState, Rarity } from "../types/enum/Game"
import {
  AtlasItems,
  type Gift,
  Gifts,
  Item,
  RemovableItems,
  UnholdableItemsToSaveForStats,
  Wands,
  ZCrystals
} from "../types/enum/Item"
import { Passive } from "../types/enum/Passive"
import {
  Eeveelutions,
  Pkm,
  PkmIndex,
  PkmRegionalVariants,
  pkmsFromProposition
} from "../types/enum/Pokemon"
import { SpecialGameRule } from "../types/enum/SpecialGameRule"
import type { Synergy } from "../types/enum/Synergy"
import { TownEncounters } from "../types/enum/TownEncounter"
import { TradeStatus } from "../types/enum/TradeStatus"
import { WandererBehavior, WandererType } from "../types/enum/Wanderer"
import { GameEvent } from "../types/events"
import type { IDetailledPokemon } from "../types/interfaces/IDetailledPokemon"
import type {
  IPokemonCollectionItemForPlayer,
  IUserMetadataForPlayer
} from "../types/interfaces/UserMetadata"
import { isIn, removeFromArray } from "../utils/array"
import { getAvatarString } from "../utils/avatar"
import {
  getFirstAvailablePositionInBench,
  getFreeSpaceOnBench
} from "../utils/board"
import { isValidDate } from "../utils/date"
import { formatMinMaxRanks, getRank } from "../utils/elo"
import { logger } from "../utils/logger"
import { clamp, min } from "../utils/number"
import { pickRandomIn, shuffleArray } from "../utils/random"
import { schemaValues } from "../utils/schemas"
import {
  OnBuyPokemonCommand,
  OnDevCommand,
  OnDragDropCombineCommand,
  OnDragDropItemCommand,
  OnDragDropPokemonCommand,
  OnJoinCommand,
  OnLevelUpCommand,
  OnLockCommand,
  OnOverwriteBoardCommand,
  OnPickBerryCommand,
  OnPokemonCatchCommand,
  OnRemoveFromShopCommand,
  OnSellPokemonCommand,
  OnShopRerollCommand,
  OnSpectateCommand,
  OnStartScenarioCommand,
  OnSwitchBenchAndBoardCommand,
  OnUpdateCommand,
  OnUpdatePhaseCommand,
  OnUseItemCommand
} from "./commands/game-commands"
import GameState from "./states/game-state"

type Scenario = Record<"blue" | "red", IDetailledPokemon[]> & {
  maps: Record<"blue" | "red", DungeonPMDO>
}

export default class GameRoom extends Room<{ state: GameState }> {
  dispatcher: Dispatcher<this>
  additionalUncommonPool: Array<Pkm>
  additionalRarePool: Array<Pkm>
  additionalEpicPool: Array<Pkm>
  miniGame: MiniGame
  scenario?: Scenario // dev mode only
  views = new Map<string, StateView>() // views bound to the state, by sessionId
  private pendingGivingInProgress = new Set<string>()
  private readonly onRoomDeleted = (roomId: string) => {
    // IMPORTANT: arrow function so that passing it to presence.subscribe does not lose the context
    if (this.roomId === roomId) {
      this.disconnect(CloseCodes.ROOM_DELETED)
    }
  }

  constructor() {
    super()
    this.dispatcher = new Dispatcher(this)
    this.additionalUncommonPool = [] as Pkm[]
    this.additionalRarePool = [] as Pkm[]
    this.additionalEpicPool = [] as Pkm[]
    this.miniGame = new MiniGame(this)
  }

  messages = {
    surrender: (client: Client) => {
      const player = this.state.players.get(client.auth?.uid)
      if (!player || !this.isPlaying(player)) return false
      this.eliminatePlayer(player, "SURRENDER")
      return true
    }
  }

  // When room is initialized
  async onCreate({
    users,
    preparationId,
    name,
    ownerName,
    noElo,
    gameMode,
    specialGameRule,
    minRank,
    maxRank,
    tournamentId,
    bracketId,
    scenario
  }: {
    users: Record<string, IGameUser>
    preparationId: string
    name: string
    ownerName: string
    noElo: boolean
    gameMode: GameMode
    specialGameRule: SpecialGameRule | null
    minRank: EloRank | null
    maxRank: EloRank | null
    tournamentId: string | null
    bracketId: string | null
    scenario?: Scenario
  }) {
    logger.info("Create Game ", this.roomId)
    // clients choose these options, so never honor a scenario outside dev mode
    if (process.env.MODE === "dev") this.scenario = scenario

    this.presence.subscribe("room-deleted", this.onRoomDeleted)

    if (gameMode === GameMode.RANKED) {
      // add the elo range in the game room name
      // see https://discord.com/channels/737230355039387749/1019939174691905556/threads/1404518859184013422
      name = `${formatMinMaxRanks(minRank, maxRank)} ${name}`
    }

    if (gameMode === GameMode.RANKED || gameMode === GameMode.TOURNAMENT) {
      this.autoDispose = false // prevent a tournament game to be removed before registering the brackets results
    }

    if (gameMode === GameMode.DOUBLE_UP) {
      noElo = true
    }

    this.setMetadata(<IGameMetadata>{
      ...this.metadata,
      name,
      ownerName,
      gameMode,
      playerIds: Object.keys(users).filter((id) => users[id].isBot === false),
      playersInfo: Object.keys(users).map(
        (u) => `${users[u].name} [${users[u].elo}]`
      ),
      stageLevel: 0,
      type: "game",
      tournamentId,
      bracketId
    })

    // logger.debug(options);
    this.state = new GameState(
      preparationId,
      name,
      noElo,
      gameMode,
      minRank,
      maxRank,
      specialGameRule
    )
    this.miniGame.create(
      this.state.avatars,
      this.state.floatingItems,
      this.state.portals,
      this.state.symbols
    )

    this.additionalUncommonPool = getAdditionalsTier1(
      PRECOMPUTED_POKEMONS_PER_RARITY.UNCOMMON
    )
    this.additionalRarePool = getAdditionalsTier1(
      PRECOMPUTED_POKEMONS_PER_RARITY.RARE
    )
    this.additionalEpicPool = getAdditionalsTier1(
      PRECOMPUTED_POKEMONS_PER_RARITY.EPIC
    )

    if (this.state.specialGameRule !== SpecialGameRule.EVERYONE_IS_HERE) {
      /* based on the season, we remove the Deerling seasonal forms to only keep the current season's form */
      // Determine season based on precise date, not just month
      const now = new Date()
      const year = now.getFullYear()
      const date = new Date(year, now.getMonth(), now.getDate())

      // seasons (Northern Hemisphere)
      // Spring: Mar 20 - June 21
      // Summer: Jun 22 - Sep 22
      // Autumn: Sep 23 - Dec 20
      // Winter: Dec 21 - Mar 19

      let season: "spring" | "summer" | "autumn" | "winter"
      const springStart = new Date(year, 2, 20) // Mar 20
      const summerStart = new Date(year, 5, 22) // Jun 22
      const autumnStart = new Date(year, 8, 23) // Sep 23
      const winterStart = new Date(year, 11, 21) // Dec 21

      if (date >= springStart && date < summerStart) {
        season = "spring"
      } else if (date >= summerStart && date < autumnStart) {
        season = "summer"
      } else if (date >= autumnStart && date < winterStart) {
        season = "autumn"
      } else {
        season = "winter"
      }

      // Remove all Deerling forms except the current season's
      this.additionalRarePool = this.additionalRarePool.filter((p) => {
        if (
          (p === Pkm.DEERLING_SPRING && season !== "spring") ||
          (p === Pkm.DEERLING_SUMMER && season !== "summer") ||
          (p === Pkm.DEERLING_AUTUMN && season !== "autumn") ||
          (p === Pkm.DEERLING_WINTER && season !== "winter")
        ) {
          return false
        }
        return true
      })
    }

    shuffleArray(this.additionalUncommonPool)
    shuffleArray(this.additionalRarePool)
    shuffleArray(this.additionalEpicPool)

    if (this.state.specialGameRule === SpecialGameRule.EVERYONE_IS_HERE) {
      this.additionalUncommonPool.forEach((p) => {
        this.state.shop.addAdditionalPokemon(p, this.state)
      })
      this.additionalRarePool.forEach((p) => {
        this.state.shop.addAdditionalPokemon(p, this.state)
      })
      this.additionalEpicPool.forEach((p) => {
        this.state.shop.addAdditionalPokemon(p, this.state)
      })
    }

    await Promise.all(
      Object.keys(users).map(async (uid) => {
        const user = users[uid]
        //logger.debug(`init player`, user)
        if (user.isBot) {
          const player = new Player(
            user.uid,
            user.name,
            user.elo,
            user.games + 1, // already counting this new game
            user.avatar,
            true,
            this.state.players.size + 1,
            new Map<string, IPokemonCollectionItemForPlayer>(),
            "",
            Role.BOT,
            this.state
          )
          this.state.players.set(user.uid, player)
          // a scenario opponent keeps the board it was given
          if (!this.scenario) this.state.botManager.addBot(player, this)
          player.doubleUpPartnerId = user.doubleUpPartnerId ?? ""
          player.doubleUpTeamId = user.doubleUpTeamId ?? ""
        } else {
          const leanUser = await UserMetadata.findOne({ uid })
            .select({
              // Player only needs each entry's selectedEmotion/selectedShiny and the
              // avatar entry's unlocked mask, so drop the rest of the collection
              "pokemonCollection.dust": 0,
              "pokemonCollection.id": 0,
              "pokemonCollection.played": 0,
              "pokemonCollection._id": 0,
              eventData: 0,
              titles: 0
            })
            .lean<IUserMetadataForPlayer>()
          const user = leanUser
            ? { ...leanUser, pokemonCollection: toPlayerCollection(leanUser) }
            : null
          if (user) {
            // init player
            const player = new Player(
              user.uid,
              user.displayName,
              user.elo,
              user.games + 1, // already counting this new game
              user.avatar,
              false,
              this.state.players.size + 1,
              user.pokemonCollection,
              user.title,
              user.role,
              this.state
            )

            this.state.players.set(user.uid, player)
            this.state.shop.assignShop(player, false, this.state)
            player.doubleUpPartnerId = users[uid].doubleUpPartnerId ?? ""
            player.doubleUpTeamId = users[uid].doubleUpTeamId ?? ""

            if (
              this.state.specialGameRule === SpecialGameRule.EVERYONE_IS_HERE
            ) {
              PRECOMPUTED_REGIONAL_MONS.forEach((p) => {
                if (getPokemonData(p).stars === 1) {
                  this.state.shop.addRegionalPokemon(p, player)
                }
              })
            }
          }
        }
      })
    )

    // set before clients load, so that they preload the right maps
    if (this.scenario) {
      const { maps } = this.scenario
      this.state.players.forEach((player) => {
        player.map = player.isBot ? maps.red : maps.blue
        player.regions.push(player.map)
        player.updateRegionalPool(this.state, true)
      })
    }

    this.clock.setTimeout(() => {
      if (this.state.gameLoaded) return // already started
      this.broadcast(Transfer.LOADING_COMPLETE)
      this.state.players.forEach((player) => {
        clearPendingGame(this.presence, player.id)
      })
      this.startGame()
    }, MAX_LOADING_TIME) // maximum 3 minutes of loading game, game will start no matter what after that

    this.onMessage(Transfer.SHOP, (client, message) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnBuyPokemonCommand(), {
            playerId: client.auth.uid,
            index: message.id
          })
          clearPendingGame(this.presence, client.auth.uid) // tryfix for reconnection leading to eject bug
        } catch (error) {
          logger.error("shop error", message, error)
        }
      }
    })

    this.onMessage(Transfer.REMOVE_FROM_SHOP, (client, index) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnRemoveFromShopCommand(), {
            playerId: client.auth.uid,
            index
          })
        } catch (error) {
          logger.error("remove from shop error", index, error)
        }
      }
    })

    this.onMessage(
      Transfer.CHOICE,
      (client, message: { choiceId: string; choiceIndex: number }) => {
        if (!this.state.gameFinished && client.auth) {
          try {
            this.pickChoice(
              client.auth.uid,
              message.choiceId,
              message.choiceIndex
            )
          } catch (error) {
            logger.error(error)
          }
        }
      }
    )

    this.onMessage(
      Transfer.ATLAS_NODE,
      (client, message: { nodeId: AtlasNodeId }) => {
        if (
          !this.state.gameFinished &&
          client.auth &&
          this.state.stageLevel >= STAGE_ATLAS_UNLOCKED
        ) {
          const player = this.state.players.get(client.auth.uid)
          if (player) {
            try {
              player.atlasManager.unlockNode(message.nodeId, player, this)
            } catch (error) {
              logger.error(error)
            }
          }
        }
      }
    )

    this.onMessage(Transfer.DRAG_DROP, (client, message: IDragDropMessage) => {
      if (!this.state.gameFinished) {
        try {
          this.dispatcher.dispatch(new OnDragDropPokemonCommand(), {
            client: client,
            detail: message
          })
          clearPendingGame(this.presence, client.auth.uid) // tryfix for reconnection leading to eject bug
        } catch (error) {
          const errorInformation = {
            updateBoard: true,
            updateItems: true
          }
          client.send(Transfer.DRAG_DROP_CANCEL, errorInformation)
          logger.error("drag drop error", error)
        }
      }
    })

    this.onMessage(
      Transfer.DRAG_DROP_ITEM,
      (client, message: IDragDropItemMessage) => {
        if (!this.state.gameFinished) {
          try {
            this.dispatcher.dispatch(new OnDragDropItemCommand(), {
              client: client,
              detail: message
            })
          } catch (error) {
            const errorInformation = {
              updateBoard: true,
              updateItems: true
            }
            client.send(Transfer.DRAG_DROP_CANCEL, errorInformation)
            logger.error("drag drop error", error)
          }
        }
      }
    )

    this.onMessage(
      Transfer.DRAG_DROP_COMBINE,
      (client, message: IDragDropCombineMessage) => {
        if (!this.state.gameFinished) {
          try {
            this.dispatcher.dispatch(new OnDragDropCombineCommand(), {
              client: client,
              detail: message
            })
          } catch (error) {
            const errorInformation = {
              updateBoard: true,
              updateItems: true
            }
            client.send(Transfer.DRAG_DROP_CANCEL, errorInformation)
            logger.error("drag drop error", error)
          }
        }
      }
    )

    this.onMessage(
      Transfer.VECTOR,
      (client, message: { x: number; y: number }) => {
        try {
          if (client.auth) {
            this.miniGame.applyVector(client.auth.uid, message.x, message.y)
          }
        } catch (error) {
          logger.error(error)
        }
      }
    )

    this.onMessage(Transfer.SELL_POKEMON, (client, pokemonId: string) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnSellPokemonCommand(), {
            client,
            pokemonId
          })
        } catch (error) {
          logger.error("sell drop error", pokemonId)
        }
      }
    })

    this.onMessage(Transfer.USE_ITEM, (client, item: Item) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnUseItemCommand(), {
            client,
            item
          })
        } catch (error) {
          logger.error("use item drop error", item)
        }
      }
    })

    this.onMessage(Transfer.REFRESH, (client, message) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnShopRerollCommand(), client.auth.uid)
        } catch (error) {
          logger.error("refresh error", message)
        }
      }
    })

    this.onMessage(Transfer.LOCK, (client, message) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnLockCommand(), client.auth.uid)
        } catch (error) {
          logger.error("lock error", message)
        }
      }
    })

    this.onMessage(
      Transfer.SWITCH_BENCH_AND_BOARD,
      (client, pokemonId: string) => {
        if (!this.state.gameFinished && client.auth) {
          try {
            this.dispatcher.dispatch(new OnSwitchBenchAndBoardCommand(), {
              client,
              pokemonId
            })
          } catch (error) {
            logger.error("sell drop error", pokemonId)
          }
        }
      }
    )

    this.onMessage(Transfer.SPECTATE, (client, spectatedPlayerId: string) => {
      if (client.auth) {
        try {
          if (!client.userData) client.userData = {}
          client.userData.spectatedPlayerId = spectatedPlayerId
          this.dispatcher.dispatch(new OnSpectateCommand(), {
            id: client.auth.uid,
            spectatedPlayerId
          })
        } catch (error) {
          logger.error("spectate error", client.auth.uid, spectatedPlayerId)
        }
      }
    })

    this.onMessage(Transfer.LEVEL_UP, (client, message) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnLevelUpCommand(), client.auth.uid)
        } catch (error) {
          logger.error("level up error", message)
        }
      }
    })

    this.onMessage(Transfer.SHOW_EMOTE, (client: Client, message?: string) => {
      if (client.auth) {
        this.broadcast(Transfer.SHOW_EMOTE, {
          id: client.auth.uid,
          emote: message
        })
      }
    })

    this.onMessage(
      Transfer.WANDERER_CLICKED,
      async (client, msg: { id: string }) => {
        if (client.auth) {
          try {
            this.dispatcher.dispatch(new OnPokemonCatchCommand(), {
              client,
              playerId: client.auth.uid,
              id: msg.id
            })
          } catch (e) {
            logger.error("catch wandering error", e)
          }
        }
      }
    )

    this.onMessage(Transfer.PICK_BERRY, async (client, index) => {
      if (!this.state.gameFinished && client.auth) {
        try {
          this.dispatcher.dispatch(new OnPickBerryCommand(), {
            playerId: client.auth.uid,
            berryIndex: index
          })
        } catch (error) {
          logger.error("error picking berry", error)
        }
      }
    })

    this.onMessage(Transfer.LOADING_PROGRESS, (client, progress: number) => {
      if (client.auth) {
        const player = this.state.players.get(client.auth.uid)
        if (player) {
          player.loadingProgress = progress
        }
      }
    })

    this.onMessage(Transfer.LOADING_COMPLETE, (client) => {
      if (client.auth) {
        const player = this.state.players.get(client.auth.uid)
        if (player) {
          player.loadingProgress = 100
          clearPendingGame(this.presence, client.auth.uid)
        }
        if (this.state.gameLoaded) {
          // already started, presumably a user refreshed page and wants to reconnect to game
          client.send(Transfer.LOADING_COMPLETE)
        } else if (
          schemaValues(this.state.players).every(
            (p) => p.loadingProgress === 100
          )
        ) {
          this.broadcast(Transfer.LOADING_COMPLETE)
          this.startGame()
        }
      }
    })

    this.onMessage(
      Transfer.OVERWRITE_BOARD,
      (client, board: IDetailledPokemon[]) => {
        if (client.auth) {
          const player = this.state.players.get(client.auth.uid)
          if (player?.role !== Role.ADMIN) return

          try {
            this.dispatcher.dispatch(new OnOverwriteBoardCommand(), {
              playerId: client.auth.uid,
              board
            })
          } catch (error) {
            logger.error("overwrite board error", error)
          }
        }
      }
    )

    this.onMessage(Transfer.DEV, (client, message) => {
      if (process.env.MODE === "dev") {
        try {
          this.dispatcher.dispatch(new OnDevCommand(), message)
        } catch (error) {
          logger.error("dev command error", message)
        }
      }
    })

    this.onMessage(Transfer.TRADE_ACCEPT, (client, message: boolean) => {
      if (!client.auth) return
      const player = this.state.players.get(client.auth.uid)
      if (player) {
        const partner = this.state.players.get(player.doubleUpPartnerId)
        player.tradeStatus =
          message === true ? TradeStatus.ACCEPTED : TradeStatus.REFUSED
        if (
          player.tradeStatus === TradeStatus.ACCEPTED &&
          partner?.tradeStatus === TradeStatus.ACCEPTED
        ) {
          if (player.tradeCooldown > 0 || partner.tradeCooldown > 0) return
          this.tradePokemonWithPartner(player, partner)
          player.tradeStatus = TradeStatus.PENDING
          partner.tradeStatus = TradeStatus.PENDING
        }
      }
    })
  }

  startGame() {
    if (this.state.gameLoaded) return // already started
    this.state.gameLoaded = true
    this.setTimestep((deltaTime: number) => {
      /* in case of lag spikes, the game should feel slower, 
      but this max simulation dt helps preserving the correctness of simulation result */
      deltaTime = Math.min(MAX_SIMULATION_DELTA_TIME, deltaTime)
      if (!this.state.gameFinished && !this.state.simulationPaused) {
        try {
          this.dispatcher.dispatch(new OnUpdateCommand(), { deltaTime })
        } catch (error) {
          logger.error("update error", error)
        }
      }
    })
    if (this.scenario) {
      this.dispatcher.dispatch(new OnStartScenarioCommand())
      return
    }
    this.state.botManager.updateBots(this)
    this.dispatcher.dispatch(new OnUpdatePhaseCommand())
  }

  async onAuth(client: Client, options, context) {
    try {
      super.onAuth(client, options, context)
      const token = await getAuth().verifyIdToken(options.idToken)
      const user = await getAuth().getUser(token.uid)

      if (!user.displayName) {
        logger.error("No display name for this account", user.uid)
        throw new Error(
          "No display name for this account. Please report this error."
        )
      }

      return user
    } catch (error) {
      logger.error(error)
    }
  }

  async onJoin(client: Client) {
    const userProfile = await UserMetadata.findOne({ uid: client.auth.uid })
      .select({ banned: 1 })
      .lean()
    if (userProfile?.banned) {
      throw "Account banned"
    }
    this.dispatcher.dispatch(new OnJoinCommand(), { client })
    const pendingGame = await getPendingGame(this.presence, client.auth.uid)
    if (pendingGame?.gameId === this.roomId) {
      // user reconnected without reconnection token (new browser/machine/session)
      clearPendingGame(this.presence, client.auth.uid)
      this.publishPendingGame(client.auth.uid, null)
    } else if (pendingGame != null && !pendingGame.isExpired) {
      client.leave(CloseCodes.USER_IN_ANOTHER_GAME)
    }
  }

  async onDrop(client: Client, code: number) {
    /*if (client && client.auth && client.auth.displayName) {
      logger.info(`${client.auth.displayName} has been disconnected`)
    }*/
    if (
      client?.auth &&
      this.state.spectators.has(client.auth.uid) &&
      !this.state.players.has(client.auth.uid)
    ) {
      // a spectator disconnected: they have no game to reconnect to, so remove
      // them from the spectators set immediately instead of holding a 5-minute
      // reconnection window (which would keep the spectator count stale)
      this.state.spectators.delete(client.auth.uid)
      return
    }
    const player = this.state.players.get(client.auth?.uid)
    if (!player || player.hasLeftGame) return // nothing left to reconnect to
    await this.waitForReconnection(client)
  }

  // allow a client that left to reconnect into this room until 5 minutes
  async waitForReconnection(client: Client): Promise<boolean> {
    this.storePendingGame(client)
    try {
      await this.allowReconnection(client, ALLOWED_GAME_RECONNECTION_TIME)
      return true
    } catch (e) {
      /*if (client && client.auth && client.auth.displayName) {
        logger.info(`${client.auth.displayName} left game room`)
      }*/
      return false
    }
  }

  // the lobby offers to reconnect to a stored pending game
  storePendingGame(client: Client) {
    setPendingGame(this.presence, client.auth.uid, this.roomId)
    // no prompt while loading: every client drops once at game start, to reconnect from the game page
    if (this.state.gameLoaded && !this.hasOtherClientConnected(client)) {
      this.publishPendingGame(client.auth.uid, this.roomId)
    }
  }

  // tells the lobby room to show (or with null, withdraw) this user's reconnect prompt
  publishPendingGame(userId: string, gameId: string | null) {
    this.presence.publish("pending-game-changed", { userId, gameId })
  }

  hasOtherClientConnected(client: Client) {
    return this.clients.some(
      (c) => c.auth?.uid === client.auth.uid && c !== client
    )
  }

  isPlaying(player: Player) {
    return !player.hasLeftGame && player.life > 0 && !this.state.gameFinished
  }

  async onReconnect(client: Client) {
    // if the user reconnects, we clear the pending game and recall the OnJoinCommand
    clearPendingGame(this.presence, client.auth.uid)
    this.publishPendingGame(client.auth.uid, null)
    this.dispatcher.dispatch(new OnJoinCommand(), { client })
  }

  async onLeave(client: Client, code: number) {
    if (!client || !client.auth || !client.auth.displayName) return

    const isSpectator =
      client?.auth &&
      this.state.spectators.has(client.auth.uid) &&
      !this.state.players.has(client.auth.uid)
    if (isSpectator) {
      // a spectator (not one of the players) left the game, nothing to do in particular
      this.state.spectators.delete(client.auth.uid)
      return
    }

    let player = this.state.players.get(client.auth.uid)
    if (!player || player.hasLeftGame) return
    // a session closing while another session of this player is still connected is not them leaving
    if (this.hasOtherClientConnected(client)) return
    // a failed reconnect is not the player leaving either: store again the pending game onReconnect cleared
    if (code === CloseCode.FAILED_TO_RECONNECT) {
      if (this.isPlaying(player)) this.storePendingGame(client)
      return
    }

    // CONSENTED = connection lost due to a user action, like navigating to a new page or closing tab
    // This is not considered an explicit surrender request, because this can happen by mistake
    // thereforewe still allow the same 5 minutes reconnection time before eliminating the player
    if (code === CloseCode.CONSENTED && this.isPlaying(player)) {
      client.leave(code) // colyseus only closes the socket once onLeave resolves, so close it before waiting
      const hasReconnected = await this.waitForReconnection(client) // wait for up to 5 minutes
      if (hasReconnected) return
      player = this.state.players.get(client.auth.uid)
      if (!player || player.hasLeftGame) return
      if (this.hasOtherClientConnected(client)) return // user has reconnected through another window/browser
    }

    const pendingGame = await getPendingGame(this.presence, client.auth.uid)
    if (
      pendingGame &&
      isValidDate(pendingGame.reconnectionDeadline) &&
      pendingGame.reconnectionDeadline.getTime() > Date.now()
    ) {
      // user has reconnected through other ways (new browser/machine/session) but has left or lost connection again
      // so we have a new allowed reconnection time.
      // In this scenario, we are ignoring this leave() call and relying on the onLeave() call of the new session
      return
    }

    // at this stage, we know for sure that player did not reconnect in time and needs to be eliminated
    this.eliminatePlayer(player, "RECONNECTION_TIMEOUT")

    if (
      !this.state.gameLoaded &&
      schemaValues(this.state.players).every((p) => p.loadingProgress === 100)
    ) {
      // player left while others were waiting to load, in that case we don't wait for reconnect and start game
      this.broadcast(Transfer.LOADING_COMPLETE)
      this.startGame()
    }
  }

  eliminatePlayer(player: Player, cause: "RECONNECTION_TIMEOUT" | "SURRENDER") {
    // player has either surrendered or failed to reconnect after timeout
    clearPendingGame(this.presence, player.id)
    this.publishPendingGame(player.id, null)

    const hasLeftBeforeEnd = this.isPlaying(player)
    const otherHumans = schemaValues(this.state.players).filter(
      (p) => !p.isBot && p.id !== player.id
    )
    if (
      hasLeftBeforeEnd &&
      otherHumans.length >= 1 &&
      player.role !== Role.ADMIN &&
      cause !== "SURRENDER"
    ) {
      /* if a user leaves a game before the end, 
        they cannot join another in the next 5 minutes */
      givePlayerTimeout(this.presence, player.id)
    }

    if (
      cause === "RECONNECTION_TIMEOUT" &&
      hasLeftBeforeEnd &&
      this.state.stageLevel <= 5
    ) {
      /* 
        if player left game during the loading screen or before stage 6,
        we consider they didn't play the game and presume a technical issue
        we remove it from the players and don't give them any rewards
        */
      this.state.players.delete(player.id)
      this.setMetadata({
        ...this.metadata,
        playerIds: removeFromArray(this.metadata.playerIds, player.id)
      })
    } else if (!player.hasLeftGame) {
      player.hasLeftGame = true
      player.spectatedPlayerId = player.id

      if (hasLeftBeforeEnd) {
        // player left before being eliminated, in that case we consider this a surrender and give them the worst possible rank
        player.life = -99
        this.rankPlayers()
      }

      this.updatePlayerAfterGame(player, hasLeftBeforeEnd)
    }
  }

  async onDispose() {
    logger.info("Dispose Game ", this.roomId)
    this.presence.unsubscribe("room-deleted", this.onRoomDeleted)
    // @colyseus/schema 5 keeps the state root of every bound view strongly referenced
    // until the view is disposed or collected, and a view that is still reachable from
    // the state (simulation -> room -> encoder) is never collected: the whole room leaks
    this.views.forEach((view) => view.dispose())
    const players = schemaValues(this.state.players)
    players.forEach((player) => {
      clearPendingGamesOnRoomDispose(this.presence, player.id, this.roomId)
    })
    const playersAlive = players.filter((p) => p.alive)
    const humansAlive = playersAlive.filter((p) => !p.isBot)

    // we skip elo compute/game history if game is not finished
    // that is at least two players including one human are still alive
    if (playersAlive.length >= 2 && humansAlive.length >= 1) {
      const humansAliveLimit =
        this.state.gameMode === GameMode.DOUBLE_UP ? 2 : 1
      if (humansAlive.length > humansAliveLimit) {
        // this can happen if all players disconnect before the end
        // or if there's another technical issue
        // adding a log just in case
        logger.warn(
          `Game room has been disposed while they were still ${humansAlive.length} players alive.`
        )
      }
      return // game not finished before being disposed, we skip elo compute/game history
    }

    try {
      this.state.endTime = Date.now()

      const humans: Player[] = []
      const bots: Player[] = []

      this.state.players.forEach((player) => {
        if (player.isBot) {
          bots.push(player)
        } else {
          humans.push(player)
        }
      })

      const players: ISimplePlayer[] = [...humans, ...bots].map((p) =>
        this.transformToSimplePlayer(p)
      )

      if (this.state.stageLevel >= MinStageForGameToCount) {
        const eligibleToXP = this.state.players.size >= 2
        if (eligibleToXP) {
          for (let i = 0; i < bots.length; i++) {
            const botPlayer = bots[i]
            const bot = await BotV2.findOne({ id: botPlayer.id })
            if (bot) {
              bot.elo = await computeElo(
                this.transformToSimplePlayer(botPlayer),
                botPlayer.rank,
                bot.elo,
                players,
                true
              )
              bot.save()
            }
          }

          for (let i = 0; i < humans.length; i++) {
            const player = humans[i]
            if (!player.hasLeftGame) {
              player.hasLeftGame = true
              this.updatePlayerAfterGame(player, false)
            }
          }
        }
      }

      if (this.state.gameMode === GameMode.TOURNAMENT) {
        this.presence.publish("tournament-match-end", {
          tournamentId: this.metadata?.tournamentId,
          bracketId: this.metadata?.bracketId,
          players: humans
        })
      }

      this.dispatcher.stop()
    } catch (error) {
      logger.error(error)
    }
  }

  // when a player leaves the game
  async updatePlayerAfterGame(player: Player, hasLeftBeforeEnd: boolean) {
    // if player left before stage 10, they do not earn experience to prevent xp farming abuse
    const eligibleToXP =
      this.state.players.size >= 2 &&
      this.state.stageLevel >= MinStageForGameToCount

    const humans: Player[] = []
    const bots: Player[] = []

    this.state.players.forEach((player) => {
      if (player.isBot) {
        bots.push(player)
      } else {
        humans.push(player)
      }
    })

    let shouldRefetchEventLeaderboard = false
    const eligibleToELO =
      !this.state.noElo &&
      (this.state.stageLevel >= MinStageForGameToCount || hasLeftBeforeEnd) &&
      humans.length >= 2

    const rank = player.rank
    const exp = ExpPlace[rank - 1]

    // update pokemons played counter in user collection before checking for collector title
    if (player.pokemonsPlayed.size > 0) {
      const inc: Record<string, number> = {}
      for (const pkm of player.pokemonsPlayed) {
        const index = PkmIndex[pkm]
        inc[`pokemonCollection.${index}.played`] = 1
      }

      // will create a { played: 1 } blank entry for any pokemon that the user has never played before
      await UserMetadata.updateOne({ uid: player.id }, { $inc: inc })
    }

    // The collection is excluded entirely: nothing here mutates it, and COLLECTOR - the
    // only thing that needs it - is resolved with its own query below.
    const usr = await UserMetadata.findOne({ uid: player.id }).select({
      pokemonCollection: 0
    })
    if (!usr) {
      logger.warn(
        `UserMetadata not found for player ${player.name} (${player.id})`
      )
      return
    }

    // Track previous values for notifications
    const previousElo = usr.elo
    const previousRank = getRank(previousElo)

    if (eligibleToXP) {
      giveUserExp(usr, exp)
    }

    usr.games += 1
    if (rank === 1) {
      usr.wins += 1
      if (this.state.gameMode === GameMode.RANKED) {
        player.titles.add(Title.VANQUISHER)
        const minElo = Math.min(
          ...schemaValues(this.state.players).map((p) => p.elo)
        )
        if (usr.elo === minElo && humans.length >= 8) {
          player.titles.add(Title.OUTSIDER)
        }
      }
    }

    if (usr.elo != null && eligibleToELO) {
      let elo = await computeElo(
        this.transformToSimplePlayer(player),
        rank,
        usr.elo,
        humans.map((p) => this.transformToSimplePlayer(p)),
        false
      )

      if (!elo || isNaN(elo)) {
        logger.error(
          `Elo compute failed for player ${player.name} (${player.id}) ; value: ${elo}`
        )
        elo = usr.elo
      }

      usr.elo = elo
      usr.maxElo = Math.max(usr.maxElo, elo)

      // Check if elo rank changed
      const newRank = getRank(elo)
      if (newRank !== previousRank) {
        notificationsService.addNotification(
          player.id,
          "elo_rank_change",
          newRank
        )
      }

      if (
        usr.eventFinishTime == null &&
        getCurrentGameEvent() === GameEvent.VICTORY_ROAD
      ) {
        try {
          const eventPointsGained =
            VictoryRoadPointsPerRank[clamp(rank - 1, 0, 7)]
          usr.eventPoints = clamp(
            usr.eventPoints + eventPointsGained,
            0,
            VICTORY_ROAD_MAX_EVENT_POINTS
          )
          usr.maxEventPoints = Math.max(usr.maxEventPoints, usr.eventPoints)
          if (usr.maxEventPoints >= VICTORY_ROAD_MAX_EVENT_POINTS) {
            usr.eventFinishTime = new Date()
            usr.markModified("eventFinishTime")

            const nbFinishers = await UserMetadata.countDocuments({
              eventFinishTime: { $exists: true, $ne: null }
            })
            if (nbFinishers === 0) {
              player.titles.add(Title.VICTORIOUS)
              this.presence.publish(
                "announcement",
                `${player.name} won the Victory Road race !`
              )
            }
            player.titles.add(Title.FINISHER)
            notificationsService.addNotification(
              player.id,
              "victory_road_finished",
              `${nbFinishers + 1}`
            )
            shouldRefetchEventLeaderboard = true
          }

          if (usr.maxEventPoints >= 100) {
            player.titles.add(Title.RUNNER)
          }
        } catch (error) {
          logger.error("Error updating event points", error)
        }
      }
    }

    if (
      usr.eventFinishTime == null &&
      getCurrentGameEvent() === GameEvent.RAINBOW_PEAK &&
      this.state.gameMode === GameMode.CLASSIC &&
      rank === 1
    ) {
      try {
        const targetSynergy = getRainbowPeakTargetSynergy(
          player.id,
          usr.eventPoints
        )
        if (
          targetSynergy &&
          isRainbowPeakObjectiveComplete(player, targetSynergy)
        ) {
          usr.eventPoints = Math.min(
            usr.eventPoints + 1,
            RAINBOW_PEAK_MAX_EVENT_POINTS
          )
          usr.maxEventPoints = Math.max(usr.maxEventPoints, usr.eventPoints)
          if (usr.eventPoints >= RAINBOW_PEAK_MAX_EVENT_POINTS) {
            usr.eventFinishTime = new Date()
            usr.markModified("eventFinishTime")

            const nbFinishers = await UserMetadata.countDocuments({
              eventFinishTime: { $exists: true, $ne: null }
            })
            if (nbFinishers === 0) {
              player.titles.add(Title.RADIANT)
              this.presence.publish(
                "announcement",
                `${player.name} reached the summit of Rainbow Peak first!`
              )
            }
            player.titles.add(Title.ASCENDANT)
          }
          shouldRefetchEventLeaderboard = true
        }
      } catch (error) {
        logger.error("Error updating Rainbow Peak event points", error)
      }
    }

    if (
      this.state.gameMode === GameMode.DOUBLE_UP &&
      getCurrentGameEvent() === GameEvent.POKEPALS &&
      usr.eventData?.pal &&
      this.state.players.has(usr.eventData?.pal) &&
      usr.eventData?.pal === player.doubleUpPartnerId
    ) {
      try {
        const eventPointsGained = PokepalsPointsPerRank[clamp(rank - 1, 0, 7)]
        usr.eventPoints = min(0)(usr.eventPoints + eventPointsGained)
        usr.maxEventPoints = Math.max(usr.maxEventPoints, usr.eventPoints)
        player.titles.add(Title.PAL)
      } catch (error) {
        logger.error("Error updating event points", error)
      }
    }

    // add game to player game history
    const dbrecord = this.transformToSimplePlayer(player)
    const synergiesMap = new Map<Synergy, number>()
    player.synergies.forEach((v, k) => {
      v > 0 && synergiesMap.set(k, v)
    })
    DetailledStatistic.create({
      time: Date.now(),
      name: dbrecord.name,
      pokemons: dbrecord.pokemons.map((pokemon) => ({
        ...pokemon,
        items: Array.from(pokemon.items ?? []).map(
          (item) => item.toString() as Item
        )
      })),
      rank: dbrecord.rank,
      nbplayers: humans.length + bots.length,
      avatar: dbrecord.avatar,
      playerId: dbrecord.id,
      elo: usr.elo,
      synergies: synergiesMap,
      gameMode: this.state.gameMode,
      regions: player.regions,
      unholdableItems: schemaValues(player.items).filter((item) =>
        isIn(UnholdableItemsToSaveForStats, item)
      )
    })

    if (
      getCurrentGameEvent() === GameEvent.EXPEDITIONS &&
      eligibleToXP &&
      this.state.gameMode !== GameMode.CUSTOM_LOBBY
    ) {
      const hasCompletedExpeditions = updatePlayerExpeditionsAfterGame(
        player,
        usr
      )
      if (hasCompletedExpeditions) shouldRefetchEventLeaderboard = true
    }

    updatePlayerTitlesAfterGame(player, usr, rank, humans, bots)

    if (usr.titles === undefined) {
      usr.titles = []
    }

    // COLLECTOR is the only title that depends on the collection, which is excluded from
    // the read above, so it is resolved with its own query. Done before the save below so
    // the title rides along in that single write.
    if (!usr.titles.includes(Title.COLLECTOR)) {
      const playedPokemonIndexes = await getPlayedPokemonIndexes(player.id)
      updatePlayerCollectorTitle(player, playedPokemonIndexes)
    }

    const newTitlesEarned: Title[] = []
    player.titles.forEach((t) => {
      if (!usr.titles.includes(t)) {
        //logger.info("title added ", t)
        usr.titles.push(t)
        newTitlesEarned.push(t)
      }
    })

    // Add notification for new titles
    if (newTitlesEarned.length > 0) {
      newTitlesEarned.forEach((title) => {
        notificationsService.addNotification(player.id, "new_title", title)
        if (
          isIn(TITLES_UNLOCKING_THEMES, title) &&
          usr.level >= GADGETS.palette.levelRequired
        ) {
          notificationsService.addNotification(
            player.id,
            "new_theme",
            THEME_BY_TITLE[title]!
          )
        }
      })
    }

    //logger.debug(usr);
    //usr.markModified('metadata');
    await usr.save()

    if (shouldRefetchEventLeaderboard) {
      await fetchEventLeaderboard()
      //client.send(Transfer.USER_PROFILE, toUserMetadataJSON(usr))
    }
  }

  transformToSimplePlayer(player: Player): IGameHistorySimplePlayer {
    const simplePlayer: IGameHistorySimplePlayer = {
      name: player.name,
      id: player.id,
      rank: player.rank,
      avatar: player.avatar,
      pokemons: [] as {
        name: Pkm
        avatar: string
        items: Item[]
        inventory: Item[]
      }[],
      elo: player.elo,
      games: player.games,
      synergies: [],
      title: player.title,
      role: player.role
    }

    player.synergies.forEach((v, k) => {
      simplePlayer.synergies.push({ name: k as Synergy, value: v })
    })

    player.board.forEach((pokemon: IPokemon) => {
      if (pokemon.positionY !== 0 && pokemon.passive !== Passive.INANIMATE) {
        const avatar = getAvatarString(
          pokemon.index,
          pokemon.shiny,
          pokemon.emotion
        )
        const s: IGameHistoryPokemonRecord = {
          name: pokemon.name,
          avatar: avatar,
          items: [] as Item[],
          inventory: [] as Item[]
        }
        pokemon.items.forEach((i) => {
          s.items.push(i)
          s.inventory.push(i)
        })
        simplePlayer.pokemons.push(s)
      }
    })
    return simplePlayer
  }

  spawnOnBench(
    player: Player,
    pkm: Pkm,
    anim: "fishing" | "nest" | "spawn" = "spawn"
  ) {
    const pokemon = PokemonFactory.createPokemonFromName(pkm, player)
    const x = getFirstAvailablePositionInBench(player.board)
    if (x !== null) {
      pokemon.positionX = x
      pokemon.positionY = 0
      if (anim === "fishing") {
        pokemon.action = PokemonActionState.FISH
      } else if (anim === "nest") {
        pokemon.action = PokemonActionState.NEST
      }

      player.board.set(pokemon.id, pokemon)
      this.clock.setTimeout(() => {
        pokemon.action = PokemonActionState.IDLE
        this.checkEvolutionsAfterPokemonAcquired(player.id)
      }, 1000)
    }
  }

  checkEvolutionsAfterPokemonAcquired(playerId: string): boolean {
    const player = this.state.players.get(playerId)
    if (!player) return false
    let hasEvolved = false

    player.board.forEach((pokemon) => {
      if (
        pokemon.hasEvolution &&
        pokemon.evolutionRule.type === EvolutionType.COUNT
      ) {
        const pokemonEvolved = EvolutionManager.tryEvolve(pokemon, player, {
          type: EvolutionType.COUNT,
          state: this.state,
          stageLevel: this.state.stageLevel
        })
        if (pokemonEvolved) {
          hasEvolved = true
        }
      }
    })

    player.boardSize = this.getTeamSize(player.board)
    this.givePendingPokemons(player)
    return hasEvolved
  }

  checkEvolutionsAfterItemAcquired(
    playerId: string,
    pokemon: Pokemon,
    itemAcquired: Item
  ): Pokemon | null {
    const player = this.state.players.get(playerId)
    if (!player) return null

    if (
      pokemon.evolutionRule &&
      pokemon.evolutionRule.type === EvolutionType.ITEM
    ) {
      const pokemonEvolved = EvolutionManager.tryEvolve(pokemon, player, {
        type: EvolutionType.ITEM,
        item: itemAcquired
      })
      return pokemonEvolved
    }
    return null
  }

  givePokemons(pokemonsObtained: Pokemon[], player: Player): void {
    pokemonsObtained.forEach((pokemon) => {
      this.givePendingPokemons(player)

      const freeCellX = getFirstAvailablePositionInBench(player.board)
      const isEvolution =
        pokemon.evolutionRule &&
        pokemon.evolutionRule.type === EvolutionType.COUNT &&
        EvolutionManager.canEvolveIfGettingOne(pokemon, player)

      if (isEvolution) {
        pokemon.positionX = freeCellX ?? -1 // temporary position off the board just to handle evolution
        pokemon.positionY = 0
        player.board.set(pokemon.id, pokemon)
        pokemon.onAcquired(player)
        this.checkEvolutionsAfterPokemonAcquired(player.id)
      } else if (freeCellX !== null) {
        pokemon.positionX = freeCellX
        pokemon.positionY = 0
        player.board.set(pokemon.id, pokemon)
        pokemon.onAcquired(player)
      } else {
        player.pendingPokemonsToGive.push(pokemon)
      }
    })
  }

  givePendingPokemons(player: Player): void {
    if (player.pendingPokemonsToGive.length === 0) return
    if (this.pendingGivingInProgress.has(player.id)) return // prevent recursion between givePendingPokemons and checkEvolutionsAfterPokemonAcquired
    if (getFreeSpaceOnBench(player.board) === 0) return

    this.pendingGivingInProgress.add(player.id)
    try {
      while (player.pendingPokemonsToGive.length > 0) {
        const freeCellX = getFirstAvailablePositionInBench(player.board)
        if (freeCellX === null) break

        const pokemon = player.pendingPokemonsToGive.shift()
        if (!pokemon) break

        pokemon.positionX = freeCellX
        pokemon.positionY = 0
        player.board.set(pokemon.id, pokemon)
        pokemon.onAcquired(player)
        this.checkEvolutionsAfterPokemonAcquired(player.id)
      }
    } finally {
      this.pendingGivingInProgress.delete(player.id)
    }

    player.updateSynergies()
    player.boardSize = this.getTeamSize(player.board)
  }

  getNumberOfPlayersAlive(players: MapSchema<Player>) {
    let numberOfPlayersAlive = 0
    players.forEach((player, key) => {
      if (player.alive) {
        numberOfPlayersAlive++
      }
    })
    return numberOfPlayersAlive
  }

  getTeamSize(board: MapSchema<Pokemon>) {
    let size = 0

    board.forEach((pokemon, key) => {
      if (pokemon.positionY !== 0 && pokemon.doesCountForTeamSize) {
        size++
      }
    })

    return size
  }

  pickChoice(playerId: string, choiceId: string, choiceIndex: number) {
    const player = this.state.players.get(playerId)
    if (!player) return
    const choice = player.choices.find((c) => c.id === choiceId)
    if (
      !choice ||
      choiceIndex < 0 ||
      choiceIndex >= (choice.pokemons?.length || choice.items?.length)
    )
      return

    let cost = 0
    if (choice.costs.length > 0) {
      cost = choice.costs[choiceIndex] ?? 0
      if (cost && player.money < cost) {
        return // not enough gold to pick that choice
      }
    }

    if (choice.onChoice) {
      choice.onChoice(choiceIndex)
    }

    if (choice.pokemons.length > 0 && choice.type !== "form_change") {
      const pkm = choice.pokemons[choiceIndex]
      let pokemonsObtained: Pokemon[] = pkmsFromProposition(pkm).map((p) =>
        PokemonFactory.createPokemonFromName(p, player)
      )

      if (choice.type === "addPick") {
        if (pokemonsObtained[0]?.regional) {
          // If player picked their regional variant, we need to add the base pokemon to the shop pool
          const basePkm = (Object.keys(PkmRegionalVariants).find((p) =>
            PkmRegionalVariants[p].includes(pokemonsObtained[0].name)
          ) ?? pokemonsObtained[0].name) as Pkm
          this.state.shop.addAdditionalPokemon(basePkm, this.state)
          player.regionalPokemons.push(pkm as Pkm)
        } else {
          this.state.shop.addAdditionalPokemon(pkm, this.state)
        }

        if (this.state.specialGameRule === SpecialGameRule.CHOSEN_ONES) {
          pokemonsObtained = pokemonsObtained.map((pkm) => {
            const evolution = pkm.hasEvolution
              ? EvolutionManager.getEvolution(pkm, player, {
                  type: EvolutionType.COUNT,
                  state: this.state,
                  stageLevel: this.state.stageLevel
                })
              : pkm.name
            const rank = [Rarity.UNCOMMON, Rarity.RARE, Rarity.EPIC].indexOf(
              pkm.rarity
            )
            const replacement = PokemonFactory.createPokemonFromName(
              evolution,
              player
            )
            replacement.addMaxHP([50, 100, 150][rank] ?? 50)
            replacement.addAttack([5, 10, 15][rank] ?? 5)
            replacement.addAbilityPower([15, 30, 45][rank] ?? 15)
            return replacement
          })
        }

        // update regional pokemons in case some regional variants of add picks are now available
        this.state.players.forEach((p) =>
          p.updateRegionalPool(this.state, false)
        )
      }

      if (choice.type === "starter") {
        player.firstPartner = pokemonsObtained[0].name
        if (this.state.townEncounter === TownEncounters.AZURILL) {
          const starter = pokemonsObtained[0]
          const evoPkm =
            starter.name === Pkm.EEVEE
              ? pickRandomIn(Eeveelutions)
              : EvolutionManager.getEvolution(starter, player, {
                  type: EvolutionType.COUNT,
                  stageLevel: 0,
                  state: this.state
                })

          if (evoPkm !== Pkm.DEFAULT) {
            const evolution = PokemonFactory.createPokemonFromName(
              evoPkm,
              player
            )
            this.givePokemons([evolution], player)
          }
        }
      }

      this.givePokemons(pokemonsObtained, player)
    }

    if (choice.items.length > 0) {
      const item = choice.items[choiceIndex]
      if (isIn(Gifts, item)) {
        this.pickGift(item, player)
      } else if (isIn(ZCrystals, item)) {
        player.pickZMove(item)
      } else if (isIn(Wands, item)) {
        player.fairyWands.push(item)
        player.updateFairyWands()
      } else if (isIn(SynergyGems, item)) {
        const type = SynergyGivenByGem[item]
        player.bonusSynergies.set(
          type,
          (player.bonusSynergies.get(type) ?? 0) + 1
        )
        player.items.push(item)
        player.updateSynergies()
      } else {
        player.items.push(item)
      }
    }

    player.money -= cost
    removeFromArray(player.choices, choice)
  }

  computeRoundDamage(
    opponentTeam: MapSchema<PokemonEntity>,
    stageLevel: number,
    opponentPlayer?: Player
  ) {
    let damage = Math.ceil(stageLevel / 2)
    if (opponentTeam.size > 0) {
      opponentTeam.forEach((pokemon) => {
        if (!pokemon.isSpawn && pokemon.passive !== Passive.INANIMATE) {
          damage += 1
        }
      })
    }
    if (this.state.gameMode === GameMode.DOUBLE_UP) {
      damage = Math.ceil(stageLevel / 2)
    }
    if (opponentPlayer?.atlasManager.unlockedNodes.has("magnezone")) {
      damage += 3
    }
    return damage
  }

  rankPlayers() {
    if (this.state.gameMode === GameMode.DOUBLE_UP) {
      return this.rankPlayersDoubleUp()
    }
    const rankArray: { id: string; life: number; level: number }[] = []
    this.state.players.forEach((player) => {
      if (!player.alive) {
        return
      }

      rankArray.push({
        id: player.id,
        life: player.life,
        level: player.experienceManager.level
      })
    })

    const sortPlayers = (
      a: { id: string; life: number; level: number },
      b: { id: string; life: number; level: number }
    ) => {
      let diff = b.life - a.life
      if (diff === 0) {
        diff = b.level - a.level
      }
      return diff
    }

    rankArray.sort(sortPlayers)

    rankArray.forEach((rankPlayer, index) => {
      const player = this.state.players.get(rankPlayer.id)
      if (player) {
        player.rank = index + 1
      }
    })
  }

  rankPlayersDoubleUp() {
    const teamMap = new Map<
      string,
      {
        life: number
        level: number
        ids: string[]
        alive: boolean
        eliminationRound: number
      }
    >()
    this.state.players.forEach((player) => {
      if (!teamMap.has(player.doubleUpTeamId)) {
        teamMap.set(player.doubleUpTeamId, {
          life: Infinity,
          level: 0,
          ids: [],
          alive: false,
          eliminationRound: 999
        })
      }
      const entry = teamMap.get(player.doubleUpTeamId)!
      entry.eliminationRound = Math.min(
        entry.eliminationRound,
        player.doubleUpEliminationRound
      )
      entry.life = Math.min(
        entry.life === 0 && entry.ids.length === 0 ? Infinity : entry.life,
        player.life
      )
      entry.level += player.experienceManager.level
      entry.ids.push(player.id)
      entry.alive = entry.alive || player.alive
    })
    const teamArray = [...teamMap.values()]
    teamArray.sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1
      if (!a.alive && !b.alive) {
        if (a.eliminationRound !== b.eliminationRound) {
          return b.eliminationRound - a.eliminationRound // later death = better rank?
        }
      }
      return b.life - a.life || b.level - a.level
    })

    teamArray.forEach((team, i) => {
      team.ids.forEach((id) => {
        const player = this.state.players.get(id)
        if (player) player.rank = i + 1
      })
    })
  }

  pickGift(gift: Gift, player: Player) {
    const partner = this.state.players.get(player.doubleUpPartnerId)
    if (!partner || !partner.alive) return
    player.giftsGiven.push(gift)

    partner.spawnWanderingPokemon({
      pkm: Pkm.KECLEON_PURPLE,
      shiny: false,
      type: WandererType.DIALOG,
      behavior: WandererBehavior.SPECTATE,
      data: gift,
      delay: 3000
    })

    setTimeout(() => openGift(gift, partner, player, this), 10000)
  }

  tradePokemonWithPartner(playerA: Player, playerB: Player) {
    if (!playerA.alive || !playerB.alive) return

    const pokemonA = schemaValues(playerA.board).find(
      (p) => p.positionX === BOARD_WIDTH - 1 && p.positionY === 0
    )
    const pokemonB = schemaValues(playerB.board).find(
      (p) => p.positionX === BOARD_WIDTH - 1 && p.positionY === 0
    )
    if (
      !pokemonA ||
      !pokemonB ||
      !canBeTraded(pokemonA) ||
      !canBeTraded(pokemonB)
    )
      return

    // Remove removable items
    const isRemovedOnTrade = (item) =>
      isIn(RemovableItems, item) ||
      item === Item.SILK_SCARF ||
      isIn(AtlasItems, item)

    const itemsRemovedA = schemaValues(pokemonA.items).filter(isRemovedOnTrade)
    playerA.items.push(...itemsRemovedA)
    unequipItems(pokemonA, itemsRemovedA, playerA)

    const itemsToRemoveB = schemaValues(pokemonB.items).filter(isRemovedOnTrade)
    playerB.items.push(...itemsToRemoveB)
    unequipItems(pokemonB, itemsToRemoveB, playerB)

    // Switch Pokémon
    playerA.board.delete(pokemonA.id)
    playerA.board.set(pokemonB.id, pokemonB)
    pokemonB.onAcquired(playerA)

    playerB.board.delete(pokemonB.id)
    playerB.board.set(pokemonA.id, pokemonA)
    pokemonA.onAcquired(playerB)

    this.checkEvolutionsAfterPokemonAcquired(playerA.id)
    this.checkEvolutionsAfterPokemonAcquired(playerB.id)

    this.broadcast(Transfer.TRADE_ACCEPT, [playerA.id, playerB.id])

    // Update trading platform cooldown based on nb of items traded & pokemon rarity

    const cooldown = computeTradeCooldown(pokemonA, pokemonB)
    playerA.tradeCooldown = cooldown
    playerB.tradeCooldown = cooldown
  }
}

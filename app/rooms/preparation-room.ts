import { Dispatcher } from "@colyseus/command"
import {
  type Client,
  type ClientArray,
  CloseCode,
  type Delayed,
  Room
} from "colyseus"
import { getAuth, type UserRecord } from "firebase-admin/auth"
import { MAX_PLAYERS_PER_GAME } from "../config"
import UserMetadata from "../models/mongo-models/user-metadata"
import {
  getPlannedRestart,
  isRestartWithinWarningWindow
} from "../services/planned-restart"
import { type IPreparationMetadata, Role, Transfer } from "../types"
import { CloseCodes } from "../types/enum/CloseCodes"
import type { EloRank } from "../types/enum/EloRank"
import { type BotDifficulty, GameMode } from "../types/enum/Game"
import type { IBot } from "../types/models/bot-v2"
import {
  type IServerAnnouncement,
  SERVER_ANNOUNCEMENT_CHANNEL,
  SERVER_ANNOUNCEMENTS
} from "../types/strings/ServerAnnouncement"
import { formatEnglishDate } from "../utils/date"
import { logger } from "../utils/logger"
import { schemaValues } from "../utils/schemas"
import {
  OnAddBotCommand,
  OnChangeNoEloCommand,
  OnGameStartRequestCommand,
  OnJoinCommand,
  OnKickPlayerCommand,
  OnLeaveCommand,
  OnNewMessageCommand,
  OnRemoveBotCommand,
  OnRoomChangeRankCommand,
  OnRoomChangeSpecialRule,
  OnRoomNameCommand,
  OnRoomPasswordCommand,
  OnSelectPartnerCommand,
  OnToggleReadyCommand,
  RemoveMessageCommand
} from "./commands/preparation-commands"
import PreparationState from "./states/preparation-state"

export default class PreparationRoom extends Room<{ state: PreparationState }> {
  dispatcher: Dispatcher<this>
  clients!: ClientArray<Client<{ auth: UserRecord }>>
  private roomPassword: string | null
  autoStartTimeout: Delayed | null = null

  constructor() {
    super()
    this.dispatcher = new Dispatcher(this)
    this.maxClients = MAX_PLAYERS_PER_GAME
    this.roomPassword = null
  }

  async setName(name: string) {
    await this.setMetadata(<IPreparationMetadata>{
      ...this.metadata,
      name: name.slice(0, 30),
      type: "preparation"
    })
  }

  async setPassword(password: string | null) {
    const hasPassword = password && password.trim().length > 0
    await this.setMetadata(<IPreparationMetadata>{
      ...this.metadata,
      passwordProtected: hasPassword,
      type: "preparation"
    })
    this.roomPassword = hasPassword ? password : null
  }

  async setNoElo(noElo: boolean) {
    await this.setMetadata(<IPreparationMetadata>{ ...this.metadata, noElo })
  }

  async setMinMaxRanks(minRank: EloRank, maxRank: EloRank) {
    await this.setMetadata(<IPreparationMetadata>{
      ...this.metadata,
      minRank: minRank,
      maxRank: maxRank
    })
  }

  async setGameStarted(gameStartedAt: string) {
    await this.setMetadata(<IPreparationMetadata>{
      ...this.metadata,
      gameStartedAt
    })
  }

  private forwardServerAnnouncement(announcement: IServerAnnouncement) {
    this.clients.forEach((client) =>
      client.send(SERVER_ANNOUNCEMENT_CHANNEL, announcement)
    )
  }

  onCreate(options: {
    ownerId?: string
    roomName: string
    minRank?: EloRank
    maxRank?: EloRank
    gameMode: GameMode
    noElo?: boolean
    password?: string
    autoStartDelayInSeconds?: number
    whitelist?: string[]
    blacklist?: string[]
    tournamentId?: string
    bracketId?: string
  }) {
    logger.info("create Preparation ", this.roomId)
    // logger.debug(options);
    //logger.info(`create ${options.roomName}`)

    // start the clock ticking
    this.clock.start()

    // logger.debug(defaultRoomName);
    this.state = new PreparationState(options)
    this.setPassword(options.password ?? null)
    this.setMetadata(<IPreparationMetadata>{
      ...this.metadata,
      name: options.roomName.slice(0, 30),
      ownerName: options.gameMode === GameMode.CLASSIC ? null : options.ownerId,
      minRank: options.minRank ?? null,
      maxRank: options.maxRank ?? null,
      noElo: options.noElo ?? false,
      gameMode: options.gameMode,
      whitelist: options.whitelist ?? [],
      blacklist: options.blacklist ?? [],
      playersInfo: [],
      tournamentId: options.tournamentId ?? null,
      bracketId: options.bracketId ?? null,
      gameStartedAt: null,
      passwordProtected: !!(
        options.password && options.password.trim().length > 0
      ),
      type: "preparation"
    })
    this.maxClients = 8
    if (options.gameMode === GameMode.TOURNAMENT) {
      this.autoDispose = false
    }

    if (options.autoStartDelayInSeconds) {
      this.autoStartTimeout = this.clock.setTimeout(() => {
        if (this.state.gameStartedAt != null) {
          // game has started but the prep room is still open
          logger.debug(
            "game has started but the prep room is still open, forcing close"
          )
          this.disconnect(CloseCodes.NORMAL_CLOSURE)
          return
        } else if (this.state.users.size < 2) {
          // automatically remove lobbies with zero or one players
          if (this.metadata?.tournamentId) {
            // automatically give rank 1 if solo in a tournament lobby
            this.presence.publish("tournament-match-end", {
              tournamentId: this.metadata?.tournamentId,
              bracketId: this.metadata?.bracketId,
              players: schemaValues(this.state.users).map((p) => ({
                id: p.uid,
                rank: 1
              }))
            })
          }

          this.disconnect(CloseCodes.ROOM_EMPTY)
        } else {
          this.dispatcher.dispatch(new OnGameStartRequestCommand())
        }
      }, options.autoStartDelayInSeconds * 1000)

      this.clock.setTimeout(
        () => {
          for (let t = 0; t < 10; t++) {
            this.clock.setTimeout(() => {
              this.state.addMessage({
                author: "Server",
                authorId: "server",
                payload: `Game is starting in ${10 - t}`,
                avatar: "0070/Normal"
              })
            }, t * 1000)
          }
        },
        (options.autoStartDelayInSeconds - 10) * 1000
      )

      this.clock.setTimeout(
        () => {
          for (let t = 0; t < 9; t++) {
            this.clock.setTimeout(
              () => {
                this.state.addMessage({
                  author: "Server",
                  authorId: "server",
                  payload: `Game will start automatically in ${10 - t} minute${
                    t !== 9 ? "s" : ""
                  }`,
                  avatar: "0340/Special1"
                })
              },
              t * 60 * 1000
            )
          }
        },
        (options.autoStartDelayInSeconds - 10 * 60) * 1000
      )
    }

    this.onMessage(Transfer.KICK, (client, message) => {
      logger.info(Transfer.KICK, this.roomName)
      try {
        this.dispatcher.dispatch(new OnKickPlayerCommand(), { client, message })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(Transfer.CHANGE_ROOM_NAME, (client, message) => {
      logger.info(Transfer.CHANGE_ROOM_NAME, this.roomName)
      try {
        this.dispatcher.dispatch(new OnRoomNameCommand(), { client, message })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(Transfer.CHANGE_ROOM_PASSWORD, (client, message) => {
      logger.info(Transfer.CHANGE_ROOM_PASSWORD, this.roomName)
      try {
        this.dispatcher.dispatch(new OnRoomPasswordCommand(), {
          client,
          message
        })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(
      Transfer.CHANGE_ROOM_RANKS,
      (client, { minRank, maxRank }) => {
        logger.info(Transfer.CHANGE_ROOM_RANKS, this.roomName, minRank, maxRank)
        try {
          this.dispatcher.dispatch(new OnRoomChangeRankCommand(), {
            client,
            minRank,
            maxRank
          })
        } catch (error) {
          logger.error(error)
        }
      }
    )

    this.onMessage(Transfer.CHANGE_SPECIAL_RULE, (client, specialRule) => {
      logger.info(Transfer.CHANGE_SPECIAL_RULE, this.roomName, specialRule)
      try {
        this.dispatcher.dispatch(new OnRoomChangeSpecialRule(), {
          client,
          specialRule
        })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(Transfer.CHANGE_NO_ELO, (client, message) => {
      logger.info(Transfer.CHANGE_NO_ELO, this.roomName)
      try {
        this.dispatcher.dispatch(new OnChangeNoEloCommand(), {
          client,
          message
        })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(Transfer.GAME_START_REQUEST, (client) => {
      logger.info(Transfer.GAME_START_REQUEST, this.roomName)
      try {
        this.dispatcher.dispatch(new OnGameStartRequestCommand(), { client })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(Transfer.TOGGLE_READY, (client, ready: boolean) => {
      logger.info(Transfer.TOGGLE_READY, this.roomName)
      try {
        this.dispatcher.dispatch(new OnToggleReadyCommand(), { client, ready })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(Transfer.SELECT_PARTNER, (client, partnerId: string) => {
      try {
        this.dispatcher.dispatch(new OnSelectPartnerCommand(), {
          client,
          partnerId
        })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(Transfer.NEW_MESSAGE, (client, message) => {
      logger.info(Transfer.NEW_MESSAGE, this.roomName)
      try {
        this.dispatcher.dispatch(new OnNewMessageCommand(), { client, message })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(
      Transfer.REMOVE_MESSAGE,
      (client, message: { id: string }) => {
        logger.info(Transfer.REMOVE_MESSAGE, this.roomName)
        try {
          this.dispatcher.dispatch(new RemoveMessageCommand(), {
            client,
            messageId: message.id
          })
        } catch (error) {
          logger.error(error)
        }
      }
    )

    this.onMessage(
      Transfer.ADD_BOT,
      (client: Client, botType: IBot | BotDifficulty) => {
        logger.info(Transfer.ADD_BOT, this.roomName)
        try {
          const user = this.state.users.get(client.auth.uid)
          if (user) {
            this.dispatcher.dispatch(new OnAddBotCommand(), {
              type: botType,
              user: user
            })
          }
        } catch (error) {
          logger.error(error)
        }
      }
    )
    this.onMessage(Transfer.REMOVE_BOT, (client: Client, t: string) => {
      logger.info(Transfer.REMOVE_BOT, this.roomName)
      try {
        const user = this.state.users.get(client.auth.uid)
        if (user) {
          this.dispatcher.dispatch(new OnRemoveBotCommand(), {
            target: t,
            user: user
          })
        }
      } catch (error) {
        logger.error(error)
      }
    })

    this.presence.subscribe(
      SERVER_ANNOUNCEMENT_CHANNEL,
      (announcement: IServerAnnouncement) =>
        this.forwardServerAnnouncement(announcement)
    )
    this.onGameStart = this.onGameStart.bind(this)
    this.presence.subscribe("game-started", this.onGameStart)
    this.onRoomDeleted = this.onRoomDeleted.bind(this)
    this.presence.subscribe("room-deleted", this.onRoomDeleted)

    getPlannedRestart(this.presence).then((plannedRestart) => {
      if (plannedRestart && isRestartWithinWarningWindow(plannedRestart)) {
        const { date, reason } = plannedRestart
        this.state.addAnnouncement(
          SERVER_ANNOUNCEMENTS.PLANNED_RESTART_ROOM_WARNING,
          { date, reason },
          `Servers are planned to restart on ${formatEnglishDate(date)} for the following reason: ${reason}. The restart may happen during this game, and all current game data will be erased as if it never happened.`
        )
      }
    })
  }

  async onAuth(client: Client, options, context) {
    try {
      const token = await getAuth().verifyIdToken(options.idToken)
      const user = await getAuth().getUser(token.uid)
      const userProfile = await UserMetadata.findOne({ uid: user.uid })
        .select({ role: 1, banned: 1 })
        .lean()
      const isAdmin = userProfile?.role === Role.ADMIN

      // Check password protection - room owner, admins and moderators bypass password protection
      if (
        this.state.password &&
        userProfile?.role === Role.BASIC &&
        this.state.ownerId !== user.uid
      ) {
        if (!options.password || options.password !== this.roomPassword) {
          client.leave(CloseCodes.INVALID_PASSWORD)
          return
        }
      }

      const isAlreadyInRoom = this.state.users.has(user.uid)
      const numberOfHumanPlayers = schemaValues(this.state.users).filter(
        (u) => !u.isBot
      ).length

      if (numberOfHumanPlayers >= MAX_PLAYERS_PER_GAME && !isAdmin) {
        client.leave(CloseCodes.ROOM_FULL)
        return
      } else if (isAlreadyInRoom) {
        client.leave(CloseCodes.USER_ALREADY_JOINED)
        return
      } else if (this.state.gameStartedAt != null) {
        client.leave(CloseCodes.GAME_ALREADY_STARTED)
        return
      } else if (userProfile?.banned) {
        client.leave(CloseCodes.USER_BANNED)
        return
      } else if (this.metadata.blacklist.includes(user.uid)) {
        client.leave(CloseCodes.USER_KICKED)
        return
      } else if (
        this.metadata.whitelist &&
        this.metadata.whitelist.length > 0 &&
        !this.metadata.whitelist.includes(user.uid)
      ) {
        client.leave(CloseCodes.USER_NOT_WHITELISTED)
        return
      } else {
        return user
      }
    } catch (error) {
      logger.error(error)
      client.leave(CloseCodes.ABNORMAL_CLOSURE)
    }
  }

  async onJoin(
    client: Client<{ auth: UserRecord }>,
    options: any,
    auth: UserRecord | undefined
  ) {
    if (auth) {
      /*logger.info(
        `${auth.displayName} ${client.sessionId} join preparation room`
      )*/
      await this.dispatcher.dispatch(new OnJoinCommand(), {
        client,
        options,
        auth
      })
    }
  }

  async onDrop(client: Client, code: number) {
    try {
      /*if (client.auth && client.auth.displayName) {
        logger.info(
          `${client.auth.displayName} ${client.sessionId} is leaving preparation room`
        )
      }*/
      this.state.abortOnPlayerLeave?.abort()
      // allow disconnected client to reconnect into this room until 10 seconds
      await this.allowReconnection(client, 10)
    } catch (e) {
      /*if (client && client.auth && client.auth.displayName) {
        logger.info(`${client.auth.displayName} left preparation room`)
      }*/
    }
  }

  async onLeave(client: Client, code: number) {
    const consented = code === CloseCode.CONSENTED
    /*if (client.auth && client.auth.displayName) {
        logger.info(
          `${client.auth.displayName} ${client.sessionId} leave preparation room`
        )
      }*/
    if (this.state.gameStartedAt === null) {
      this.state.abortOnPlayerLeave?.abort()
    }
    this.dispatcher.dispatch(new OnLeaveCommand(), { client, consented })
  }

  onDispose() {
    logger.info("Dispose preparation room", this.roomId)
    this.dispatcher.stop()
  }

  onGameStart({
    gameId,
    preparationId
  }: {
    gameId: string
    preparationId: string
  }) {
    if (this.roomId === preparationId) {
      this.lock()
      this.setGameStarted(new Date().toISOString())
      //logger.debug("game start", game.roomId)
      this.broadcast(Transfer.GAME_START, gameId)
    }
  }

  onRoomDeleted(roomId) {
    if (this.roomId === roomId) {
      this.autoStartTimeout?.clear()
      this.disconnect(CloseCodes.ROOM_DELETED)
    }
  }

  updatePlayersInfo() {
    this.setMetadata({
      ...this.metadata,
      playersInfo: [...this.state.users.values()].map(
        (u) => `${u.name} [${u.elo}]`
      )
    })
  }
}

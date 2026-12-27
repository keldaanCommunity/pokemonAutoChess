import { Dispatcher } from "@colyseus/command"
import {
  type Client,
  type IRoomCache,
  matchMaker,
  Room,
  subscribeLobby
} from "colyseus"
import { CronJob } from "cron"
import { getAuth, type UserRecord } from "firebase-admin/auth"
import {
  INACTIVITY_TIMEOUT,
  MAX_CONCURRENT_PLAYERS_ON_LOBBY,
  MAX_CONCURRENT_PLAYERS_ON_SERVER,
  TOURNAMENT_CLEANUP_DELAY,
  TOURNAMENT_REGISTRATION_TIME
} from "../config"
import Message from "../models/colyseus-models/message"
import { TournamentSchema } from "../models/colyseus-models/tournament"
import ChatV2 from "../models/mongo-models/chat-v2"
import Tournament from "../models/mongo-models/tournament"
import UserMetadata, {
  toLeanUserMetadata
} from "../models/mongo-models/user-metadata"
import { discordService } from "../services/discord"
import { notificationsService } from "../services/notifications"
import { setPlannedRestart } from "../services/planned-restart"
import { publishServerAnnouncement } from "../services/server-announcement"
import { type Emotion, Role, type Title, Transfer } from "../types"
import { CloseCodes } from "../types/enum/CloseCodes"
import type { GameMode } from "../types/enum/Game"
import type { Language } from "../types/enum/Language"
import {
  MaintenanceOrder,
  type MaintenanceOrderMessage
} from "../types/enum/MaintenanceOrder"
import type { ITournament } from "../types/interfaces/Tournament"
import type { IUserMetadataMongo } from "../types/interfaces/UserMetadata"
import {
  type IServerAnnouncement,
  SERVER_ANNOUNCEMENT_CHANNEL,
  SERVER_ANNOUNCEMENTS
} from "../types/strings/ServerAnnouncement"
import { formatEnglishDate } from "../utils/date"
import { logger } from "../utils/logger"
import {
  BanUserCommand,
  ChangeAvatarCommand,
  ChangeNameCommand,
  ChangeTitleCommand,
  ChoosePalCommand,
  DeleteAccountCommand,
  DeleteRoomCommand,
  GiveBoostersCommand,
  GiveRoleCommand,
  GiveTitleCommand,
  JoinOrOpenRoomCommand,
  OnJoinCommand,
  OnLeaveCommand,
  OnNewMessageCommand,
  RemoveMessageCommand,
  SelectLanguageCommand,
  UnbanUserCommand
} from "./commands/lobby-commands"
import {
  CreateTournamentLobbiesCommand,
  DeleteTournamentCommand,
  EndTournamentMatchCommand,
  NextTournamentStageCommand,
  OnCreateTournamentCommand,
  ParticipateInTournamentCommand,
  RemakeTournamentLobbyCommand
} from "./commands/tournament-commands"
import LobbyState from "./states/lobby-state"

export default class CustomLobbyRoom extends Room {
  state = new LobbyState()
  unsubscribeLobby: (() => void) | undefined
  rooms: IRoomCache[] | undefined
  dispatcher: Dispatcher<this>
  tournamentCronJobs: Map<string, CronJob> = new Map<string, CronJob>()
  cleanUpCronJobs: CronJob[] = []
  users: Map<string, IUserMetadataMongo> = new Map<string, IUserMetadataMongo>()

  constructor() {
    super()
    this.dispatcher = new Dispatcher(this)
  }

  messages = {
    "search-by-id": async (client: Client, uid: string) => {
      return await UserMetadata.findOne({ uid })
    }
  }

  removeRoom(index: number, roomId: string) {
    // remove room listing data
    if (index !== -1) {
      this.rooms?.splice(index, 1)

      this.clients.forEach((client) => {
        client.send(Transfer.REMOVE_ROOM, roomId)
      })
    }
  }

  addRoom(roomId: string, data: IRoomCache) {
    // append room listing data
    this.rooms?.push(data)

    this.clients.forEach((client) => {
      client.send(Transfer.ADD_ROOM, [roomId, data])
    })
  }

  changeRoom(index: number, roomId: string, data: IRoomCache) {
    if (this.rooms) {
      const previousData = this.rooms[index]

      // replace room listing data
      this.rooms[index] = data

      this.clients.forEach((client) => {
        if (previousData && !data) {
          client.send(Transfer.REMOVE_ROOM, roomId)
        } else if (data) {
          client.send(Transfer.ADD_ROOM, [roomId, data])
        }
      })
    }
  }

  async onCreate(): Promise<void> {
    logger.info("create lobby", this.roomId)
    this.autoDispose = false
    this["_listing"].unlisted = true

    this.clock.setInterval(async () => {
      const ccu = await matchMaker.stats.getGlobalCCU()
      this.state.ccu = ccu
    }, 1000)

    this.unsubscribeLobby = await subscribeLobby((roomId, data) => {
      if (this.rooms) {
        const roomIndex = this.rooms?.findIndex(
          (room) => room.roomId === roomId
        )

        if (!data) {
          this.removeRoom(roomIndex, roomId)
        } else if (roomIndex === -1) {
          this.addRoom(roomId, data)
        } else {
          this.changeRoom(roomIndex, roomId, data)
        }
      }
    })

    this.rooms = await matchMaker.query({ private: false, unlisted: false })

    this.onMessage(
      Transfer.REQUEST_ROOM,
      async (client, gameMode: GameMode) => {
        this.dispatcher.dispatch(new JoinOrOpenRoomCommand(), {
          client,
          gameMode
        })
      }
    )

    this.onMessage(Transfer.DELETE_ROOM, (client, roomId) => {
      logger.info(Transfer.DELETE_ROOM, this.roomName)
      try {
        this.dispatcher.dispatch(new DeleteRoomCommand(), { client, roomId })
      } catch (error) {
        logger.error(error)
      }
    })

    this.onMessage(
      Transfer.SELECT_LANGUAGE,
      async (client, message: Language) => {
        this.dispatcher.dispatch(new SelectLanguageCommand(), {
          client,
          message
        })
      }
    )

    this.onMessage(
      Transfer.SELECT_PAL,
      async (client, playerUid: string | null) => {
        this.dispatcher.dispatch(new ChoosePalCommand(), {
          client,
          playerUid
        })
      }
    )

    this.onMessage(
      Transfer.UNBAN,
      (client, { uid, reason }: { uid: string; reason: string }) => {
        this.dispatcher.dispatch(new UnbanUserCommand(), {
          client,
          uid,
          reason
        })
      }
    )

    this.onMessage(
      Transfer.BAN,
      (client, { uid, reason }: { uid: string; reason: string }) => {
        this.dispatcher.dispatch(new BanUserCommand(), {
          client,
          uid,
          reason
        })
      }
    )

    this.onMessage(Transfer.NEW_MESSAGE, (client, message) => {
      this.dispatcher.dispatch(new OnNewMessageCommand(), { client, message })
    })

    this.onMessage(
      Transfer.REMOVE_MESSAGE,
      (client, message: { id: string }) => {
        this.dispatcher.dispatch(new RemoveMessageCommand(), {
          client,
          messageId: message.id
        })
      }
    )

    this.onMessage(
      Transfer.NEW_TOURNAMENT,
      (client, message: { name: string; startDate: string }) => {
        this.dispatcher.dispatch(new OnCreateTournamentCommand(), {
          client,
          name: message.name,
          startDate: message.startDate
        })
      }
    )

    this.onMessage(
      Transfer.DELETE_TOURNAMENT,
      (client, message: { id: string }) => {
        this.dispatcher.dispatch(new DeleteTournamentCommand(), {
          client,
          tournamentId: message.id
        })
      }
    )

    this.onMessage(
      Transfer.REMAKE_TOURNAMENT_LOBBY,
      async (client, message: { tournamentId: string; bracketId: string }) => {
        if (message.bracketId === "all") {
          // delete all ongoing games
          await this.dispatcher.dispatch(new DeleteRoomCommand(), {
            client,
            tournamentId: message.tournamentId,
            bracketId: message.bracketId
          })
          this.dispatcher.dispatch(new CreateTournamentLobbiesCommand(), {
            client,
            tournamentId: message.tournamentId
          })
        } else {
          // delete ongoing game
          await this.dispatcher.dispatch(new DeleteRoomCommand(), {
            client,
            tournamentId: message.tournamentId,
            bracketId: message.bracketId
          })

          // recreate lobby
          this.dispatcher.dispatch(new RemakeTournamentLobbyCommand(), {
            client,
            tournamentId: message.tournamentId,
            bracketId: message.bracketId
          })
        }
      }
    )

    this.onMessage(
      Transfer.PARTICIPATE_TOURNAMENT,
      (client, message: { tournamentId: string; participate: boolean }) => {
        this.dispatcher.dispatch(new ParticipateInTournamentCommand(), {
          client,
          tournamentId: message.tournamentId,
          participate: message.participate
        })
      }
    )

    this.onMessage(
      Transfer.GIVE_BOOSTER,
      (
        client,
        { uid, numberOfBoosters }: { uid: string; numberOfBoosters: number }
      ) => {
        this.dispatcher.dispatch(new GiveBoostersCommand(), {
          client,
          uid,
          numberOfBoosters: Number(numberOfBoosters) || 1
        })
      }
    )

    this.onMessage(
      Transfer.GIVE_TITLE,
      (client, { uid, title }: { uid: string; title: Title }) => {
        this.dispatcher.dispatch(new GiveTitleCommand(), { client, uid, title })
      }
    )

    this.onMessage(Transfer.DELETE_ACCOUNT, (client) => {
      this.dispatcher.dispatch(new DeleteAccountCommand(), { client })
    })

    this.onMessage(
      Transfer.MAINTENANCE,
      (client, message: MaintenanceOrderMessage) => {
        const u = this.users.get(client.auth.uid)
        if (u && u.role === Role.ADMIN) {
          this.presence.publish("maintenance", {
            userId: client.auth.uid,
            ...message
          })
        }
      }
    )

    this.onMessage(
      Transfer.SET_ROLE,
      (client, { uid, role }: { uid: string; role: Role }) => {
        this.dispatcher.dispatch(new GiveRoleCommand(), { client, uid, role })
      }
    )

    this.onMessage(Transfer.CHANGE_NAME, (client, message) => {
      this.dispatcher.dispatch(new ChangeNameCommand(), {
        client,
        name: message.name
      })
    })

    this.onMessage(Transfer.SET_TITLE, (client, title: Title | "") => {
      this.dispatcher.dispatch(new ChangeTitleCommand(), { client, title })
    })

    // Handle notification acknowledgment from client
    this.onMessage(
      Transfer.NOTIFICATION_SEEN,
      (client, notificationId: string) => {
        if (client.auth) {
          notificationsService.clearNotification(
            client.auth.uid,
            notificationId
          )
        }
      }
    )

    this.onMessage(
      Transfer.CHANGE_AVATAR,
      (
        client,
        {
          index,
          emotion,
          shiny
        }: { index: string; emotion: Emotion; shiny: boolean }
      ) => {
        this.dispatcher.dispatch(new ChangeAvatarCommand(), {
          client,
          index,
          emotion,
          shiny
        })
      }
    )

    this.presence.subscribe(
      "tournament-match-end",
      ({
        tournamentId,
        bracketId,
        players
      }: {
        tournamentId: string
        bracketId: string
        players: { id: string; rank: number }[]
      }) => {
        this.dispatcher.dispatch(new EndTournamentMatchCommand(), {
          tournamentId,
          bracketId,
          players
        })
      }
    )

    this.presence.subscribe(
      SERVER_ANNOUNCEMENT_CHANNEL,
      (announcement: IServerAnnouncement) =>
        this.state.addAnnouncement(
          announcement.i18nKey,
          announcement.i18nParams,
          announcement.payload
        )
    )

    this.presence.subscribe("notification-added", (notif) =>
      notificationsService.onNotificationAdded(notif)
    )

    this.presence.subscribe(
      "pending-game-changed",
      ({ userId, gameId }: { userId: string; gameId: string | null }) => {
        this.clients.forEach((c) => {
          if (c.auth?.uid === userId) {
            /*
            If a user connected to the lobby has left a game without surrendering,
            the pending game is stored by pending-game-manager and the user gets
            a reconnection prompt modal
            If gameId is null, that prompt is removed
            */
            c.send(Transfer.RECONNECT_PROMPT, gameId)
          }
        })
      }
    )

    this.presence.subscribe(
      "maintenance",
      async (message: { userId: string } & MaintenanceOrderMessage) => {
        const { userId, order } = message
        const client = this.clients.find((c) => c.auth && c.auth.uid === userId)
        const notify = (msg: string) =>
          notificationsService.addNotification(userId, "info", msg, client)

        if (order === MaintenanceOrder.SCHEDULE_RESTART) {
          try {
            const { date, reason } = await setPlannedRestart(
              this.presence,
              message.params
            )
            discordService.announcePlannedRestart(date, reason)
            publishServerAnnouncement(
              SERVER_ANNOUNCEMENTS.PLANNED_RESTART,
              { date, reason },
              `Servers are planned to restart on ${formatEnglishDate(date)} for the following reason: ${reason}. Follow #server-status on Discord for more information.`
            )
          } catch (error) {
            logger.error(error)
            client?.send(Transfer.ALERT, "Invalid restart date or reason")
          }
        } else if (order === MaintenanceOrder.HEAP_SNAPSHOT) {
          notify("Heap snapshot written")
        } else if (order === MaintenanceOrder.FETCH_LEADERBOARDS) {
          notify("Leaderboards refreshed")
        } else if (order === MaintenanceOrder.FETCH_META_REPORTS) {
          notify("Meta reports refreshed")
        } else if (order === MaintenanceOrder.REFRESH_SPRITE_GAP_DATA) {
          notify("Sprite gap data refreshed")
        } else if (order === MaintenanceOrder.REFRESH_TWITCH_STREAMS) {
          notify("Twitch streams refreshed")
        } else if (order === MaintenanceOrder.REFRESH_TWITCH_BLACKLIST) {
          notify("Twitch streams blacklist refreshed")
        }
      }
    )

    this.initCronJobs()
    //this.fetchChat()
    this.fetchTournaments()
  }

  async onAuth(client: Client, options, context): Promise<UserRecord> {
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
      logger.error(`Error on authentication on lobby room`, error)
      throw error // https://docs.colyseus.io/community/deny-player-join-a-room/
    }
  }

  async onJoin(client: Client) {
    // onReconnect replays this hook. The room already holds the user's document from
    // the original join (cleared again by OnLeaveCommand), so reuse it rather than
    // re-fetching the full profile - pokemonCollection included - on every refresh.
    const user =
      this.users.get(client.auth.uid) ??
      (await this.loadUserMetadata(client.auth.uid))
    try {
      if (user?.banned) {
        throw new Error("Account banned")
      } else if (
        (this.state.ccu > MAX_CONCURRENT_PLAYERS_ON_SERVER ||
          this.clients.length > MAX_CONCURRENT_PLAYERS_ON_LOBBY) &&
        user?.role !== Role.ADMIN &&
        user?.role !== Role.MODERATOR
      ) {
        throw new Error(
          "This server is currently at maximum capacity. Please try again later or join another server."
        )
      }
    } catch (error) {
      //logger.info(error)
      // biome-ignore lint/complexity/noUselessCatch: keep the option to log the error if needed
      throw error // https://docs.colyseus.io/community/deny-player-join-a-room/
    }

    this.dispatcher.dispatch(new OnJoinCommand(), { client, user })
  }

  private async loadUserMetadata(
    uid: string
  ): Promise<IUserMetadataMongo | null> {
    const leanUser = await UserMetadata.findOne({ uid }).lean()
    return leanUser ? toLeanUserMetadata(leanUser) : null
  }

  async onDrop(client: Client, code: number) {
    try {
      // allow reconnection for 30 seconds
      await this.allowReconnection(client, 30)
    } catch (e) {
      /*if (client && client.auth && client.auth.displayName) {
        logger.info(`${client.auth.displayName} left lobby room`)
      }*/
    }
  }

  async onReconnect(client: Client) {
    // if reconnected, trigger the onJoin logic again to send them the initial data
    this.onJoin(client)
  }

  async onLeave(client: Client, code: number) {
    this.dispatcher.dispatch(new OnLeaveCommand(), { client })
  }

  onDispose() {
    try {
      logger.info("dispose lobby")
      this.dispatcher.stop()
      this.cleanUpCronJobs.forEach((j) => j.stop())
      if (this.unsubscribeLobby) {
        this.unsubscribeLobby()
      }
    } catch (error) {
      logger.error(error)
    }
  }

  async fetchChat() {
    try {
      const messages = await ChatV2.find({
        time: { $gt: Date.now() - 86400000 }
      })
      if (messages) {
        messages.forEach((message) => {
          this.state.messages.push(
            new Message(
              message.id,
              message.payload,
              message.authorId,
              message.author,
              message.avatar,
              message.time
            )
          )
        })
      }
    } catch (error) {
      logger.error(error)
    }
  }

  async fetchTournaments() {
    try {
      const tournaments = await Tournament.find().exec()
      if (tournaments) {
        this.state.tournaments.clear()
        tournaments.forEach(async (tournament) => {
          const startDate = new Date(tournament.startDate)

          if (
            tournament.finished &&
            Date.now() > startDate.getTime() + TOURNAMENT_CLEANUP_DELAY
          ) {
            logger.debug(`Deleted old tournament ${tournament.name}`)
            await Tournament.findByIdAndDelete(tournament.id)
            return
          }

          this.state.tournaments.push(
            new TournamentSchema(
              tournament.id,
              tournament.name,
              tournament.startDate,
              tournament.players,
              tournament.brackets,
              tournament.finished
            )
          )

          if (
            startDate.getTime() > Date.now() &&
            this.tournamentCronJobs.has(tournament.id) === false
          ) {
            logger.debug(
              "Start tournament cron job for",
              new Date(tournament.startDate)
            )
            this.tournamentCronJobs.set(
              tournament.id,
              CronJob.from({
                cronTime: startDate,
                onTick: () => this.startTournament(tournament),
                start: true
              })
            )

            if (
              Date.now() <
              startDate.getTime() - TOURNAMENT_REGISTRATION_TIME
            ) {
              logger.debug(
                "Start tournament registrations opening cron job for",
                new Date(startDate.getTime() - TOURNAMENT_REGISTRATION_TIME)
              )
              CronJob.from({
                cronTime: new Date(
                  startDate.getTime() - TOURNAMENT_REGISTRATION_TIME
                ),
                onTick: () =>
                  this.state.addAnnouncement(
                    SERVER_ANNOUNCEMENTS.TOURNAMENT_REGISTRATION_OPEN,
                    { name: tournament.name },
                    `${tournament.name} is starting in one hour. Tournament registration is now open in the Tournament tab.`
                  ),
                start: true
              })
            }
          }
        })
      }
    } catch (error) {
      logger.error(error)
    }
  }

  startTournament(tournament: ITournament) {
    logger.info(`Start tournament ${tournament.name}`)
    this.dispatcher.dispatch(new NextTournamentStageCommand(), {
      tournamentId: tournament.id
    })
  }

  initCronJobs() {
    logger.debug("init lobby cron jobs")

    if (process.env.NODE_APP_INSTANCE || process.env.MODE === "dev") {
      const staleJob = CronJob.from({
        cronTime: "*/1 * * * *", // every minute
        timeZone: "Europe/Paris",
        onTick: async () => {
          logger.debug(`Auto clean up stale rooms`)
          const query = await matchMaker.query({
            // query all the available rooms
            private: false,
            unlisted: false
          })

          query.forEach((data) => {
            if (!this.rooms?.map((r) => r.roomId).includes(data.roomId)) {
              // if the query room was not in this.rooms, add it
              this.addRoom(data.roomId, data)
            }
          })
          // a copy: removeRoom() splices this.rooms
          for (const room of [...(this.rooms ?? [])]) {
            const { type, gameStartedAt } = room.metadata ?? {}
            const age = gameStartedAt
              ? Date.now() - new Date(gameStartedAt).getTime()
              : 0
            const ended =
              (type === "preparation" && age > 60000) ||
              (type === "game" && age > 86400000)
            // the query is a snapshot: the room may be listed again by now
            const gone =
              !query.some((r) => r.roomId === room.roomId) &&
              !(await matchMaker.driver.has(room.roomId))

            if (ended) this.presence.hdel("roomcaches", room.roomId)
            if (ended || gone) {
              this.removeRoom(
                this.rooms!.findIndex((r) => r.roomId === room.roomId),
                room.roomId
              )
            }
          }
        },
        start: true
      })

      this.cleanUpCronJobs.push(staleJob)

      const afkJob = CronJob.from({
        cronTime: "*/1 * * * *", // every minute
        timeZone: "Europe/Paris",
        onTick: async () => {
          logger.debug("checking inactive users")
          this.clients.forEach((c) => {
            if (
              c.userData?.joinedAt &&
              c.userData?.joinedAt < Date.now() - INACTIVITY_TIMEOUT
            ) {
              //logger.info("disconnected user for inactivity", c.id)
              c.leave(CloseCodes.USER_INACTIVE)
            }
          })
        },
        start: true
      })
      this.cleanUpCronJobs.push(afkJob)
    }
  }
}

import { ArraySchema, Schema, type } from "@colyseus/schema"
import Message from "../../models/colyseus-models/message"
import { TournamentSchema } from "../../models/colyseus-models/tournament"
import chatV2 from "../../models/mongo-models/chat-v2"
import tournament from "../../models/mongo-models/tournament"
import type { ITournament } from "../../types/interfaces/Tournament"
import type { ServerAnnouncementKey } from "../../types/strings/ServerAnnouncement"
import { logger } from "../../utils/logger"

export default class LobbyState extends Schema {
  @type([Message]) messages = new ArraySchema<Message>()
  @type([TournamentSchema]) tournaments = new ArraySchema<TournamentSchema>()
  @type("number") ccu = 0

  addMessage(
    payload: string,
    authorId: string,
    author: string,
    avatar: string,
    i18n?: { key: string; params: string }
  ) {
    const id = crypto.randomUUID()
    const time = Date.now()
    const i18nKey = i18n?.key ?? ""
    const i18nParams = i18n?.params ?? ""
    const message = new Message(
      id,
      payload,
      authorId,
      author,
      avatar,
      time,
      i18nKey,
      i18nParams
    )
    this.messages.push(message)
    if (author) {
      chatV2.create({
        id: id,
        payload: payload,
        authorId: authorId,
        author: author,
        avatar: avatar,
        time: time,
        i18nKey,
        i18nParams
      })
    }
  }

  removeMessage(id: string) {
    chatV2.deleteMany({ id: id }).then((result) => {
      //logger.debug("deleted message id", id, result)
      const messageIndex = this.messages.findIndex((m) => m.id === id)
      if (messageIndex !== -1) {
        this.messages.splice(messageIndex, 1)
      }
    })
  }

  removeMessages(authorId: string) {
    let i = this.messages.length
    while (i--) {
      if (this.messages[i]?.authorId === authorId) {
        this.messages.splice(i, 1)
      }
    }
    chatV2.deleteMany({ authorId: authorId })
  }

  addAnnouncement(
    i18nKey: ServerAnnouncementKey,
    i18nParams: Record<string, string> | string,
    payload: string
  ) {
    this.addMessage(payload, "server", "Server Announcement", "0294/Joyous", {
      key: i18nKey,
      params:
        typeof i18nParams === "object" ? JSON.stringify(i18nParams) : i18nParams
    })
  }

  async createTournament(name: string, startDate: string) {
    const id = crypto.randomUUID()
    logger.debug(`creating tournament id ${id}`)
    return tournament.create({
      id,
      name,
      startDate,
      brackets: new Map(),
      players: new Map(),
      finished: false
    } as unknown as Partial<ITournament>)
  }

  removeTournament(id: string) {
    tournament.findByIdAndDelete(id).then((result) => {
      logger.debug(`deleted tournament id ${id}`)
      const tournamentIndex = this.tournaments.findIndex((m) => m.id === id)
      if (tournamentIndex !== -1) {
        this.tournaments.splice(tournamentIndex, 1)
      }
    })
  }
}

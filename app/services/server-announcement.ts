import { matchMaker } from "colyseus"
import {
  SERVER_ANNOUNCEMENT_CHANNEL,
  type ServerAnnouncementKey
} from "../types/strings/ServerAnnouncement"

export function publishServerAnnouncement(
  i18nKey: ServerAnnouncementKey,
  params: Record<string, string>,
  payload: string
) {
  matchMaker.presence.publish(SERVER_ANNOUNCEMENT_CHANNEL, {
    payload,
    i18nKey,
    i18nParams: JSON.stringify(params)
  })
}

import type { Room } from "@colyseus/sdk"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  type IServerAnnouncement,
  SERVER_ANNOUNCEMENT_CHANNEL
} from "../../../../../types/strings/ServerAnnouncement"
import { formatDate } from "../../utils/date"
import "./server-announcement-notification.css"

export const ServerAnnouncementNotification = ({
  room
}: {
  room: Room | undefined
}) => {
  const { t } = useTranslation()
  const [announcement, setAnnouncement] = useState<IServerAnnouncement | null>(
    null
  )

  useEffect(() => {
    if (!room) return
    const unsubscribe = room.onMessage(
      SERVER_ANNOUNCEMENT_CHANNEL,
      setAnnouncement
    )
    return unsubscribe
  }, [room])

  if (!announcement) return null

  let message =
    typeof announcement === "string" ? announcement : announcement.payload
  if (
    typeof announcement !== "string" &&
    announcement.i18nKey &&
    announcement.i18nParams
  ) {
    try {
      const params = JSON.parse(announcement.i18nParams) as Record<
        string,
        string
      >
      if (params.date) {
        params.date = formatDate(new Date(params.date), {
          dateStyle: "medium",
          timeStyle: "short"
        })
      }
      message = t(
        announcement.i18nKey,
        params as { date: string; reason: string }
      )
    } catch {
      message = announcement.payload
    }
  }

  return (
    <div
      className="server-announcement-notification my-box"
      role="status"
      aria-live="polite"
    >
      <span>{message}</span>
      <button
        type="button"
        aria-label="Dismiss announcement"
        onClick={() => setAnnouncement(null)}
      >
        ×
      </button>
    </div>
  )
}

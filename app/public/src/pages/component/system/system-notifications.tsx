import type { Room } from "@colyseus/sdk"
import { ConnectionStatusNotification } from "./connection-status-notification"
import { ServerAnnouncementNotification } from "./server-announcement-notification"
import "./system-notifications.css"

export const SystemNotifications = ({
  room
}: {
  room: Room | undefined
}) => {
  return (
    <div className="system-notifications">
      <ConnectionStatusNotification />
      <ServerAnnouncementNotification room={room} />
    </div>
  )
}

import { useCallback, useMemo } from "react"
import { useAppSelector } from "../../../hooks"
import { LocalStoreKeys, useLocalStore } from "../../utils/store"

const EMPTY_IDS: string[] = []

export function useUnreadAnnouncements() {
  const messages = useAppSelector((state) => state.lobby.messages)
  const [storedReadIds, setReadIds] = useLocalStore<string[]>(
    LocalStoreKeys.ANNOUNCEMENTS_READ,
    EMPTY_IDS,
    Infinity
  )
  const readIds = Array.isArray(storedReadIds) ? storedReadIds : EMPTY_IDS

  const announcementIds = useMemo(
    () => messages.map((message) => message.id),
    [messages]
  )

  const unreadIds = useMemo(
    () => announcementIds.filter((id) => !readIds.includes(id)),
    [announcementIds, readIds]
  )

  const markAsRead = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return
      setReadIds([...new Set([...readIds, ...ids])])
    },
    [readIds, setReadIds]
  )

  return { unreadIds, markAsRead }
}

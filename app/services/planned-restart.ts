import type { Presence } from "@colyseus/core"
import { logger } from "../utils/logger"

export interface IPlannedRestart {
  date: string // ISO 8601
  reason: string
}

export const PLANNED_RESTART_PRESENCE_KEY = "planned_restart"
export const RESTART_WARNING_WINDOW_MS = 45 * 60 * 1000 // 45 minutes

export function isValidPlannedRestart(
  restart: IPlannedRestart | null | undefined
): restart is IPlannedRestart {
  return (
    typeof restart?.date === "string" &&
    typeof restart?.reason === "string" &&
    restart.reason.trim().length > 0 &&
    Number.isFinite(new Date(restart.date).getTime()) &&
    new Date(restart.date).getTime() > Date.now()
  )
}

export function isRestartWithinWarningWindow(
  restart: IPlannedRestart | null
): boolean {
  if (!restart) return false
  const delay = new Date(restart.date).getTime() - Date.now()
  return delay > 0 && delay <= RESTART_WARNING_WINDOW_MS
}

export async function setPlannedRestart(
  presence: Presence,
  restart: IPlannedRestart
): Promise<IPlannedRestart> {
  if (!isValidPlannedRestart(restart)) {
    throw new Error("Invalid planned restart date or reason")
  }
  const normalized: IPlannedRestart = {
    date: new Date(restart.date).toISOString(),
    reason: restart.reason.trim()
  }
  const ttlSeconds = Math.max(
    60,
    Math.ceil((new Date(normalized.date).getTime() - Date.now()) / 1000) + 3600
  )
  await presence.setex(
    PLANNED_RESTART_PRESENCE_KEY,
    JSON.stringify(normalized),
    ttlSeconds
  )
  return normalized
}

export async function getPlannedRestart(
  presence: Presence
): Promise<IPlannedRestart | null> {
  try {
    const raw = await presence.get(PLANNED_RESTART_PRESENCE_KEY)
    if (!raw || typeof raw !== "string") return null
    const parsed = JSON.parse(raw) as IPlannedRestart
    if (isValidPlannedRestart(parsed)) return parsed
    presence.del(PLANNED_RESTART_PRESENCE_KEY)
  } catch (error) {
    logger.error(error)
  }
  return null
}

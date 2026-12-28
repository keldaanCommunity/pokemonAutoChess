export const SERVER_ANNOUNCEMENT_CHANNEL = "server-announcement"

export const SERVER_ANNOUNCEMENTS = {
  PLANNED_RESTART: "server_announcement.planned_restart_message",
  PLANNED_RESTART_ROOM_WARNING:
    "server_announcement.planned_restart_room_warning_message",
  TOURNAMENT_PLANNED: "server_announcement.tournament_planned",
  TOURNAMENT_REGISTRATION_OPEN:
    "server_announcement.tournament_registration_open",
  TOURNAMENT_STAGE_START: "server_announcement.tournament_stage_start",
  TOURNAMENT_WINNER: "server_announcement.tournament_winner",
  POKEPALS_WINNERS: "server_announcement.pokepals_winners",
  EXPEDITIONS_WINNERS: "server_announcement.expeditions_winners",
  VICTORY_ROAD_START: "server_announcement.victory_road_start",
  EXPEDITIONS_START: "server_announcement.expeditions_start",
  POKEPALS_START: "server_announcement.pokepals_start",
  RAINBOW_PEAK_START: "server_announcement.rainbow_peak_start",
  VICTORY_ROAD_WINNER: "server_announcement.victory_road_winner",
  RAINBOW_PEAK_WINNER: "server_announcement.rainbow_peak_winner"
} as const

export type ServerAnnouncementKey =
  (typeof SERVER_ANNOUNCEMENTS)[keyof typeof SERVER_ANNOUNCEMENTS]

export interface IServerAnnouncement {
  payload: string
  i18nKey: ServerAnnouncementKey
  i18nParams: string
}

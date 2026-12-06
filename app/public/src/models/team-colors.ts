import type { IPlayer } from "../../../types"
import { GameMode } from "../../../types/enum/Game"

export function getTeamColors(
  players: IPlayer[],
  gameMode: string
): Map<string, string> {
  const teamColors = new Map<string, string>()
  if (gameMode === GameMode.DOUBLE_UP) {
    const teams = [...new Set(players.map((p) => p.doubleUpTeamId))]
    teams.forEach((team, i) =>
      teamColors.set(team, `var(--color-team${i + 1})`)
    )
  }
  return teamColors
}

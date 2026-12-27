import type { CSSProperties, ReactNode } from "react"
import { GamePhaseState } from "../../../../../types/enum/Game"
import { useAppSelector } from "../../../hooks"
import { formatOdds } from "../../../models/matchup-odds"
import { sortPlayersByRankAndTeam } from "../../../models/sort-players"
import { getTeamColors } from "../../../models/team-colors"
import { cc } from "../../utils/jsx"
import PokemonPortrait from "../pokemon-portrait"
import "./game-next-fight.css"

type NextFightEntry = {
  key: string
  avatar: string
  probability: number
  dead: boolean
  teamColor?: string
}

function useNextFight(playerId: string): NextFightEntry[] {
  const phase = useAppSelector((state) => state.game.phase)
  const nextFight = useAppSelector((state) => state.game.nextFight)
  const finishedFightPlayerIds = useAppSelector(
    (state) => state.game.finishedFightPlayerIds
  )
  const players = useAppSelector((state) => state.game.players)
  const gameMode = useAppSelector((state) => state.game.gameMode)

  const player = players.find((p) => p.id === playerId)
  if (!player || player.life <= 0) return []

  if (phase === GamePhaseState.FIGHT) {
    if (finishedFightPlayerIds.includes(playerId) || !player.opponentAvatar)
      return []
    const opponent = players.find((p) => p.id === player.opponentId)
    return [
      {
        key: "fight",
        avatar: player.opponentAvatar, // still set if the opponent was deleted
        probability: 1,
        dead: (opponent?.life ?? 1) <= 0
      }
    ]
  }
  if (nextFight?.kind === "pve") {
    return [
      {
        key: "pve",
        avatar: nextFight.avatar,
        probability: 1,
        dead: false
      }
    ]
  }
  if (nextFight?.kind !== "odds") return []
  const row = nextFight.odds[playerId]
  if (!row) return []
  const order = sortPlayersByRankAndTeam(players, gameMode).map((p) => p.id)
  const teamColors = getTeamColors(players, gameMode)
  return [...row]
    .sort(
      (a, b) => b.count - a.count || order.indexOf(a.id) - order.indexOf(b.id)
    )
    .map((o) => {
      const p = players.find((x) => x.id === o.id)
      return {
        key: o.id,
        avatar: p?.avatar ?? "",
        probability: o.probability,
        dead: (p?.life ?? 1) <= 0,
        teamColor: p ? teamColors.get(p.doubleUpTeamId) : undefined
      }
    })
}

export default function GameNextFight(props: {
  playerId: string
  title?: ReactNode
}) {
  const entries = useNextFight(props.playerId)
  if (entries.length === 0) return null
  return (
    <div className="game-player-detail-section">
      {props.title}
      <div className="game-next-fight-row">
        {entries.map((entry) => (
          <div
            key={entry.key}
            className={cc("game-next-fight-cell", {
              dead: entry.dead,
              team: !!entry.teamColor
            })}
            style={
              entry.teamColor
                ? ({ "--team-color": entry.teamColor } as CSSProperties)
                : undefined
            }
          >
            <PokemonPortrait
              avatar={entry.avatar}
              className="game-next-fight-portrait no-border"
            />
            <p className="game-next-fight-odds">
              {formatOdds(entry.probability)}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

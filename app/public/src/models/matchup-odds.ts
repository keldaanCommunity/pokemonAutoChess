import {
  type Matchup,
  selectDoubleUpMatchupCombinations,
  selectMatchupCombinations
} from "../../../core/matchmaking"
import { PVEStages } from "../../../models/pve-stages"
import type GameState from "../../../rooms/states/game-state"
import type { IPlayer } from "../../../types"
import { GameMode } from "../../../types/enum/Game"
import { PkmIndex } from "../../../types/enum/Pokemon"
import { SpecialGameRule } from "../../../types/enum/SpecialGameRule"
import { TownEncounters } from "../../../types/enum/TownEncounter"
import { getAvatarString } from "../../../utils/avatar"
import { schemaValues } from "../../../utils/schemas"

type OpponentOdds = {
  id: string
  count: number
  probability: number
}

export type NextFight =
  | {
      kind: "odds"
      stage: number
      odds: { [playerId: string]: OpponentOdds[] }
    }
  | { kind: "pve"; stage: number; avatar: string }

function getCountFromHistory(
  a: IPlayer,
  b: IPlayer,
  bIsGhost: boolean
): number {
  // getCount from history: Player.opponents isn't synced to the client
  const countA = a.history.filter(
    (h) => h.id === b.id || h.id === "ghost-" + b.id
  ).length
  const countB = b.history.filter(
    (h) => h.id === a.id || h.id === "ghost-" + a.id
  ).length

  if (bIsGhost) return countA
  else return countA + countB
}

function getMatchupOdds(combinations: Matchup[][]): {
  [playerId: string]: OpponentOdds[]
} {
  const tally = new Map<string, Map<string, number>>()
  const add = (player: IPlayer, opponent: IPlayer) => {
    const row = tally.get(player.id) ?? new Map<string, number>()
    row.set(opponent.id, (row.get(opponent.id) ?? 0) + 1)
    tally.set(player.id, row)
  }
  for (const combination of combinations) {
    for (const m of combination) {
      add(m.bluePlayer, m.redPlayer)
      if (!m.ghost) add(m.redPlayer, m.bluePlayer) // the ghosted player fights elsewhere
    }
  }
  const odds: { [playerId: string]: OpponentOdds[] } = {}
  tally.forEach((row, playerId) => {
    odds[playerId] = [...row].map(([id, count]) => ({
      id,
      count,
      probability: count / combinations.length
    }))
  })
  return odds
}

export function getNextFight(state: GameState): NextFight | null {
  const players = schemaValues(state.players).filter((p) => p.alive)
  const isDoubleUp = state.gameMode === GameMode.DOUBLE_UP
  const gameOver = isDoubleUp
    ? new Set(players.map((p) => p.doubleUpTeamId)).size <= 1
    : players.length <= 1
  if (gameOver) return null

  let stage = state.stageLevel
  if (stage === 0) stage = 1 // as in OnUpdatePhaseCommand
  if (stage === 17 && state.townEncounter === TownEncounters.GROVYLE) {
    stage = 19 // as in MiniGame.stop
  }
  const pveStage = PVEStages[stage]
  if (pveStage) {
    // in a town, the next PvE stage's shinyEncounter isn't rolled yet
    const shiny =
      stage === state.stageLevel
        ? state.shinyEncounter
        : state.specialGameRule === SpecialGameRule.SHINY_HUNTER &&
          pveStage.shinyChance !== undefined
    return {
      kind: "pve",
      stage,
      avatar: getAvatarString(
        PkmIndex[pveStage.avatar],
        shiny,
        pveStage.emotion
      )
    }
  }

  const combinations = isDoubleUp
    ? selectDoubleUpMatchupCombinations(players, getCountFromHistory)
    : selectMatchupCombinations(players, getCountFromHistory)
  if (combinations.length === 0) return null
  return { kind: "odds", stage, odds: getMatchupOdds(combinations) }
}

// a possible opponent never reads 0%, and an uncertain one never 100%
export function formatOdds(probability: number): string {
  if (probability > 0 && probability < 0.005) return "<1%"
  if (probability >= 0.995 && probability < 1) return ">99%"
  if (probability === 1) return ""
  return `${Math.round(probability * 100)}%`
}

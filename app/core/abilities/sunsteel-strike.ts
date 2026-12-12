import { Ability } from "../../types/enum/Ability"
import { AttackType, Team } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { AbilityStrategy } from "./ability-strategy"

export class SunsteelStrikeStrategy extends AbilityStrategy {
  requiresTarget = false
  process(pokemon: PokemonEntity, board: Board, target: null, crit: boolean) {
    super.process(pokemon, board, target, crit, true)
    const opponentTeam =
      pokemon.team === Team.BLUE_TEAM ? Team.RED_TEAM : Team.BLUE_TEAM
    const mostSurroundedCoordinate =
      pokemon.state.getMostSurroundedCoordinateAvailablePlace(
        opponentTeam,
        board
      )

    if (mostSurroundedCoordinate) {
      const originX = pokemon.positionX
      const originY = pokemon.positionY
      const ap = Math.round(pokemon.ap * (crit ? pokemon.critPower : 1))
      pokemon.broadcastAbility({
        skill: Ability.SUNSTEEL_STRIKE,
        ap,
        positionX: originX,
        positionY: originY,
        targetX: mostSurroundedCoordinate.x,
        targetY: mostSurroundedCoordinate.y,
        data: { phase: "takeoff" }
      })
      pokemon.skydiveTo(
        mostSurroundedCoordinate.x,
        mostSurroundedCoordinate.y,
        board
      )
      pokemon.commands.push(
        new DelayedCommand(() => {
          pokemon.broadcastAbility({
            skill: Ability.SUNSTEEL_STRIKE,
            ap,
            positionX: originX,
            positionY: originY,
            targetX: mostSurroundedCoordinate.x,
            targetY: mostSurroundedCoordinate.y,
            data: { phase: "fall" }
          })
        }, 500)
      )

      pokemon.commands.push(
        new DelayedCommand(() => {
          const cells = board.getAdjacentCells(
            mostSurroundedCoordinate.x,
            mostSurroundedCoordinate.y
          )
          pokemon.status.skydiving = false // ensure skydiving status is disabled to allow retalation damage

          const targets: { x: number; y: number }[] = []
          cells.forEach((cell) => {
            if (cell.value && cell.value.team !== pokemon.team) {
              targets.push({ x: cell.x, y: cell.y })
              cell.value.handleSpecialDamage(
                [40, 60, 80, 150][pokemon.stars - 1] ?? 150,
                board,
                AttackType.SPECIAL,
                pokemon,
                crit
              )
            }
          })
          pokemon.broadcastAbility({
            skill: Ability.SUNSTEEL_STRIKE,
            ap,
            positionX: mostSurroundedCoordinate.x,
            positionY: mostSurroundedCoordinate.y,
            targetX: mostSurroundedCoordinate.x,
            targetY: mostSurroundedCoordinate.y,
            data: { phase: "impact", targets }
          })
        }, 1000)
      )
    }
  }
}

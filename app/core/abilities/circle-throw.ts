import { AttackType } from "../../types/enum/Game"
import { getOrientation } from "../../utils/orientation"
import { type Board, type Cell, effectInOrientation } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { AbilityStrategy } from "./ability-strategy"

export class CircleThrowStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit, true)
    const maxHpThresholdToEject = pokemon.maxHP / 2
    const damage = [15, 30, 60, 120, 240][pokemon.stars - 1]

    pokemon.cooldown = 1000
    target.cooldown = 1000
    const freeEmptyCell = board.getSafePlaceAwayFrom(
      pokemon.positionX,
      pokemon.positionY,
      target.team
    )
    const orientation = freeEmptyCell
      ? getOrientation(
          pokemon.positionX,
          pokemon.positionY,
          freeEmptyCell.x,
          freeEmptyCell.y
        )
      : pokemon.orientation

    pokemon.broadcastAbility({ data: { orientation } })

    pokemon.commands.push(
      new DelayedCommand(() => {
        if (target.hp <= 0) {
          pokemon.pp = pokemon.maxPP
          return
        }

        let farthestEmptyCell: Cell | null = null
        let blocked = false
        effectInOrientation(board, pokemon, orientation, (cell) => {
          if (cell.value && cell.value.id !== target.id) {
            blocked = true
          } else {
            farthestEmptyCell = cell
          }
        })

        const canBeMoved = farthestEmptyCell != null && target.canBeMoved
        const willEject =
          canBeMoved &&
          !blocked &&
          !target.status.resurrection &&
          !target.status.magicBounce &&
          !target.status.protect &&
          target.maxHP < maxHpThresholdToEject

        if (willEject) {
          // eject from the board
          pokemon.broadcastAbility({
            skill: "BOARD_EJECT_ORIENTED",
            data: { orientation }
          })
          target.cooldown = 9999
          const { death } = target.handleSpecialDamage(
            9999,
            board,
            AttackType.TRUE,
            pokemon,
            crit
          )
          if (!death) {
            // force death even with shiny charm
            pokemon.state.triggerDeath(target, pokemon, board, AttackType.TRUE)
          }
        } else {
          // push as far as possible
          if (canBeMoved && farthestEmptyCell) {
            const { x, y } = farthestEmptyCell as Cell
            target.moveTo(x, y, board, true)
            target.handleSpecialDamage(
              damage,
              board,
              AttackType.SPECIAL,
              pokemon,
              crit,
              true
            )
          }
        }
      }, 500)
    )
  }
}

import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class MegaDrainStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    const animation = {
      skill: pokemon.skill,
      ap: Math.round(pokemon.ap * (crit ? pokemon.critPower : 1)),
      positionX: pokemon.positionX,
      positionY: pokemon.positionY,
      orientation: pokemon.orientation,
      targetX: target.positionX,
      targetY: target.positionY
    }
    super.process(pokemon, board, target, crit, true)
    const damage = [15, 30, 60, 120, 200][pokemon.stars - 1] ?? 200
    const adjacentCells = board.getAdjacentCells(
      pokemon.positionX,
      pokemon.positionY,
      false
    )
    let totalDamageDealt = 0
    const targets: { x: number; y: number }[] = []
    for (const cell of adjacentCells) {
      if (cell.value && cell.value.team !== pokemon.team) {
        targets.push({ x: cell.x, y: cell.y })
        const { takenDamage } = cell.value.handleSpecialDamage(
          damage,
          board,
          AttackType.SPECIAL,
          pokemon,
          crit
        )
        totalDamageDealt += takenDamage
      }
    }
    const { healReceived } = pokemon.handleHeal(
      Math.ceil(totalDamageDealt * 0.5),
      pokemon,
      0,
      false
    )
    pokemon.broadcastAbility({ ...animation, data: { targets, healReceived } })
  }
}

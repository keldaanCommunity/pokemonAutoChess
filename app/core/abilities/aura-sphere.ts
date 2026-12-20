import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import { type Board, effectInLine } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class AuraSphereStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    const positionX = pokemon.positionX
    const positionY = pokemon.positionY
    const orientation = pokemon.orientation
    const targetX = target.positionX
    const targetY = target.positionY
    const ap = Math.round(pokemon.ap * (crit ? pokemon.critPower : 1))
    const targets: { x: number; y: number }[] = []
    // The sphere flies through the whole line, up to its last board cell.
    let end = { x: targetX, y: targetY }

    super.process(pokemon, board, target, crit, true)
    const damage = [25, 50, 100, 200, 400][pokemon.stars - 1] ?? 400
    effectInLine(board, pokemon, target, (cell) => {
      end = { x: cell.x, y: cell.y }
      if (cell.value != null && cell.value.team !== pokemon.team) {
        cell.value.handleSpecialDamage(
          damage,
          board,
          AttackType.SPECIAL,
          pokemon,
          crit
        )
        cell.value.status.triggerSilence(3000, cell.value, pokemon)
        targets.push({ x: cell.x, y: cell.y })
      }
    })
    pokemon.broadcastAbility({
      skill: Ability.AURASPHERE,
      positionX,
      positionY,
      orientation,
      targetX,
      targetY,
      ap,
      data: { targets, end }
    })
  }
}

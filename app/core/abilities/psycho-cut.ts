import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import { effectInOrientation } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class PsychoCutStrategy extends AbilityStrategy {
  canCritByDefault = true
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
    // The blades fly to the last visited cell: the line's last cell, or the
    // original target when the line misses everyone and the fallback hits it.
    let end = { x: targetX, y: targetY }

    super.process(pokemon, board, target, crit, true)
    const damage = [10, 20, 40, 80, 160][pokemon.stars - 1] ?? 160
    effectInOrientation(board, pokemon, target, (cell) => {
      end = { x: cell.x, y: cell.y }
      if (cell.value != null && cell.value.team !== pokemon.team) {
        for (let i = 0; i < 3; i++) {
          cell.value.handleSpecialDamage(
            damage,
            board,
            AttackType.SPECIAL,
            pokemon,
            crit
          )
        }
        targets.push({ x: cell.x, y: cell.y })
      }
    })
    pokemon.broadcastAbility({
      skill: Ability.PSYCHO_CUT,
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

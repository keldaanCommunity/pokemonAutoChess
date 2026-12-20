import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import { chance } from "../../utils/random"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class DarkVoidStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    const targetX = target.positionX
    const targetY = target.positionY
    const ap = Math.round(pokemon.ap * (crit ? pokemon.critPower : 1))
    const targets: { x: number; y: number }[] = []

    super.process(pokemon, board, target, crit, true)
    const damage = [10, 20, 30, 60, 120][pokemon.stars - 1] ?? 120
    board.getCellsInRadius(targetX, targetY, 4, true).forEach((cell) => {
      if (cell.value && cell.value.team !== pokemon.team) {
        const enemy = cell.value
        enemy.handleSpecialDamage(
          damage,
          board,
          AttackType.SPECIAL,
          pokemon,
          crit
        )
        if (chance(0.8, pokemon)) {
          enemy.status.triggerSleep(2000, enemy)
        }
        targets.push({ x: cell.x, y: cell.y })
      }
    })
    pokemon.broadcastAbility({
      skill: Ability.DARK_VOID,
      targetX,
      targetY,
      ap,
      data: { targets }
    })
  }
}

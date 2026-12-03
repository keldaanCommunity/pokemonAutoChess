import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class NightmareStrategy extends AbilityStrategy {
  requiresTarget = false
  process(pokemon: PokemonEntity, board: Board, target: null, crit: boolean) {
    super.process(pokemon, board, target, crit, true)
    const duration =
      [2000, 4000, 6000, 10000, 30000][pokemon.stars - 1] ?? 30000
    const damage = [25, 50, 100, 150, 300][pokemon.stars - 1] ?? 300
    const targets: { x: number; y: number }[] = []

    board.forEach((x: number, y: number, enemy: PokemonEntity | undefined) => {
      if (enemy && pokemon.team != enemy.team) {
        targets.push({ x, y })
      }
    })
    pokemon.broadcastAbility({
      targetX: -1,
      targetY: -1,
      ap: Math.round(pokemon.ap * (crit ? pokemon.critPower : 1)),
      data: { targets }
    })

    board.forEach((x: number, y: number, enemy: PokemonEntity | undefined) => {
      if (enemy && pokemon.team != enemy.team) {
        if (enemy.status.hasNegativeStatus() && !enemy.status.safeguard) {
          enemy.handleSpecialDamage(
            damage,
            board,
            AttackType.SPECIAL,
            pokemon,
            crit,
            true
          )
        }
        enemy.status.triggerFatigue(duration, enemy, pokemon)
      }
    })
  }
}

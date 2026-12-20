import { AbilityConfigs } from "../../config/game/abilities"
import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import { Synergy } from "../../types/enum/Synergy"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { AbilityStrategy } from "./ability-strategy"

export class BlueFlareStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit)
    const fireLevel = pokemon.player?.synergies.get(Synergy.FIRE)
    const damage =
      ([12, 25, 50, 100][pokemon.stars - 1] ?? 100) +
      (fireLevel ?? 0) * ([10, 10, 10, 20][pokemon.stars - 1] ?? 20)

    pokemon.commands.push(
      new DelayedCommand(() => {
        const targetX = target.positionX
        const targetY = target.positionY
        const cells = board.getAdjacentCells(targetX, targetY, true)
        const targets = cells
          .filter(
            (cell) =>
              cell.value &&
              cell.value.team !== pokemon.team &&
              (cell.x !== targetX || cell.y !== targetY)
          )
          .map(({ x, y }) => ({ x, y }))

        pokemon.broadcastAbility({
          skill: "BLUE_FLARE_HIT",
          targetX,
          targetY,
          data: { targets }
        })
        cells.forEach((cell) => {
          if (cell.value && cell.value.team !== pokemon.team) {
            cell.value.handleSpecialDamage(
              damage,
              board,
              AttackType.SPECIAL,
              pokemon,
              crit
            )
          }
        })
      }, AbilityConfigs[Ability.BLUE_FLARE].impactDelay)
    )
  }
}

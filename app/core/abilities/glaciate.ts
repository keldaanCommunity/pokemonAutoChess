import { AbilityConfigs } from "../../config/game/abilities"
import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import { Synergy } from "../../types/enum/Synergy"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { AbilityStrategy } from "./ability-strategy"

export class GlaciateStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit)
    const iceSynergyLevel = pokemon.player?.synergies.get(Synergy.ICE) ?? 0
    const damage =
      ([30, 40, 50, 100][pokemon.stars - 1] ?? 100) +
      iceSynergyLevel * ([10, 10, 10, 20][pokemon.stars - 1] ?? 20)
    const ap = Math.round(pokemon.ap * (crit ? pokemon.critPower : 1))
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
          skill: "GLACIATE_HIT",
          ap,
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
      }, AbilityConfigs[Ability.GLACIATE].impactDelay)
    )
  }
}

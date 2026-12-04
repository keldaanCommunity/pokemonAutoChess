import { AbilityConfigs } from "../../config/game/abilities"
import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { AbilityStrategy } from "./ability-strategy"

export class FlowerTrickStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit)
    const damage = [15, 40, 85, 170][pokemon.stars - 1] ?? 170
    const startingCritCount = target.count.crit
    pokemon.commands.push(
      new DelayedCommand(() => {
        const currentCritCount = target.count.crit
        const numberOfCrits = currentCritCount - startingCritCount
        const enemies = board
          .getAdjacentCells(target.positionX, target.positionY, true)
          .flatMap(({ value }) =>
            value && value.team !== pokemon.team ? [value] : []
          )
        if (enemies.length > 0) {
          target.broadcastAbility({
            skill: "FLOWER_TRICK_EXPLOSION",
            positionX: target.positionX,
            positionY: target.positionY
          })
        }
        for (const enemy of enemies) {
          enemy.handleSpecialDamage(
            damage + 15 * numberOfCrits,
            board,
            AttackType.SPECIAL,
            pokemon,
            crit
          )
        }
      }, AbilityConfigs[Ability.FLOWER_TRICK].explosionDelay)
    )
  }
}

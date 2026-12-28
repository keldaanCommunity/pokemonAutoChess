import { AbilityConfigs } from "../../config/game/abilities"
import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import { min } from "../../utils/number"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { AbilityStrategy } from "./ability-strategy"

export class SacredSwordGrassStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit)
    const dashDamage = [20, 35, 50, 100][pokemon.stars - 1] ?? 100
    const slashDamage = [20, 35, 50, 100][pokemon.stars - 1] ?? 100
    const slashHealFactor = 0.5
    const { slashDelay } = AbilityConfigs[Ability.SACRED_SWORD_GRASS]

    const orientation = board.orientation(
      pokemon.positionX,
      pokemon.positionY,
      target.positionX,
      target.positionY,
      pokemon
    )
    const destination = board.getKnockBackPlace(
      target.positionX,
      target.positionY,
      orientation
    )
    if (destination) {
      pokemon.moveTo(destination.x, destination.y, board, false)
    }

    target.handleSpecialDamage(
      dashDamage,
      board,
      AttackType.TRUE,
      pokemon,
      crit
    )

    if (pokemon.count.ult % 3 === 0) {
      pokemon.commands.push(
        new DelayedCommand(() => {
          const animation = {
            skill: Ability.SACRED_SWORD_GRASS,
            ap: Math.round(pokemon.ap * (crit ? pokemon.critPower : 1)),
            positionX: pokemon.positionX,
            positionY: pokemon.positionY,
            orientation: pokemon.orientation,
            targetX: target.positionX,
            targetY: target.positionY
          }
          const targets: { x: number; y: number }[] = []
          let slashDamageDealt = 0
          for (const cell of board.getAdjacentCells(
            pokemon.positionX,
            pokemon.positionY
          )) {
            if (cell.value && cell.value.team !== pokemon.team) {
              const { takenDamage } = cell.value.handleSpecialDamage(
                slashDamage,
                board,
                AttackType.SPECIAL,
                pokemon,
                crit
              )
              if (takenDamage > 0) targets.push({ x: cell.x, y: cell.y })
              slashDamageDealt += takenDamage
            }
          }
          const { healReceived } = pokemon.handleHeal(
            slashDamageDealt * slashHealFactor,
            pokemon,
            1,
            crit
          )
          pokemon.broadcastAbility({
            ...animation,
            data: { slash: true, targets, healReceived }
          })
        }, slashDelay)
      )
      // stay in place until the slash
      pokemon.cooldown = min(slashDelay)(pokemon.cooldown)
    }
  }
}

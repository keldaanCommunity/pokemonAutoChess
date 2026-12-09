import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class LeechLifeStrategy extends AbilityStrategy {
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
    const damage = [20, 40, 80, 160][pokemon.stars - 1] ?? 160
    const { takenDamage } = target.handleSpecialDamage(
      damage,
      board,
      AttackType.SPECIAL,
      pokemon,
      crit
    )
    const { healReceived } = pokemon.handleHeal(takenDamage, pokemon, 0, false)
    pokemon.broadcastAbility({ ...animation, data: { healReceived } })
  }
}

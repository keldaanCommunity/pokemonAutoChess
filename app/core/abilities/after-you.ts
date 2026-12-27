import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { getStrongestUnit } from "../unit-score"
import { AbilityStrategy } from "./ability-strategy"

export class AfterYouStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit)
    //Gives [10,15,30,60,SP] PP and [10,15,20,40,SP] SPEED buff to the strongest closest ally.
    const ppGain = [10, 15, 30, 60][pokemon.stars - 1] ?? 60
    const speedGain = [10, 15, 20, 40][pokemon.stars - 1] ?? 40
    const nearestAllies = pokemon.state.getNearestAllies(pokemon, board)
    const strongestNearestAlly = getStrongestUnit(nearestAllies)
    if (strongestNearestAlly) {
      strongestNearestAlly.addPP(ppGain, pokemon, 1, crit)
      strongestNearestAlly.addSpeed(speedGain, pokemon, 1, crit)
    }
  }
}

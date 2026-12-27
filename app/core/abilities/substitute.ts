import PokemonFactory from "../../models/pokemon-factory"
import { Pkm } from "../../types/enum/Pokemon"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class SubstituteStrategy extends AbilityStrategy {
  requiresTarget = false
  process(pokemon: PokemonEntity, board: Board, target: null, crit: boolean) {
    super.process(pokemon, board, target, crit)
    const x = pokemon.positionX
    const y = pokemon.positionY
    const coord = pokemon.simulation.getClosestFreeCellTo(x, y, pokemon.team)
    if (coord) {
      const substitute = PokemonFactory.createPokemonFromName(
        Pkm.SUBSTITUTE,
        pokemon.player
      )
      const bonusHP = Math.round(
        ([0.5, 0.5, 0.5, 1, 1.5][pokemon.stars - 1] ?? 1.5) *
          pokemon.maxHP *
          (1 + pokemon.ap / 100) *
          (crit ? pokemon.critPower : 1)
      )
      substitute.addMaxHP(bonusHP)
      pokemon.moveTo(coord.x, coord.y, board, false)
      const substituteEntity = pokemon.simulation.addPokemon(
        substitute,
        x,
        y,
        pokemon.team,
        true
      )
      const pokemonsTargetingCaster = board.cells.filter(
        (p): p is PokemonEntity =>
          p != null &&
          (p.targetEntityId === pokemon.id ||
            (p.targetX === x && p.targetY === y))
      )

      for (const pokemonTargetingCaster of pokemonsTargetingCaster) {
        pokemonTargetingCaster.setTarget(substituteEntity)
      }
    }
  }
}

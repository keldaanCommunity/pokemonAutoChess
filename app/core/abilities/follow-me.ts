import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class FollowMeStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit)
    //Jump to a free cell far away and gain [20,40,80,150,SP] SHIELD. Enemies that were targeting the user get CHARM for [2,3,5,7] seconds.
    const cellToJump = board.getSafePlaceAwayFrom(
      pokemon.positionX,
      pokemon.positionY,
      pokemon.team
    )
    if (cellToJump) {
      const enemiesTargetingPokemon = board.cells.filter<PokemonEntity>(
        (entity): entity is PokemonEntity =>
          entity != null &&
          entity.targetEntityId === pokemon.id &&
          entity.team !== pokemon.team
      )
      const charmDuration = [2000, 3000, 5000, 7000][pokemon.stars - 1] ?? 7000
      enemiesTargetingPokemon.forEach((enemy) => {
        enemy.status.triggerCharm(charmDuration, enemy, pokemon, false)
      })
      pokemon.moveTo(cellToJump.x, cellToJump.y, board, false)
      const shield = [20, 40, 80, 150][pokemon.stars - 1] ?? 150
      pokemon.addShield(shield, pokemon, 1, crit)
    }
  }
}

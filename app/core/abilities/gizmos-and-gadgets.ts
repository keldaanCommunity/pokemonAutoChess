import { AttackType, Team } from "../../types/enum/Game"
import { DubiousGadgets } from "../../types/enum/Item"
import { pickNRandomIn, pickRandomIn } from "../../utils/random"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class GizmosAndGadgetsStrategy extends AbilityStrategy {
  requiresTarget = false
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit, true)
    // Distributes 5 random dubious tools to allies with free item slots. Each item given gives [100,SP] SHIELD to the ally receiving it.
    const nbGadgets = 5
    const allies = board.cells.filter<PokemonEntity>(
      (v): v is PokemonEntity => v != null && v.team === pokemon.team
    )
    if (allies.length === 0) return

    const itemsToGive = pickNRandomIn(DubiousGadgets, nbGadgets)
    for (const item of itemsToGive) {
      const freeAllies = allies.filter((a) => a.items.size < 3)
      const allyToGive = pickRandomIn(freeAllies)
      if (allyToGive) {
        allyToGive.addItem(item)
        allyToGive.addShield(100, pokemon, 1, crit)
        pokemon.broadcastAbility({
          targetX: allyToGive.positionX,
          targetY: allyToGive.positionY,
          data: { item }
        })
      } else {
        // If not enough free item slots, throw the items to the nearest enemy, causing them to explode and deal [100,SP] SPECIAL
        const closestEnemy = board.getClosestEnemy(
          pokemon.positionX,
          pokemon.positionY,
          pokemon.team === Team.BLUE_TEAM ? Team.RED_TEAM : Team.BLUE_TEAM
        )
        if (closestEnemy) {
          closestEnemy.handleSpecialDamage(
            100,
            board,
            AttackType.SPECIAL,
            pokemon,
            crit
          )
          pokemon.broadcastAbility({
            targetX: closestEnemy.positionX,
            targetY: closestEnemy.positionY,
            data: { item, explode: true }
          })
        }
      }
    }
  }
}

import type Player from "../../models/colyseus-models/player"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import type { Item } from "../../types/enum/Item"

export function equipItem(pokemon: Pokemon, item: Item, player: Player) {
  equipItems(pokemon, [item], player)
}

export function equipItems(pokemon: Pokemon, items: Item[], player: Player) {
  if (pokemon.canHoldItems === false) return
  for (const item of items) {
    pokemon.items.add(item)
  }
  player.updateSynergies()
}

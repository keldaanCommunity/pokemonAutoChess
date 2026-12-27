import type { Delayed } from "colyseus"
import type { Item } from "../enum/Item"

export interface Cook {
  cookingProcess: Delayed | null
  dishesMade: Item[]
  fedPokemonsId: string[]
  /** dishes made then recycled by Trubbish: gone for good, the chef can neither take them back nor give them back */
  nbDishesRecycled: number
}

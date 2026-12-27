import { Schema, type } from "@colyseus/schema"
import type { Item } from "../../types/enum/Item"
import type { PkmProposition } from "../../types/enum/Pokemon"

export type PlayerChoiceType =
  | "item"
  | "addPick"
  | "starter"
  | "unique"
  | "legendary"
  | "mission_order"
  | "wand"
  | "gifts"
  | "zmoves"
  | "form_change"

export class PlayerChoice extends Schema {
  @type("string") id: string
  @type("string") type: PlayerChoiceType
  @type(["string"]) items: Item[] = []
  @type(["string"]) pokemons: PkmProposition[] = []
  @type(["number"]) costs: number[] = []
  onChoice?: (choiceIndex: number) => void
  /** For a Z-Move choice: the unit that holds the Z-Ring, not synced */
  zMoveHolderId?: string

  constructor(args: {
    type: PlayerChoiceType
    items?: Item[]
    pokemons?: PkmProposition[]
    costs?: number[]
    onChoice?: (choiceIndex: number) => void
    zMoveHolderId?: string
  }) {
    super()
    this.id = crypto.randomUUID()
    this.type = args.type
    this.onChoice = args.onChoice
    this.zMoveHolderId = args.zMoveHolderId
    if (args.items) this.items = args.items
    if (args.pokemons) this.pokemons = args.pokemons
    if (args.costs) this.costs = args.costs
  }
}

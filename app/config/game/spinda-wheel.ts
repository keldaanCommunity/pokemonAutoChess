import { DubiousGadgets, Item, Scarves, Tools } from "../../types"
import { GiftsTier1 } from "../../types/enum/GiftShop"
import { TownEncountersList } from "../../types/enum/TownEncounter"

export interface SpindaWheelZone {
  type: string
  rewards: string[]
  weight: number
}

export const SPINDA_WHEEL = {
  size: 500,
  durationMs: 4000,
  minTurns: 6,
  colors: ["#EBE0D2", "#D96D6C"] as [string, string],
  pointerColor: "#D96D6C",
  zones: [
    {
      type: "trash",
      rewards: [Item.TRASH, Item.LEFTOVERS, Item.COIN],
      weight: 20
    },
    {
      type: "encounter",
      rewards: [...TownEncountersList],
      weight: 20
    },
    {
      type: "gold",
      rewards: [Item.BIG_NUGGET, Item.TREASURE_BOX],
      weight: 20
    },
    {
      type: "encounter",
      rewards: [...TownEncountersList],
      weight: 20
    },
    {
      type: "item",
      rewards: [...Tools, ...DubiousGadgets, ...Scarves],
      weight: 20
    },
    {
      type: "encounter",
      rewards: [...TownEncountersList],
      weight: 20
    },
    {
      type: "emera",
      rewards: [Item.EMERA],
      weight: 20
    },
    {
      type: "gifts",
      rewards: [...GiftsTier1.filter((gift) => gift !== Item.EMERA)],
      weight: 20
    }
  ] as SpindaWheelZone[]
}

export type SpindaWheelConfig = typeof SPINDA_WHEEL

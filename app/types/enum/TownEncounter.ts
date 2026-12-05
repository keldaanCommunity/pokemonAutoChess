import { keys } from "../../utils/object"
import { Pkm } from "./Pokemon"

export const TownEncounters = {
  [Pkm.KECLEON]: Pkm.KECLEON,
  [Pkm.CHANSEY]: Pkm.CHANSEY,
  [Pkm.ELECTIVIRE]: Pkm.ELECTIVIRE,
  [Pkm.XATU]: Pkm.XATU,
  [Pkm.KANGASKHAN]: Pkm.KANGASKHAN,
  [Pkm.DUSKULL]: Pkm.DUSKULL,
  [Pkm.MEOWTH]: Pkm.MEOWTH,
  [Pkm.MAROWAK]: Pkm.MAROWAK,
  [Pkm.WOBBUFFET]: Pkm.WOBBUFFET,
  [Pkm.SPINDA]: Pkm.SPINDA,
  [Pkm.REGIROCK]: Pkm.REGIROCK,
  [Pkm.MUNCHLAX]: Pkm.MUNCHLAX,
  [Pkm.SABLEYE]: Pkm.SABLEYE,
  [Pkm.CELEBI]: Pkm.CELEBI,
  [Pkm.MAKUHITA]: Pkm.MAKUHITA,
  [Pkm.CROAGUNK]: Pkm.CROAGUNK,
  [Pkm.WIGGLYTUFF]: Pkm.WIGGLYTUFF,
  [Pkm.CINCCINO]: Pkm.CINCCINO,
  [Pkm.MAGNEZONE]: Pkm.MAGNEZONE,
  [Pkm.KINGAMBIT]: Pkm.KINGAMBIT,
  [Pkm.LAPRAS]: Pkm.LAPRAS,
  [Pkm.LUDICOLO]: Pkm.LUDICOLO,
  [Pkm.CHIMECHO]: Pkm.CHIMECHO,
  [Pkm.GROVYLE]: Pkm.GROVYLE,
  [Pkm.OMANYTE]: Pkm.OMANYTE,
  [Pkm.AMPHAROS]: Pkm.AMPHAROS,
  [Pkm.DUSKNOIR]: Pkm.DUSKNOIR,
  [Pkm.AZURILL]: Pkm.AZURILL,
  [Pkm.BIDOOF]: Pkm.BIDOOF,
  [Pkm.LOUDRED]: Pkm.LOUDRED,
  [Pkm.SPOINK]: Pkm.SPOINK
} as const

export type TownEncounter = (typeof TownEncounters)[keyof typeof TownEncounters]
export const TownEncountersList = keys(TownEncounters)

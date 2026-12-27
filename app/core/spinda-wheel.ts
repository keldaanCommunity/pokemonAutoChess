import { type AtlasNodeId, AtlasTree } from "../config/game/atlas"
import { SPINDA_WHEEL, type SpindaWheelZone } from "../config/game/spinda-wheel"
import type Player from "../models/colyseus-models/player"
import type GameRoom from "../rooms/game-room"
import { openGift } from "../services/gift-shop"
import { Gifts, Item } from "../types"
import { BuriedTrash, DubiousGadgets, Scarves, Tools } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { TownEncountersList } from "../types/enum/TownEncounter"
import { isIn, removeFromArray } from "../utils/array"
import { entries } from "../utils/object"
import { pickRandomIn } from "../utils/random"
import { activateAtlasNode } from "./atlas"

export function pickSpindaWheelRewards(
  player: Player,
  zones: SpindaWheelZone[] = SPINDA_WHEEL.zones
): string[] {
  const availableEncounterNodes = entries(AtlasTree.nodes)
    .filter(
      ([nodeId, node]) =>
        node.type === "encounter" &&
        player.atlasManager.unlockedNodes.has(nodeId) === false
    )
    .map(([nodeId]) => nodeId)

  return zones.map((z) => {
    if (z.type === "encounter") {
      const pick = pickRandomIn(availableEncounterNodes) ?? Pkm.DUSKNOIR
      removeFromArray(availableEncounterNodes, pick)
      return pick.toUpperCase()
    }

    return pickRandomIn(z.rewards)
  })
}

export function getSpindaWheelSlices(
  zones: SpindaWheelZone[] = SPINDA_WHEEL.zones
) {
  const totalWeight = zones.reduce((sum, z) => sum + z.weight, 0)
  let cursor = 0
  return zones.map((z) => {
    const angle = (z.weight / totalWeight) * 360
    const start = cursor
    const end = cursor + angle
    cursor = end
    return { zone: z, start, end, angle }
  })
}

export function getSpindaRewardIndexFromAngle(
  finalAngle: number,
  zones: SpindaWheelZone[] = SPINDA_WHEEL.zones
) {
  const slices = getSpindaWheelSlices(zones)
  const landing = (360 - (finalAngle % 360) + 360) % 360
  const index = slices.findIndex((s) => landing >= s.start && landing < s.end)
  return index === -1 ? slices.length - 1 : index
}

export function getSpindaWheelResult(
  random: () => number = Math.random
): number {
  const { zones, minTurns, durationMs } = SPINDA_WHEEL
  const totalWeight = zones.reduce((sum, z) => sum + z.weight, 0)
  let roll = random() * totalWeight
  let index = zones.length - 1
  for (let i = 0; i < zones.length; i++) {
    roll -= zones[i].weight
    if (roll < 0) {
      index = i
      break
    }
  }

  const slices = getSpindaWheelSlices(zones)
  const slice = slices[index]
  const padding = slice.angle * 0.1
  const targetAngleWithin =
    slice.start + padding + random() * Math.max(slice.angle - padding * 2, 1)
  const landingOffset = (360 - targetAngleWithin + 360) % 360
  const finalAngle = minTurns * 360 + landingOffset
  return finalAngle
}

export function processSpindaReward(
  reward: string,
  player: Player,
  room: GameRoom
) {
  if (isIn(Gifts, reward)) {
    openGift(reward, player, null, room)
  } else if (
    isIn([...BuriedTrash, ...Tools, ...DubiousGadgets, ...Scarves], reward)
  ) {
    player.items.push(reward)
  } else if (reward === Item.BIG_NUGGET) {
    player.addMoney(10, true, null)
  } else if (reward === Item.TREASURE_BOX) {
    player.items.push(reward)
  } else if (isIn(TownEncountersList, reward)) {
    const node = reward.toLowerCase() as AtlasNodeId
    player.atlasManager.unlockedNodes.add(node)
    activateAtlasNode(node, player, room)
  }

  room.clock.setTimeout(() => {
    player.spindaWheel = null
  }, 2000)
}

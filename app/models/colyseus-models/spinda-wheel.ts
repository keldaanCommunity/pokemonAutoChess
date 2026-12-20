import { ArraySchema, Schema, type } from "@colyseus/schema"
import { SPINDA_WHEEL } from "../../config/game/spinda-wheel"
import {
  getSpindaRewardIndexFromAngle,
  getSpindaWheelResult,
  pickSpindaWheelRewards,
  processSpindaReward
} from "../../core/spinda-wheel"
import type GameRoom from "../../rooms/game-room"
import { resetArraySchema } from "../../utils/schemas"
import type Player from "./player"

export class SpindaWheel extends Schema {
  @type("string") id: string
  @type(["string"]) rewards = new ArraySchema<string>()
  @type("float32") finalAngle = 0

  constructor(player: Player, room: GameRoom) {
    super()
    this.id = crypto.randomUUID()
    resetArraySchema(this.rewards, pickSpindaWheelRewards(player))
    this.finalAngle = getSpindaWheelResult()
    const reward = this.rewards[getSpindaRewardIndexFromAngle(this.finalAngle)]
    room.clock.setTimeout(
      () => processSpindaReward(reward, player, room),
      SPINDA_WHEEL.durationMs
    )
  }
}

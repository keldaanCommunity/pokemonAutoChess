import { model, Schema } from "mongoose"
import type { IChatV2 } from "../../types/index"

const chatSchema = new Schema({
  id: {
    type: String,
    required: true
  },
  payload: {
    type: String,
    required: true,
    default: ""
  },
  authorId: {
    type: String,
    required: true
  },
  author: {
    type: String,
    required: true
  },
  avatar: {
    type: String,
    required: true
  },
  time: {
    type: Date,
    expires: 7 * 24 * 60 * 60, // stored for 7 days
    default: Date.now,
    required: true
  },
  i18nKey: {
    type: String
  },
  i18nParams: {
    type: String
  }
})

export default model<IChatV2>("ChatV2", chatSchema)

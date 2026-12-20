// https://discord.com/channels/737230355039387749/1512217001194553404

import dotenv from "dotenv"
import { connect } from "mongoose"
import UserMetadata from "../../app/models/mongo-models/user-metadata"
import { logger } from "../../app/utils/logger"

async function main() {
  dotenv.config()

  try {
    logger.info("connect to db ...")
    const db = await connect(process.env.MONGO_URI!)

    const res = await UserMetadata.updateMany(
      { $expr: { $gt: ["$elo", "$maxElo"] } },
      [{ $set: { maxElo: "$elo" } }],
      { updatePipeline: true }
    )
    logger.info(
      `${res.matchedCount} users matched, ${res.modifiedCount} modified`
    )

    await db.disconnect()
  } catch (e) {
    logger.error("Error during maxElo migration:", e)
    process.exit(1)
  }
}

main()
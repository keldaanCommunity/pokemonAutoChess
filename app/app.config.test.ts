import assert from "node:assert/strict"
import type { AddressInfo } from "node:net"
import { test } from "node:test"
import express, { type ErrorRequestHandler, type Express } from "express"
import { deleteApp, initializeApp } from "firebase-admin/app"
import { getAuth, type UserRecord } from "firebase-admin/auth"
import { server } from "./app.config"
import UserMetadata from "./models/mongo-models/user-metadata"
import { Role } from "./types"

test("any player who is signed in gets the synergy meta report, not only the admins (9cda96ea1)", async (t) => {
  const firebase = initializeApp({ projectId: "demo-test" })
  // the only valid token is the one of a player without any special role
  t.mock.method(getAuth(), "verifyIdToken", async (token: string) => {
    if (token !== "player-token") throw new Error("invalid token")
    return { uid: "player" }
  })
  t.mock.method(
    getAuth(),
    "getUser",
    async () => ({ uid: "player", displayName: "Player" }) as UserRecord
  )
  t.mock.method(UserMetadata, "findOne", async () => ({ role: Role.BASIC }))
  const app = express()
  const { options } = server as unknown as {
    options: { express: (app: Express) => void }
  }
  options.express(app)
  const errors: string[] = [] // thrown by the routes
  app.use(((error, _req, _res, next) => {
    errors.push(error.message)
    next(error)
  }) as ErrorRequestHandler)
  const http = app.listen(0)
  await new Promise((resolve) => http.once("listening", resolve))
  const { port } = http.address() as AddressInfo
  const statusWith = async (token: string) => {
    const response = await fetch(`http://localhost:${port}/meta/types`, {
      headers: { authorization: `Bearer ${token}` }
    })
    return response.status
  }

  try {
    assert.equal(await statusWith("player-token"), 200)
    assert.equal(await statusWith("wrong-token"), 401)
    assert.deepEqual(errors, [], "a single answer to each request")
  } finally {
    http.close()
    http.closeAllConnections()
    await deleteApp(firebase)
  }
})

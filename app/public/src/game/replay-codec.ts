import { t } from "i18next"
import pkg from "../../../../package.json"

// the codec lives in the worker so it stays out of the main bundle

type Reply = {
  packed?: Uint8Array<ArrayBuffer> | null
  bytes?: Uint8Array<ArrayBuffer> | null
}
type Op = "pack" | "unpack"

let queue: Promise<void> = Promise.resolve()

function run(op: Op, bytes: Uint8Array): Promise<Reply | null> {
  return new Promise((settle) => {
    let worker: Worker | undefined
    function done(reply: Reply | null) {
      worker?.terminate()
      settle(reply)
    }
    try {
      worker = new Worker(`/replay-codec.worker.js?v=${pkg.assetsVersion}`)
      worker.onmessage = (e: MessageEvent<Reply>) => done(e.data)
      worker.onmessageerror = () => done(null)
      worker.onerror = (e) => {
        console.error("[replay-codec] worker error", e)
        done(null)
      }
      worker.postMessage({ op, bytes })
    } catch {
      done(null)
    }
  })
}

function request(op: Op, bytes: Uint8Array): Promise<Reply | null> {
  const reply = queue.then(() => run(op, bytes))
  queue = reply.then(() => {})
  return reply
}

export const isPackedReplay = (bytes: Uint8Array) =>
  bytes.length >= 4 &&
  bytes[0] === 0x43 &&
  bytes[1] === 0x4c &&
  bytes[2] === 0x52 &&
  bytes[3] === 0x5a // "CLRZ"

// never rejects: falls back to the input
export async function packForDownload(
  bytes: Uint8Array<ArrayBuffer>
): Promise<{ bytes: Uint8Array<ArrayBuffer>; packed: boolean }> {
  const reply = await request("pack", bytes)
  return reply?.packed
    ? { bytes: reply.packed, packed: true }
    : { bytes, packed: false }
}

export async function unpackReplayFile(
  bytes: Uint8Array
): Promise<Uint8Array<ArrayBuffer>> {
  const reply = await request("unpack", bytes)
  if (reply?.bytes) return reply.bytes
  throw new Error(t("replay.paczd.unreadable"))
}

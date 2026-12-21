/// <reference lib="webworker" />
import { packReplay, unpackReplay } from "pac-replay-codec/encode"

declare const self: DedicatedWorkerGlobalScope

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((x, i) => x === b[i])

function packChecked(bytes: Uint8Array): Uint8Array | null {
  try {
    const packed = packReplay(bytes).bytes
    // the codec falls back to storing the input with a header, so smaller means coded
    const coded = packed.length < bytes.length
    return coded && sameBytes(unpackReplay(packed), bytes) ? packed : null
  } catch {
    return null
  }
}

self.onmessage = (e: MessageEvent) => {
  const { op, bytes } = e.data
  if (op === "pack") {
    self.postMessage({ packed: packChecked(bytes) })
    return
  }
  try {
    self.postMessage({ bytes: unpackReplay(bytes) })
  } catch {
    self.postMessage({ bytes: null })
  }
}

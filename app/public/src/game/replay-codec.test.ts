import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import test from "node:test"
import { unpackReplay } from "pac-replay-codec/encode"

const RAW_LENGTH = 628618
const RAW_SHA256 =
  "ab58c5337c07f71eda2dc5cb22767e47583f97be8ae7a4f3b49fa775f18bf51e"

const fixture = (set: number) =>
  new Uint8Array(readFileSync(join(__dirname, `replay-codec-set${set}.paczd`)))

for (const set of [0, 1]) {
  test(`a .paczd packed with predictor set ${set} unpacks to the original replay`, () => {
    const packed = fixture(set)
    const raw = unpackReplay(packed)
    assert.equal(raw.length, RAW_LENGTH)
    assert.equal(createHash("sha256").update(raw).digest("hex"), RAW_SHA256)
  })
}

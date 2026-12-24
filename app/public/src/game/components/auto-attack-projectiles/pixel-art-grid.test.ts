import assert from "node:assert/strict"
import test from "node:test"
import { EFFECT_ICONS, GOLD_ICON } from "../effect-icons"
import * as amorphous from "./amorphous"
import * as artificial from "./artificial"
import * as bug from "./bug"
import * as dark from "./dark"
import * as dragon from "./dragon"
import * as electric from "./electric"
import * as fairy from "./fairy"
import * as fighting from "./fighting"
import * as fire from "./fire"
import * as flora from "./flora"
import * as flying from "./flying"
import * as fossil from "./fossil"
import * as ghost from "./ghost"
import * as gourmet from "./gourmet"
import * as grass from "./grass"
import * as ground from "./ground"
import * as ice from "./ice"
import * as light from "./light"
import * as normal from "./normal"
import { type PixelArt, validatePixelArt } from "./pixel-art-grid"
import * as poison from "./poison"
import * as psychic from "./psychic"
import * as rock from "./rock"
import * as sound from "./sound"
import * as steel from "./steel"
import * as water from "./water"
import * as wild from "./wild"

const isPixelArt = (value: unknown): value is PixelArt =>
  typeof value === "object" && value !== null && "frames" in value

/** Every type's art module: add new ones here so their grids are checked. */
const arts = [
  amorphous,
  artificial,
  bug,
  dark,
  dragon,
  electric,
  fairy,
  fighting,
  fire,
  flora,
  flying,
  fossil,
  ghost,
  gourmet,
  grass,
  ground,
  ice,
  light,
  normal,
  poison,
  psychic,
  rock,
  sound,
  steel,
  water,
  wild
]
  .flatMap((module) => Object.values(module).filter(isPixelArt))
  .concat(EFFECT_ICONS, GOLD_ICON)

test("every pixel art grid is well formed", () => {
  assert.ok(arts.length > 0)
  for (const art of arts) {
    assert.deepEqual(validatePixelArt(art), [], art.key)
  }
})

test("pixel art keys are unique", () => {
  const keys = arts.map((art) => art.key)
  assert.equal(new Set(keys).size, keys.length)
})

test("validation reports ragged rows, unknown characters and bad colors", () => {
  const errors = validatePixelArt({
    key: "broken",
    palette: { Y: "#fff04a", G: "gold" },
    frameDuration: 40,
    frames: [
      ["Y.", "YY"],
      ["Y", "YZ"]
    ]
  })
  assert.deepEqual(errors, [
    'palette color "gold" must be #rrggbb',
    "frame 1 row 0 is 1 wide, not 2",
    'frame 1 row 1 uses "Z", missing from the palette'
  ])
})

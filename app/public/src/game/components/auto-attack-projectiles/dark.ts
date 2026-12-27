import type { PixelArt } from "./pixel-art-grid"

/**
 * DARK auto-attack base: a void orb, shadow trail, light-swallowing launch and glint-eating impact.
 * The slate greys are those of the former DARK/hit and the Knock Off and Bite sprites, close to the dark
 * synergy icon (types/DARK.svg): no purple, which ghost and poison already use.
 * Dark devours light: specks of light are drawn in and swallowed, where electric jitters, water drips, fire
 * rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases, rock falls, fairy
 * twinkles, ice freezes, poison bubbles, flora blooms, dragon orbits and sound keeps the beat.
 */
const DARK_PALETTE = {
  W: "#ffffff",
  P: "#d6dede",
  L: "#adb5bd",
  G: "#7b8c94",
  S: "#29424a",
  D: "#213131",
  K: "#102121"
}

/** A void orb flying to its target, swallowing the specks of light that spiral into it. */
export const DARK_ORB: PixelArt = {
  key: "auto-attack/dark/orb",
  palette: DARK_PALETTE,
  frameDuration: 80,
  frames: [
    [
      ".............",
      "........L....",
      ".............",
      "....GSSSG....",
      ".L.GSDDDSG...",
      "...SDKKKDS...",
      "...SDKKKDS...",
      "...SDKKKDS...",
      "...GSDDDSG.L.",
      "....GSSSG....",
      ".............",
      "....L........",
      "............."
    ],
    [
      ".............",
      ".............",
      "...P.........",
      "....GSSSG.P..",
      "...GSDDDSG...",
      "...SDKKKDS...",
      "...SDKKKDS...",
      "...SDKKKDS...",
      "...GSDDDSG...",
      "..P.GSSSG....",
      ".........P...",
      ".............",
      "............."
    ],
    [
      ".............",
      ".........G...",
      ".....G.......",
      ".G..GSSSG....",
      "...GSDDDSG...",
      "...SDKKKDSG..",
      "...SDKKKDS...",
      "..GSDKKKDS...",
      "...GSDDDSG...",
      "....GSSSG..G.",
      ".......G.....",
      "...G.........",
      "............."
    ]
  ]
}

/** Shadow puffs that shrink and fade behind the orb. */
export const DARK_TRAIL: PixelArt = {
  key: "auto-attack/dark/trail",
  palette: DARK_PALETTE,
  frameDuration: 70,
  frames: [
    ["..G..", ".SKS.", "GKKKG", ".SKS.", "..G.."],
    [".....", ".GGG.", ".GDG.", ".GGG.", "....."],
    [".....", "..G..", ".GGG.", "..G..", "....."],
    [".....", ".....", "..G..", ".....", "....."]
  ]
}

/** Light drawn in from around the sprite and swallowed by a forming void. */
export const DARK_LAUNCH: PixelArt = {
  key: "auto-attack/dark/launch",
  palette: DARK_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".....L.....",
      ".L.......L.",
      "...........",
      "...........",
      "...........",
      "L.........L",
      "...........",
      "...........",
      "...........",
      ".L.......L.",
      ".....L....."
    ],
    [
      "...........",
      "......G....",
      "...G.......",
      "........G..",
      ".G.........",
      ".....K.....",
      ".........G.",
      "..G........",
      ".......G...",
      "....G......",
      "..........."
    ],
    [
      "...........",
      "...........",
      "...........",
      "....G.G....",
      "...G.D.G...",
      "....DKD....",
      "...G.D.G...",
      "....G.G....",
      "...........",
      "...........",
      "..........."
    ]
  ]
}

/** A white glint (white core first) that darkness closes in on and swallows, then dark specks. */
export const DARK_IMPACT: PixelArt = {
  key: "auto-attack/dark/impact",
  palette: DARK_PALETTE,
  frameDuration: 50,
  frames: [
    [
      ".............",
      "......L......",
      "......P......",
      "......P......",
      "......P......",
      ".....PWP.....",
      ".LPPPWWWPPPL.",
      ".....PWP.....",
      "......P......",
      "......P......",
      "......P......",
      "......L......",
      "............."
    ],
    [
      ".............",
      "...KKKDKKK...",
      "..KDD.L.DDK..",
      ".KDD..P..DDK.",
      ".KD...P...DK.",
      ".K...PWP...K.",
      ".DLPPWWWPPLD.",
      ".K...PWP...K.",
      ".KD...P...DK.",
      ".KDD..P..DDK.",
      "..KDD.L.DDK..",
      "...KKKDKKK...",
      "............."
    ],
    [
      ".............",
      ".............",
      "......K......",
      "....KKDKK....",
      "...KDDPDDK...",
      "...KDPWPDK...",
      "..KDPWWWPDK..",
      "...KDPWPDK...",
      "...KDDPDDK...",
      "....KKDKK....",
      "......K......",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....KKK.....",
      "....KDDDK....",
      "....KDLDK....",
      "....KDDDK....",
      ".....KKK.....",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".....G.......",
      "......D.G....",
      "...GD...D....",
      "......K......",
      "....D...DG...",
      "....G.D......",
      ".......G.....",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".....G.......",
      ".........G...",
      ".............",
      "..G..........",
      ".............",
      "..........G..",
      ".............",
      "...G.........",
      ".......G.....",
      ".............",
      "............."
    ]
  ]
}

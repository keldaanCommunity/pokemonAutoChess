import type { PixelArt } from "./pixel-art-grid"

/**
 * FLYING auto-attack base: launch puffs, swirling gust in flight, curling trail, impact whirl.
 * The palette is the one of the game's flying attacks (the former FLYING/range, Air Slash, Razor Wind,
 * Hurricane), with the dark grey of FLYING/melee as outline: white wind vanishes on light maps without it.
 * Flying swirls: the gust is one spiral turned a quarter per frame (a 90 degree grid rotation is exact,
 * unlike a rotated sprite) and its trail curls apart, where electric jitters, water falls, fire rises,
 * grass spins a leaf and psychic pulses.
 */
const FLYING_PALETTE = {
  W: "#ffffff",
  L: "#d6dede",
  M: "#adb5bd",
  D: "#6b737b"
}

/** A spiral gust turning a quarter per frame. */
export const FLYING_GUST: PixelArt = {
  key: "auto-attack/flying/gust",
  palette: FLYING_PALETTE,
  frameDuration: 50,
  frames: [
    [
      ".........",
      "...MMMM..",
      "..LM...M.",
      "..L....M.",
      "..L..W.M.",
      "..LLWW.M.",
      ".......D.",
      "......DD.",
      "....DDD.."
    ],
    [
      ".........",
      ".........",
      "...LLLL..",
      "...L..MM.",
      "D..W...M.",
      "D..WW..M.",
      "DD.....M.",
      ".DDMMMM..",
      "........."
    ],
    [
      "..DDD....",
      ".DD......",
      ".D.......",
      ".M.WWLL..",
      ".M.W..L..",
      ".M....L..",
      ".M...ML..",
      "..MMMM...",
      "........."
    ],
    [
      ".........",
      "..MMMMDD.",
      ".M.....DD",
      ".M..WW..D",
      ".M...W..D",
      ".MM..L...",
      "..LLLL...",
      ".........",
      "........."
    ]
  ]
}

/** Curls shed behind the gust: a wisp that opens into an arc and frays. */
export const FLYING_TRAIL: PixelArt = {
  key: "auto-attack/flying/trail",
  palette: FLYING_PALETTE,
  frameDuration: 55,
  frames: [
    [".....", ".....", "..L..", ".....", "....."],
    [".....", "..LL.", ".L...", "..LL.", "....."],
    [".MMM.", "M....", "M....", "M....", ".MMM."],
    [".D...", "D....", ".....", "D....", ".D..."]
  ]
}

/** Puffs burst apart where the gust leaves the caster; no white, which would read as a hit. */
export const FLYING_LAUNCH: PixelArt = {
  key: "auto-attack/flying/launch",
  palette: FLYING_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "..L.L..",
      ".......",
      "..L.L..",
      ".......",
      "......."
    ],
    [
      ".LL.LL.",
      "L.....L",
      ".......",
      ".......",
      ".......",
      "L.....L",
      ".LL.LL."
    ],
    [
      ".M...M.",
      ".......",
      "M.....M",
      ".......",
      "M.....M",
      ".......",
      ".M...M."
    ]
  ]
}

/** Whirl: a white core winds out into a spiral that widens and frays. */
export const FLYING_IMPACT: PixelArt = {
  key: "auto-attack/flying/impact",
  palette: FLYING_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....MLM.....",
      "....MLWLM....",
      "....LWWWL....",
      "....MLWLM....",
      ".....MLM.....",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".....LLLL....",
      "....LL..LL...",
      "....L....LM..",
      "....L..W..M..",
      "....LWWW..M..",
      ".........MM..",
      "........MM...",
      "......MMM....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "......MMM....",
      "....MMM.MM...",
      "...MM....MM..",
      "...L......M..",
      "...LL......M.",
      "....LL.....M.",
      ".....L....MM.",
      "..........M..",
      ".DD......DD..",
      "..DDD..DDD...",
      "....DDDD....."
    ],
    [
      ".............",
      ".............",
      "......DD.....",
      "........DD...",
      ".........DD..",
      "..........D..",
      "..........D..",
      "D.........D..",
      "D.........D..",
      "DD........D..",
      ".D......DD...",
      "...DDDDDD....",
      "............."
    ]
  ]
}

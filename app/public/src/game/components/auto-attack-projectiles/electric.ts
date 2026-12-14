import type { PixelArt } from "./pixel-art-grid"

/**
 * ELECTRIC auto-attack base: launch flash, spark in flight, impact burst.
 * One palette for the three beats so cause and effect read as the same energy.
 */
const ELECTRIC_PALETTE = {
  W: "#ffffff",
  Y: "#fff04a",
  G: "#ffbf1f",
  O: "#c2620a"
}

/** Symmetric glow, never rotated: rotating pixel art breaks its grid. Direction comes from the trail. */
export const ELECTRIC_SPARK: PixelArt = {
  key: "auto-attack/electric/spark",
  palette: ELECTRIC_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "..OGO..",
      ".OGYGO.",
      "OGYWYGO",
      "GYWWWYG",
      "OGYWYGO",
      ".OGYGO.",
      "..OGO.."
    ],
    [
      "..OGO..",
      ".OYWYO.",
      "OYWWWYO",
      "GWWWWWG",
      "OYWWWYO",
      ".OYWYO.",
      "..OGO.."
    ]
  ]
}

/** Crackle left behind the spark; dropped with a sideways jitter so the trail zigzags. */
export const ELECTRIC_TRAIL: PixelArt = {
  key: "auto-attack/electric/trail",
  palette: ELECTRIC_PALETTE,
  frameDuration: 45,
  frames: [
    [".Y.", "YWY", ".Y."],
    [".G.", "GYG", ".G."],
    ["...", ".O.", "..."]
  ]
}

export const ELECTRIC_LAUNCH: PixelArt = {
  key: "auto-attack/electric/launch",
  palette: ELECTRIC_PALETTE,
  // No white: white is the hit flash, a white burst on the caster reads as the caster being hit.
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "...G...",
      "..GYG..",
      "...G...",
      ".......",
      "......."
    ],
    [
      "O..G..O",
      ".G.Y.G.",
      "..GYG..",
      "GYYYYYG",
      "..GYG..",
      ".G.Y.G.",
      "O..G..O"
    ],
    [
      "O.....O",
      "...O...",
      ".......",
      ".O.G.O.",
      ".......",
      "...O...",
      "O.....O"
    ]
  ]
}

export const ELECTRIC_IMPACT: PixelArt = {
  key: "auto-attack/electric/impact",
  palette: ELECTRIC_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".....OGO.....",
      "....OYYYO....",
      "...OYWWWYO...",
      "...GYWWWYG...",
      "...OYWWWYO...",
      "....OYYYO....",
      ".....OGO.....",
      ".............",
      ".............",
      "............."
    ],
    [
      "......Y......",
      "...Y..Y..Y...",
      "....Y.W.Y....",
      ".....YWY.....",
      "..G.YWWWY.G..",
      "...YWWWWWY...",
      "YYWWWWWWWWWYY",
      "...YWWWWWY...",
      "..G.YWWWY.G..",
      ".....YWY.....",
      "....Y.W.Y....",
      "...Y..Y..Y...",
      "......Y......"
    ],
    [
      "G.....G.....G",
      ".Y....Y....Y.",
      "..Y..Y.Y..Y..",
      ".....G.G.....",
      "..Y.......Y..",
      ".Y.G.....G.Y.",
      "GY....W....YG",
      ".Y.G.....G.Y.",
      "..Y.......Y..",
      ".....G.G.....",
      "..Y..Y.Y..Y..",
      ".Y....Y....Y.",
      "G.....G.....G"
    ],
    [
      ".............",
      "G...........G",
      ".............",
      "......O......",
      ".............",
      "...O.....O...",
      ".O.........O.",
      "...O.....O...",
      ".............",
      "......O......",
      ".............",
      "G...........G",
      "............."
    ]
  ]
}

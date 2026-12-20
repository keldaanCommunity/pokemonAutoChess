import type { PixelArt } from "./pixel-art-grid"

/**
 * WATER auto-attack base: launch splash ring, wobbling droplet in flight, dripping trail, impact splash.
 * The palette is the one of the game's water attacks (WATER/range, WATER/hit, WATER/melee, Liquidation),
 * so these effects match the water melee animation that stays in the atlas.
 */
const WATER_PALETTE = {
  W: "#ffffff",
  L: "#8cdeff",
  B: "#189ce7",
  D: "#0063b5"
}

/** Round droplet lit from the top left, never rotated; it squashes a little to read as liquid. */
export const WATER_DROPLET: PixelArt = {
  key: "auto-attack/water/droplet",
  palette: WATER_PALETTE,
  frameDuration: 80,
  frames: [
    [
      "..DDD..",
      ".DLLBD.",
      "DLWLBBD",
      "DLLBBBD",
      "DBBBBBD",
      ".DBBBD.",
      "..DDD.."
    ],
    [
      ".......",
      "..DDD..",
      ".DLWBD.",
      "DLLBBBD",
      ".DBBBD.",
      "..DDD..",
      "......."
    ]
  ]
}

/** Drops shed behind the droplet: they fall a little while they fade, where the electric trail flickers. */
export const WATER_TRAIL: PixelArt = {
  key: "auto-attack/water/trail",
  palette: WATER_PALETTE,
  frameDuration: 50,
  frames: [
    [".L.", "LBL", ".B.", "...", "..."],
    ["...", ".L.", "LBL", ".B.", "..."],
    ["...", "...", ".B.", "BDB", "..."],
    ["...", "...", "...", "...", ".D."]
  ]
}

/** A small ring of spray where the droplet leaves the caster; no white, which would read as a hit. */
export const WATER_LAUNCH: PixelArt = {
  key: "auto-attack/water/launch",
  palette: WATER_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......",
      "...L...",
      "..L.L..",
      ".L.B.L.",
      "..L.L..",
      "...L...",
      "......."
    ],
    [
      "..LLL..",
      ".L...L.",
      "L.....L",
      "L..B..L",
      "L.....L",
      ".L...L.",
      "..LLL.."
    ],
    [
      "..B.B..",
      ".......",
      "B.....B",
      ".......",
      "B.....B",
      ".......",
      "..B.B.."
    ],
    [
      "...D...",
      "D.....D",
      ".......",
      ".......",
      ".......",
      "D.....D",
      "...D..."
    ]
  ]
}

/** Splash: a white core swells into a blob of water, which bursts into drops that fall as they fade. */
export const WATER_IMPACT: PixelArt = {
  key: "auto-attack/water/impact",
  palette: WATER_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....BBB.....",
      "....BLWLB....",
      "....BWWWB....",
      "....BLWLB....",
      ".....BBB.....",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".....L.L.....",
      "...L.....L...",
      ".....BBB.....",
      "....BLLLB....",
      "...BLWLLLB...",
      "..LBLLLLLBL..",
      "...BLLLLLB...",
      "....BLLLB....",
      ".....BBB.....",
      "...L.....L...",
      ".............",
      "............."
    ],
    [
      "....L...L....",
      "..L.......L..",
      "......B......",
      "...B.....B...",
      ".....L.L.....",
      ".B..L...L..B.",
      "....L...L....",
      ".B.........B.",
      "...B.....B...",
      ".....B.B.....",
      "..B.......B..",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "....D...D....",
      "..D.......D..",
      ".............",
      "......D......",
      "...D.....D...",
      ".D.........D.",
      ".............",
      "..B.......B..",
      "....D...D....",
      ".............",
      ".D.........D."
    ]
  ]
}

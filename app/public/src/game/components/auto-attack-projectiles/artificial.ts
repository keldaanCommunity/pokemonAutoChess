import type { PixelArt } from "./pixel-art-grid"
import type { BoltAxes, BoltTrailArt } from "./pixel-projectile"

/**
 * ARTIFICIAL auto-attack base: a targeting square opens, a laser dash flies perfectly straight leaving
 * an even dotted line, then lock-on brackets close on the target and it derezzes into blocks.
 * Artificial is precise: the only straight flight, a dash that never wobbles or blinks, regular gaps
 * (the opposite of electric's irregular crackle). The greys and navy are the ARTIFICIAL synergy icon's;
 * cyan is the laser. The icon's gear is not used: STEEL already shoots a gear.
 */
const ARTIFICIAL_PALETTE = {
  W: "#ffffff",
  C: "#5ef2ff",
  B: "#1d9fd0",
  G: "#ededed",
  N: "#20314d"
}

/** The laser bolt, one per exact grid axis: picked from the flight direction, never rotated. */
export const ARTIFICIAL_LASER_HORIZONTAL: PixelArt = {
  key: "auto-attack/artificial/laser-horizontal",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 1000,
  frames: [
    [".NNNNNNNNN.", "NCCCCCCCCCN", "CWWWWWWWWWC", "NCCCCCCCCCN", ".NNNNNNNNN."]
  ]
}

export const ARTIFICIAL_LASER_VERTICAL: PixelArt = {
  key: "auto-attack/artificial/laser-vertical",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 1000,
  frames: [
    [
      ".NCN.",
      "NCWCN",
      "NCWCN",
      "NCWCN",
      "NCWCN",
      "NCWCN",
      "NCWCN",
      "NCWCN",
      "NCWCN",
      "NCWCN",
      ".NCN."
    ]
  ]
}

export const ARTIFICIAL_LASER_DIAGONAL_DOWN: PixelArt = {
  key: "auto-attack/artificial/laser-diagonal-down",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 1000,
  frames: [
    [
      "..N......",
      ".NCCN....",
      "NCWWCN...",
      ".CWWWCN..",
      ".NCWWWCN.",
      "..NCWWWC.",
      "...NCWWCN",
      "....NCCN.",
      "......N.."
    ]
  ]
}

export const ARTIFICIAL_LASER_DIAGONAL_UP: PixelArt = {
  key: "auto-attack/artificial/laser-diagonal-up",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 1000,
  frames: [
    [
      "......N..",
      "....NCCN.",
      "...NCWWCN",
      "..NCWWWC.",
      ".NCWWWCN.",
      ".CWWWCN..",
      "NCWWCN...",
      ".NCCN....",
      "..N......"
    ]
  ]
}

export const ARTIFICIAL_LASER: BoltAxes<PixelArt> = {
  horizontal: ARTIFICIAL_LASER_HORIZONTAL,
  vertical: ARTIFICIAL_LASER_VERTICAL,
  diagonalDown: ARTIFICIAL_LASER_DIAGONAL_DOWN,
  diagonalUp: ARTIFICIAL_LASER_DIAGONAL_UP
}

/** Dotted line dashes: 4 px laid every 6 px, so the gaps stay even; each fades cyan, blue, navy. */
export const ARTIFICIAL_DASH_HORIZONTAL: PixelArt = {
  key: "auto-attack/artificial/dash-horizontal",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 45,
  frames: [["CCCC"], ["BBBB"], ["NNNN"], ["N.N."]]
}

export const ARTIFICIAL_DASH_VERTICAL: PixelArt = {
  key: "auto-attack/artificial/dash-vertical",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 45,
  frames: [
    ["C", "C", "C", "C"],
    ["B", "B", "B", "B"],
    ["N", "N", "N", "N"],
    ["N", ".", "N", "."]
  ]
}

export const ARTIFICIAL_DASH_DIAGONAL_DOWN: PixelArt = {
  key: "auto-attack/artificial/dash-diagonal-down",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 45,
  frames: [
    ["C...", ".C..", "..C.", "...C"],
    ["B...", ".B..", "..B.", "...B"],
    ["N...", ".N..", "..N.", "...N"],
    ["N...", "....", "..N.", "...."]
  ]
}

export const ARTIFICIAL_DASH_DIAGONAL_UP: PixelArt = {
  key: "auto-attack/artificial/dash-diagonal-up",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 45,
  frames: [
    ["...C", "..C.", ".C..", "C..."],
    ["...B", "..B.", ".B..", "B..."],
    ["...N", "..N.", ".N..", "N..."],
    ["....", "..N.", "....", "N..."]
  ]
}

export const ARTIFICIAL_DOTTED_LINE: BoltTrailArt = {
  pieces: {
    horizontal: [ARTIFICIAL_DASH_HORIZONTAL],
    vertical: [ARTIFICIAL_DASH_VERTICAL],
    diagonalDown: [ARTIFICIAL_DASH_DIAGONAL_DOWN],
    diagonalUp: [ARTIFICIAL_DASH_DIAGONAL_UP]
  },
  step: 6
}

/** A targeting square opening at the caster's edge; no white, which reads as the caster being hit. */
export const ARTIFICIAL_LAUNCH: PixelArt = {
  key: "auto-attack/artificial/launch",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 35,
  frames: [
    [
      ".......",
      ".......",
      "..BBB..",
      "..B.B..",
      "..BBB..",
      ".......",
      "......."
    ],
    [
      ".......",
      ".CCCCC.",
      ".C...C.",
      ".C...C.",
      ".C...C.",
      ".CCCCC.",
      "......."
    ],
    [
      "BB...BB",
      "B.....B",
      ".......",
      ".......",
      ".......",
      "B.....B",
      "BB...BB"
    ]
  ]
}

/** Lock-on brackets close in from the corners, a square flash, then the target derezzes into blocks. */
export const ARTIFICIAL_IMPACT: PixelArt = {
  key: "auto-attack/artificial/impact",
  palette: ARTIFICIAL_PALETTE,
  frameDuration: 35,
  frames: [
    [
      "CCC.......CCC",
      "CNNN.......NC",
      "CN..........C",
      ".N...........",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      "C...........C",
      "CN..........C",
      "CCC.......CCC"
    ],
    [
      ".............",
      ".............",
      "..CCC...CCC..",
      "..CNNN...NCN.",
      "..CN......CN.",
      "...N.......N.",
      ".............",
      ".............",
      "..C.......C..",
      "..CN......CN.",
      "..CCC...CCCN.",
      "...NNN...NNN.",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      "...CC...CC...",
      "...CNNC..CN..",
      "....NWWW..N..",
      "....CWWWC....",
      ".....WWW.N...",
      "...C..C..C...",
      "...CC..NCCN..",
      "....NN...NN..",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "......C......",
      "...GG...GG...",
      "...GG...GG...",
      ".............",
      "..C...B...C..",
      ".............",
      "...GG...GG...",
      "...GG...GG...",
      "......C......",
      ".............",
      "............."
    ],
    [
      "......B......",
      ".N.........N.",
      ".............",
      ".............",
      ".............",
      ".............",
      "B...........B",
      ".............",
      ".............",
      ".............",
      ".............",
      ".N.........N.",
      "......B......"
    ]
  ]
}

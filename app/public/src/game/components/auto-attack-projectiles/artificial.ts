import type { PixelArt } from "./pixel-art-grid"
import type { BoltAxes, BoltTrailArt } from "./pixel-projectile"

/**
 * ARTIFICIAL auto-attack base: a targeting square opens, a laser dash flies perfectly straight leaving
 * an even dotted line, then lock-on brackets close on the target and it derezzes into blocks.
 * Artificial is precise: the only straight flight, a dash that never wobbles or blinks, regular gaps
 * (the opposite of electric's irregular crackle). The greys and navy are the ARTIFICIAL synergy icon's;
 * cyan is the laser. The icon's gear is not used: STEEL already shoots a gear.
 * Genesect's variant (GENESECT_LASER) fires the magenta laser of its card: lock-on brackets close on a
 * charge for the whole wind-up, then an instant beam strikes as the shot lands and narrows into the base's
 * dotted line.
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

/** Genesect's card laser: a magenta beam with a white core, outlined with Genesect's own dark purple. */
const GENESECT_LASER_PALETTE = {
  W: "#ffffff",
  C: "#ff5ce0",
  B: "#b23fd9",
  G: "#ffc8f6",
  N: "#482e59"
}

/**
 * Held on the launch point from the start of the attack until the beam fires: lock-on brackets close on a
 * magenta core, which swells as they reach it, again and again. Its pale center is the beam's core, not
 * white (which reads as the caster being hit).
 */
export const GENESECT_LASER_CHARGE: PixelArt = {
  key: "auto-attack/genesect-laser/charge",
  palette: GENESECT_LASER_PALETTE,
  frameDuration: 45,
  frames: [
    [
      "BB.......BB",
      "B.........B",
      "...........",
      "....CCC....",
      "...CCGCC...",
      "...CGGGC...",
      "...CCGCC...",
      "....CCC....",
      "...........",
      "B.........B",
      "BB.......BB"
    ],
    [
      "...........",
      ".CC.....CC.",
      ".C.......C.",
      "....CCC....",
      "...CCGCC...",
      "...CGGGC...",
      "...CCGCC...",
      "....CCC....",
      ".C.......C.",
      ".CC.....CC.",
      "..........."
    ],
    [
      "...........",
      "...........",
      "..CC...CC..",
      "..C.CCC.C..",
      "...CCGCC...",
      "...CGGGC...",
      "...CCGCC...",
      "..C.CCC.C..",
      "..CC...CC..",
      "...........",
      "..........."
    ],
    [
      "...........",
      "...........",
      "....CCC....",
      "...CCCCC...",
      "..CCCGCCC..",
      "..CCGGGCC..",
      "..CCCGCCC..",
      "...CCCCC...",
      "....CCC....",
      "...........",
      "..........."
    ]
  ]
}

/**
 * The beam's cross-section, drawn at once from the charge to the target: a wide pale flash edged in
 * magenta, which cools to violet as it narrows to one px, then breaks into the base's dotted line.
 */
export const GENESECT_LASER_BEAM: PixelArt = {
  key: "auto-attack/genesect-laser/beam",
  palette: GENESECT_LASER_PALETTE,
  frameDuration: 35,
  frames: [
    ["CC", "GG", "GG", "GG", "CC"],
    ["BB", "CC", "GG", "CC", "BB"],
    ["..", "BB", "CC", "BB", ".."],
    ["..", "..", "BB", "..", ".."],
    ["..", "..", "N.", "..", ".."]
  ]
}

export const GENESECT_LASER_LAUNCH: PixelArt = {
  ...ARTIFICIAL_LAUNCH,
  key: "auto-attack/genesect-laser/launch",
  palette: GENESECT_LASER_PALETTE
}

export const GENESECT_LASER_IMPACT: PixelArt = {
  ...ARTIFICIAL_IMPACT,
  key: "auto-attack/genesect-laser/impact",
  palette: GENESECT_LASER_PALETTE
}

import type { PixelArt } from "./pixel-art-grid"

/**
 * FLORA auto-attack base: a turning flower, blooming bud trail, petal launch, blooming impact.
 * The pinks, yellow heart and green back are those of the former FLORA/range flower (also Flower Trick and
 * Petal Dance). The pinks are also fairy's: flora differs by its flower shape and its motion.
 * Flora blooms: buds open into flowers and drop their petals, and the flower turns over, where electric
 * jitters, water drips, fire rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost
 * phases, rock falls, fairy twinkles, ice freezes and poison bubbles.
 */
const FLORA_PALETTE = {
  W: "#ffffff",
  P: "#ffc6d6",
  K: "#ff8cad",
  R: "#e73963",
  Y: "#fff700",
  O: "#deb500",
  G: "#5ab521",
  D: "#218400"
}

/** A flower turning over in flight (face, edge, green back, edge): the grid is squashed, never rotated. */
export const FLORA_FLOWER: PixelArt = {
  key: "auto-attack/flora/flower",
  palette: FLORA_PALETTE,
  frameDuration: 50,
  frames: [
    [
      ".RR...RR.",
      "RPKR.RPKR",
      "RKKKRKKKR",
      ".RKOYOKR.",
      "..RYYYR..",
      ".RKOYOKR.",
      "RKKKRKKKR",
      "RKKR.RKKR",
      ".RR...RR."
    ],
    [
      "...R.R...",
      "..RK.PR..",
      "..RKRKR..",
      "...KYK...",
      "...RYR...",
      "...KYK...",
      "..RKRKR..",
      "..RK.KR..",
      "...R.R..."
    ],
    [
      "....R....",
      "...RKR...",
      "...RKR...",
      "...ROR...",
      "...RYR...",
      "...ROR...",
      "...RKR...",
      "...RKR...",
      "....R...."
    ],
    [
      "...R.R...",
      "..RK.KR..",
      "..RKGKR..",
      "...DGD...",
      "...DDD...",
      "...DGD...",
      "..RKGKR..",
      "..RK.KR..",
      "...R.R..."
    ],
    [
      ".RR...RR.",
      "RKKR.RKKR",
      "RKKDGDKKR",
      ".RDGGGDR.",
      "..DGDGD..",
      ".RDGGGDR.",
      "RKKDGDKKR",
      "RKKR.RKKR",
      ".RR...RR."
    ],
    [
      "...R.R...",
      "..RK.KR..",
      "..RKGKR..",
      "...DGD...",
      "...DDD...",
      "...DGD...",
      "..RKGKR..",
      "..RK.KR..",
      "...R.R..."
    ],
    [
      "....R....",
      "...RKR...",
      "...RKR...",
      "...ROR...",
      "...RYR...",
      "...ROR...",
      "...RKR...",
      "...RKR...",
      "....R...."
    ],
    [
      "...R.R...",
      "..RK.PR..",
      "..RKRKR..",
      "...KYK...",
      "...RYR...",
      "...KYK...",
      "..RKRKR..",
      "..RK.KR..",
      "...R.R..."
    ]
  ]
}

/** Buds left behind that bloom into little flowers, then drop their petals. */
export const FLORA_TRAIL: PixelArt = {
  key: "auto-attack/flora/trail",
  palette: FLORA_PALETTE,
  frameDuration: 65,
  frames: [
    [".....", "..R..", ".RKR.", "..D..", "....."],
    ["KK.KK", "KR.RK", "..Y..", "KR.RK", "KK.KK"],
    ["K...K", ".....", "..O..", ".....", "K...K"],
    [".....", "K...K", ".....", ".....", "....."]
  ]
}

/** Petals thrown out from a yellow heart. */
export const FLORA_LAUNCH: PixelArt = {
  key: "auto-attack/flora/launch",
  palette: FLORA_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      ".........",
      "...K.K...",
      "....O....",
      "...K.K...",
      ".........",
      ".........",
      "........."
    ],
    [
      ".........",
      ".........",
      "..RK.RK..",
      "..KK.KK..",
      ".........",
      "..RK.RK..",
      "..KK.KK..",
      ".........",
      "........."
    ],
    [
      ".........",
      ".........",
      ".K.....K.",
      ".........",
      ".........",
      ".........",
      ".........",
      ".K.....K.",
      "........."
    ]
  ]
}

/** A big flower blooming white at its heart, then opening and dropping its petals. */
export const FLORA_IMPACT: PixelArt = {
  key: "auto-attack/flora/impact",
  palette: FLORA_PALETTE,
  frameDuration: 55,
  frames: [
    [
      ".............",
      ".............",
      "...RR...RR...",
      "..RPKR.RPKR..",
      "..RKKKRKKKR..",
      "...RKYWYKR...",
      "....RWWWR....",
      "...RKYWYKR...",
      "..RKKKRKKKR..",
      "..RKKR.RKKR..",
      "...RR...RR...",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "....RK.RK....",
      "....KP.KP....",
      "..RK.....RK..",
      "..KP..O..KP..",
      ".....OYO.....",
      "..RK..O..RK..",
      "..KP.....KP..",
      "....RK.RK....",
      "....KP.KP....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "....RK.RK....",
      "....KK.KK....",
      ".RK.......RK.",
      ".KK.......KK.",
      "......O......",
      ".............",
      ".RK.......RK.",
      ".KK.......KK.",
      ".............",
      "....RK.RK....",
      "....KK.KK...."
    ],
    [
      ".............",
      ".............",
      "....K...K....",
      ".............",
      ".............",
      ".K.........K.",
      ".............",
      ".............",
      ".............",
      ".K.........K.",
      ".............",
      ".............",
      "....K...K...."
    ]
  ]
}

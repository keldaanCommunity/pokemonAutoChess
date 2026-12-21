import type { PixelArt } from "./pixel-art-grid"

/**
 * FAIRY auto-attack base: a glinting heart, twinkling star trail, star flare launch, heart burst impact.
 * The pinks are those of the former FAIRY/range heart and FAIRY/melee, no gold: a yellow star center reads as electric.
 * Fairy twinkles: stars flash on and off and a glint sweeps the heart, where electric jitters, water drips,
 * fire rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases and rock falls.
 */
const FAIRY_PALETTE = {
  W: "#ffffff",
  P: "#ffc6d6",
  K: "#ff8cad",
  R: "#e73963"
}

/** A heart flying to its target, a glint sweeping across it from one lobe to the other. */
export const FAIRY_HEART: PixelArt = {
  key: "auto-attack/fairy/heart",
  palette: FAIRY_PALETTE,
  frameDuration: 70,
  frames: [
    [
      ".RRR.RRR.",
      "RPPKRKKKR",
      "RPKKKKKKR",
      "RKKKKKKKR",
      ".RKKKKKR.",
      "..RKKKR..",
      "...RKR...",
      "....R...."
    ],
    [
      ".RRR.RRR.",
      "RKKPRKKKR",
      "RKKKPKKKR",
      "RKKKKPKKR",
      ".RKKKKKR.",
      "..RKKKR..",
      "...RKR...",
      "....R...."
    ],
    [
      ".RRR.RRR.",
      "RKKKRKPPR",
      "RKKKKKKPR",
      "RKKKKKKKR",
      ".RKKKKKR.",
      "..RKKKR..",
      "...RKR...",
      "....R...."
    ],
    [
      ".RRR.RRR.",
      "RKKKRKKKR",
      "RKKKKKKKR",
      "RKKKKKKKR",
      ".RKKKKKR.",
      "..RKKKR..",
      "...RKR...",
      "....R...."
    ]
  ]
}

/** Four-point stars left behind that twinkle on and off. */
export const FAIRY_TRAIL: PixelArt = {
  key: "auto-attack/fairy/trail",
  palette: FAIRY_PALETTE,
  frameDuration: 55,
  frames: [
    [".....", "..K..", ".KPK.", "..K..", "....."],
    ["..K..", "..P..", "KPPPK", "..P..", "..K.."],
    [".....", "..K..", ".KPK.", "..K..", "....."],
    [".....", ".....", "..K..", ".....", "....."]
  ]
}

/** A star flaring out and breaking into its four tips. */
export const FAIRY_LAUNCH: PixelArt = {
  key: "auto-attack/fairy/launch",
  palette: FAIRY_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      ".........",
      "....K....",
      "...KPK...",
      "....K....",
      ".........",
      ".........",
      "........."
    ],
    [
      "....R....",
      "....K....",
      "....K....",
      "....P....",
      "RKKPPPKKR",
      "....P....",
      "....K....",
      "....K....",
      "....R...."
    ],
    [
      "....R....",
      "....K....",
      "....K....",
      ".........",
      "RKK...KKR",
      ".........",
      "....K....",
      "....K....",
      "....R...."
    ],
    [
      "....K....",
      ".........",
      ".........",
      ".........",
      "K.......K",
      ".........",
      ".........",
      ".........",
      "....K...."
    ]
  ]
}

/** The heart lights up white and bursts into four little hearts around a twinkling star. */
export const FAIRY_IMPACT: PixelArt = {
  key: "auto-attack/fairy/impact",
  palette: FAIRY_PALETTE,
  frameDuration: 50,
  frames: [
    [
      ".............",
      ".............",
      "...RRR.RRR...",
      "..RPPKRKKKR..",
      "..RPWWKWWKR..",
      "..RKWWWWWKR..",
      "...RKWWWKR...",
      "....RKWKR....",
      ".....RKR.....",
      "......R......",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "..R.R...R.R..",
      "..RKR...RKR..",
      "...R.....R...",
      "......P......",
      ".....PWP.....",
      "......P......",
      "..R.R...R.R..",
      "..RKR...RKR..",
      "...R.....R...",
      ".............",
      "............."
    ],
    [
      ".............",
      ".R.R.....R.R.",
      ".RKR.....RKR.",
      "..R.......R..",
      "......R......",
      "......P......",
      "....RPPPR....",
      "......P......",
      "......R......",
      ".R.R.....R.R.",
      ".RKR.....RKR.",
      "..R.......R..",
      "............."
    ],
    [
      "K.K.......K.K",
      ".R.........R.",
      ".............",
      ".............",
      ".............",
      "......K......",
      ".....KPK.....",
      "......K......",
      ".............",
      ".............",
      "K.K.......K.K",
      ".R.........R.",
      "............."
    ],
    [
      "R...........R",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".K.........K.",
      "R...........R"
    ]
  ]
}

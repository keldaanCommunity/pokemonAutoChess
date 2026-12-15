import type { PixelArt } from "./pixel-art-grid"

/**
 * FIGHTING auto-attack base: a flexing ki ball, strike mark trail, kiai launch and combo impact.
 * The reds are those of the fighting synergy icon (types/FIGHTING.svg) with a peach core and a dark red outline:
 * no yellow or orange, which fire uses, and no blue aura, which water, ice and dragon use.
 * Fighting hits in combos: the ball flexes and the impact lands one, two, then the big strike, where electric
 * jitters, water drips, fire rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases,
 * rock falls, fairy twinkles, ice freezes, poison bubbles, flora blooms, dragon orbits, sound keeps the beat,
 * dark devours light and steel grinds.
 */
const FIGHTING_PALETTE = {
  W: "#ffffff",
  P: "#ffc6ad",
  K: "#f33218",
  R: "#ad2220",
  D: "#5c0e0c"
}

/** A ki ball flying to its target, squashing and stretching like a flexed muscle. */
export const FIGHTING_BALL: PixelArt = {
  key: "auto-attack/fighting/ball",
  palette: FIGHTING_PALETTE,
  frameDuration: 80,
  frames: [
    [
      "...........",
      "....DDD....",
      "..DRKKKRD..",
      "..RKKKKKR..",
      ".DKKPPPKKD.",
      ".DKKPPPKKD.",
      ".DKKPPPKKD.",
      "..RKKKKKR..",
      "..DRKKKRD..",
      "....DDD....",
      "..........."
    ],
    [
      "...........",
      "...........",
      "..DRRRRRD..",
      ".DRKKKKKRD.",
      ".RKKPPPKKR.",
      ".RKKPPPKKR.",
      ".RKKPPPKKR.",
      ".DRKKKKKRD.",
      "..DRRRRRD..",
      "...........",
      "..........."
    ],
    [
      "...........",
      "....DDD....",
      "..DRKKKRD..",
      "..RKKKKKR..",
      ".DKKPPPKKD.",
      ".DKKPPPKKD.",
      ".DKKPPPKKD.",
      "..RKKKKKR..",
      "..DRKKKRD..",
      "....DDD....",
      "..........."
    ],
    [
      "...........",
      "...DRRRD...",
      "..DRKKKRD..",
      "..RKKKKKR..",
      "..RKPPPKR..",
      "..RKPPPKR..",
      "..RKPPPKR..",
      "..RKKKKKR..",
      "..DRKKKRD..",
      "...DRRRD...",
      "..........."
    ]
  ]
}

/** Little strike marks that shrink and fade behind the ball. */
export const FIGHTING_TRAIL: PixelArt = {
  key: "auto-attack/fighting/trail",
  palette: FIGHTING_PALETTE,
  frameDuration: 60,
  frames: [
    ["..D..", ".DKD.", "DKPKD", ".DKD.", "..D.."],
    [".....", "..R..", ".RKR.", "..R..", "....."],
    [".....", "..D..", ".DRD.", "..D..", "....."],
    [".....", ".....", "..D..", ".....", "....."]
  ]
}

/** A kiai: strike lines bursting out from the sprite. */
export const FIGHTING_LAUNCH: PixelArt = {
  key: "auto-attack/fighting/launch",
  palette: FIGHTING_PALETTE,
  frameDuration: 45,
  frames: [
    [
      "...........",
      "...........",
      "...........",
      ".....K.....",
      "....K.K....",
      "...K...K...",
      "....K.K....",
      ".....K.....",
      "...........",
      "...........",
      "..........."
    ],
    [
      "...........",
      ".....K.....",
      "..K.....K..",
      "...........",
      "...........",
      ".K.......K.",
      "...........",
      "...........",
      "..K.....K..",
      ".....K.....",
      "..........."
    ],
    [
      ".....R.....",
      ".R.......R.",
      "...........",
      "...........",
      "...........",
      "R.........R",
      "...........",
      "...........",
      "...........",
      ".R.......R.",
      ".....R....."
    ]
  ]
}

/** A combo: two quick small hits either side, then a big strike star (white core first) that opens and fades. */
export const FIGHTING_IMPACT: PixelArt = {
  key: "auto-attack/fighting/impact",
  palette: FIGHTING_PALETTE,
  frameDuration: 55,
  frames: [
    [
      "...............",
      "...............",
      "....D..........",
      "..D.K.D........",
      "...KWK.........",
      ".DKWWWKD.......",
      "...KWK.........",
      "..D.K.D........",
      "....D..........",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "..............."
    ],
    [
      "...............",
      "...............",
      "...............",
      "....D..........",
      "...RRR.........",
      "..DRRRD...D....",
      "...RRR..D.K.D..",
      "....D....KWK...",
      ".......DKWWWKD.",
      ".........KWK...",
      "........D.K.D..",
      "..........D....",
      "...............",
      "...............",
      "..............."
    ],
    [
      ".......D.......",
      "......DDD......",
      "..DD..DKD..DD..",
      "..DKK.KKK.KKD..",
      "...KKKKPKKKK...",
      "....KPPWPPK....",
      ".DDKKPWWWPKKDD.",
      "DDKKPWWWWWPKKDD",
      ".DDKKPWWWPKKDD.",
      "....KPPWPPK....",
      "...KKKKPKKKK...",
      "..DKK.KKK.KKD..",
      "..DD..DKD..DD..",
      "......DDD......",
      ".......D......."
    ],
    [
      ".......R.......",
      "......RRR......",
      "..RR..RKR..RR..",
      "..RKKRK.KRKKR..",
      "...KKKK.KKKK...",
      "...RK.....KR...",
      ".RRKK.....KKRR.",
      "RRK.........KRR",
      ".RRKK.....KKRR.",
      "...RK.....KR...",
      "...KKKK.KKKK...",
      "..RKKRK.KRKKR..",
      "..RR..RKR..RR..",
      "......RRR......",
      ".......R......."
    ],
    [
      "...............",
      ".......R.......",
      "...............",
      "...R.......R...",
      "...............",
      "...............",
      "...............",
      ".R...........R.",
      "...............",
      "...............",
      "...............",
      "...R.......R...",
      "...............",
      ".......R.......",
      "..............."
    ]
  ]
}

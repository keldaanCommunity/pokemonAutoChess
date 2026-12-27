import type { PixelArt } from "./pixel-art-grid"

/**
 * POISON auto-attack base: a bubbling sludge blob, popping bubble trail, spurt launch, fizzing splat impact.
 * The purples are those of Sludge Wave, the acid green that of the former POISON/hit. The former POISON/range
 * greens are the grass ones, and purple alone reads as psychic or ghost: the mix of both is poison's. The green
 * stays on the sludge: alone it vanishes on grass maps, so loose bubbles and specks are light purple.
 * Poison bubbles: bubbles swell and pop on the sludge, in the trail and on impact, where electric jitters,
 * water drips, fire rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases,
 * rock falls, fairy twinkles and ice freezes.
 */
const POISON_PALETTE = {
  W: "#ffffff",
  L: "#d890e8",
  P: "#a010b8",
  D: "#480878",
  G: "#bfec75"
}

/** A sludge blob flying to its target, an acid bubble swelling and popping on it. */
export const POISON_SLUDGE: PixelArt = {
  key: "auto-attack/poison/sludge",
  palette: POISON_PALETTE,
  frameDuration: 80,
  frames: [
    [
      "...DDD...",
      ".DDLLPDD.",
      "DLLLPPPPD",
      "DLPPPPPPD",
      "DPPPPPGPD",
      "DPPPPPPPD",
      ".DPPPPPD.",
      "..DDPDD..",
      "....D...."
    ],
    [
      "...DDD...",
      ".DDLLPDD.",
      "DLLLPPGPD",
      "DLPPPGLGD",
      "DPPPPPGPD",
      "DPPPPPPPD",
      ".DPPPPPD.",
      "..DDDDD..",
      "........."
    ],
    [
      "...DDD.G.",
      ".DDLLPD.G",
      "DLLLPPPDG",
      "DLPPPPPPD",
      "DPPGPPPPD",
      "DPPPPPPPD",
      ".DPPPPPD.",
      "..DDPDD..",
      "....D...."
    ]
  ]
}

/** Sludge drops left behind that bubble up and pop. */
export const POISON_TRAIL: PixelArt = {
  key: "auto-attack/poison/trail",
  palette: POISON_PALETTE,
  frameDuration: 60,
  frames: [
    [".....", "..D..", ".DPD.", "..D..", "....."],
    [".....", "..L..", ".LGL.", "..L..", "....."],
    [".L.L.", "L...L", ".....", "L...L", ".L.L."],
    ["P...P", ".....", ".....", ".....", "P...P"]
  ]
}

/** A sludge spurt spattering drops, then acid specks. */
export const POISON_LAUNCH: PixelArt = {
  key: "auto-attack/poison/launch",
  palette: POISON_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      ".........",
      "....D....",
      "...DPD...",
      "....D....",
      ".........",
      ".........",
      "........."
    ],
    [
      ".........",
      "..P...P..",
      ".........",
      "...DPD...",
      ".P.PLP.P.",
      "...DPD...",
      ".........",
      "...P..P..",
      "........."
    ],
    [
      "....L....",
      ".........",
      ".L.....L.",
      ".........",
      ".........",
      ".........",
      ".L.....L.",
      ".........",
      "....L...."
    ]
  ]
}

/** A sludge splat (white core first) fizzing with acid bubbles that pop as it drains away. */
export const POISON_IMPACT: PixelArt = {
  key: "auto-attack/poison/impact",
  palette: POISON_PALETTE,
  frameDuration: 55,
  frames: [
    [
      ".............",
      ".............",
      ".....DD......",
      "....DPPDPD...",
      "..DDPLLLPD...",
      "..DPLLWLPPD..",
      "...DPWWWLPD..",
      "...PLLWLPD...",
      "..DPPPLLLD...",
      "....DPPDPD...",
      ".....DD......",
      ".............",
      "............."
    ],
    [
      ".............",
      ".....D.......",
      "....DPDDDD...",
      "...DDPPPPD...",
      ".DDPPPPPPD...",
      "..DPGLLLPPD..",
      "..DPPLLLPPPD.",
      "..DPPLLLGPD..",
      "..DPPPPPPP...",
      "..DDDPGPPP...",
      "....DPDDDD...",
      ".....D.......",
      "............."
    ],
    [
      ".............",
      "....DDD......",
      "....PPPDPD...",
      "..LDP..P.PD..",
      ".DPPP....PL..",
      ".DP......PPD.",
      "..DP..G...PD.",
      "..P......PPD.",
      ".DP......PD..",
      ".DDLP..PPPD..",
      "....DPPDDLD..",
      "....DDD......",
      "............."
    ],
    [
      "......LD.....",
      ".............",
      ".LD..........",
      "...........L.",
      ".............",
      ".............",
      "D............",
      ".............",
      "...........D.",
      ".............",
      "..L..........",
      "...D....D.L..",
      "............."
    ]
  ]
}

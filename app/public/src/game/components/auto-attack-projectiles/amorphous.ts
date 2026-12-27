import type { PixelArt } from "./pixel-art-grid"

/**
 * AMORPHOUS auto-attack base: a gel cell, budding daughter cells, a drop pinching in two, a cell division.
 * The green gel takes Reuniclus's own sprite colours (mint shine, green body, dark green core), with a
 * deep green outline so it reads on grass;
 * the lilac of the amorphous icon was left out because psychic, ghost and poison already share the purples.
 * Amorphous divides: the gel wobbles as its bulge goes round and its nucleus drifts inside, daughter cells
 * bud off and dissolve without popping (poison's bubbles pop), and the impact engulfs the target in a
 * membrane that pinches into two cells, then four, which drift apart. Fighting squashes a ball, psychic
 * pulses rings: only amorphous splits.
 */
const AMORPHOUS_PALETTE = {
  W: "#ffffff",
  P: "#8cffce",
  L: "#4ade8c",
  M: "#10a552",
  D: "#006b00",
  K: "#04361b"
}

/** The gel cell: its bulge goes round as an inner lobe drifts, its nucleus drifting the other way. */
export const AMORPHOUS_CELL: PixelArt = {
  key: "auto-attack/amorphous/cell",
  palette: AMORPHOUS_PALETTE,
  frameDuration: 60,
  frames: [
    [
      ".........",
      "...KKKK..",
      "..KDDPPK.",
      ".KPDDPLLK",
      ".KPLLLLMK",
      ".KLLLLMMK",
      "..KLMMMK.",
      "...KKKK..",
      "........."
    ],
    [
      ".........",
      "...KKK...",
      "..KPPLK..",
      ".KPPDDLK.",
      ".KPLDDMK.",
      ".KPPLLMK.",
      ".KPLLMMK.",
      "..KLMMK..",
      "...KKK..."
    ],
    [
      ".........",
      "..KKKK...",
      ".KPPPLK..",
      "KPPLLLLK.",
      "KPLDDLMK.",
      "KLLDDMMK.",
      ".KMMMMK..",
      "..KKKK...",
      "........."
    ],
    [
      "...KKK...",
      "..KPPLK..",
      ".KPPLLMK.",
      ".KDDLMMK.",
      ".KDDLLMK.",
      ".KLLLMMK.",
      "..KLMMK..",
      "...KKK...",
      "........."
    ]
  ]
}

/** A daughter cell budding off: it keeps its membrane and nucleus, then shrinks and dissolves. */
export const AMORPHOUS_TRAIL: PixelArt = {
  key: "auto-attack/amorphous/trail",
  palette: AMORPHOUS_PALETTE,
  frameDuration: 70,
  frames: [
    [".KKK.", "KPLLK", "KLDLK", "KLLMK", ".KKK."],
    [".....", ".KKK.", ".KDK.", ".KKK.", "....."],
    [".....", "..M..", ".MDM.", "..M..", "....."],
    [".....", ".....", "..M..", ".....", "....."]
  ]
}

/** A drop swells, stretches and pinches in two, the halves drifting apart. */
export const AMORPHOUS_LAUNCH: PixelArt = {
  key: "auto-attack/amorphous/launch",
  palette: AMORPHOUS_PALETTE,
  frameDuration: 40,
  frames: [
    [
      "...............",
      "...............",
      "......KKK......",
      ".....KPLLK.....",
      ".....KLLLK.....",
      ".....KLLMK.....",
      "......KKK......",
      "...............",
      "..............."
    ],
    [
      "...............",
      "......KKK......",
      "....KKPPPKK....",
      "....KPLPLLK....",
      "....KLLLLLK....",
      "....KLMLLMK....",
      "....KKMLMKK....",
      "......KKK......",
      "..............."
    ],
    [
      "...............",
      "...............",
      "....KK...KK....",
      "...KDDK.KDDK...",
      "...KDDK.KDDK...",
      "...KLMK.KLMK...",
      "....KK...KK....",
      "...............",
      "..............."
    ],
    [
      "...............",
      "...............",
      "...............",
      "..KKK.....KKK..",
      "..KLK.....KLK..",
      "..KKK.....KKK..",
      "...............",
      "...............",
      "..............."
    ],
    [
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "..............."
    ]
  ]
}

/** A membrane swells round the target, pinches into two cells, then four, which drift apart and shrink. */
export const AMORPHOUS_IMPACT: PixelArt = {
  key: "auto-attack/amorphous/impact",
  palette: AMORPHOUS_PALETTE,
  frameDuration: 45,
  frames: [
    [
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "........KKK........",
      ".......KPPLK.......",
      "......KP...LK......",
      "......KP...MK......",
      "......KL...MK......",
      ".......KLMMK.......",
      "........KKK........",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      "...................",
      ".......KKKKK.......",
      "......KPPPPLK......",
      ".....KPL...LLK.....",
      "....KP.......LK....",
      "...KP.........MK...",
      "...KP...L...L.MK...",
      "...KP..L...L..MK...",
      "...KP.........MK...",
      "...KL.........MK...",
      "....KL..L...LMK....",
      ".....KLL...LMK.....",
      "......KMMMMMK......",
      ".......KKKKK.......",
      "...................",
      "...................",
      "..................."
    ],
    [
      "...................",
      "........KKK........",
      ".....KKKPPPKKK.....",
      "....KPPP...PPPK....",
      "...KP...L...L.LK...",
      "...KP..L...L...MK..",
      "..KP...........MK..",
      "..KP...........MK..",
      "..KPL...L...L...MK.",
      "..KP...L...L...LMK.",
      "..KP............MK.",
      "..KL...........MK..",
      "..KLL...L...L..MK..",
      "...KL..L...L...MK..",
      "...KLL.......MMK...",
      "....KKLMMMMMMKK....",
      "......KKKKKKK......",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      ".......KKKKK.......",
      "....KKKPPPPPKKK....",
      "...KPPP.L...PPLK...",
      "..KP...L...L...LK..",
      "..KP...........LK..",
      ".KP.............MK.",
      ".KP.L...L...D...MK.",
      ".KPL...D...D...LMK.",
      ".KP.............MK.",
      ".KL.............MK.",
      "..KLL...L...L..MK..",
      "..KL...L...L...MK..",
      "...KMMM.....MMMK...",
      "....KKKMMMMMKKK....",
      ".......KKKKK.......",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...KKKKKK.KKKKKK...",
      ".KKPPPLLLKPPPPPLKK.",
      ".KP......M......LK.",
      "KP..D...L...L...LMK",
      "KP.L...L...L...L.MK",
      "KP...............MK",
      ".KL......M......MK.",
      ".KKLMMMMMKLLLMMMKK.",
      "...KKKKKK.KKKKKK...",
      "...................",
      "...................",
      "...................",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      "...................",
      "....KK.......KK....",
      "...KPLK.....KPLK...",
      "..KPDDLK...KPDDLK..",
      "..KLDDMK...KLDDMK..",
      "...KLMMK...KLLMK...",
      "...KMMK.....KMMK...",
      "....KK.......KK....",
      "...KPPK.....KPPK...",
      "...KPLLK...KPPLK...",
      "..KPDDLK...KPDDLK..",
      "..KLDDMK...KLDDMK..",
      "...KLMK.....KLMK...",
      "....KK.......KK....",
      "...................",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      "...................",
      "..KKK.........KKK..",
      "..KLK.........KLK..",
      "..KKK.........KKK..",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "..KKK.........KKK..",
      "..KLK.........KLK..",
      "..KKK.........KKK..",
      "...................",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "..................."
    ]
  ]
}

/** Melee hit: the membrane engulfs the target and divides once, compact and quick. */
export const AMORPHOUS_HIT_DIVISION: PixelArt = {
  key: "auto-attack/amorphous/hit",
  palette: AMORPHOUS_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".....KKK.....",
      "....KPPLK....",
      "...KP...LK...",
      "...KP...MK...",
      "...KL...MK...",
      "....KLMMK....",
      ".....KKK.....",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      "....KKKKK....",
      "...KPPPPLK...",
      "..KP.....LK..",
      ".KP.L...L.LK.",
      ".KPL...L..MK.",
      ".KP.......MK.",
      ".KP.......MK.",
      ".KL.L...L.MK.",
      "..KL...L.MK..",
      "...KLMMMMK...",
      "....KKKKK....",
      "............."
    ],
    [
      ".............",
      ".....KKK.....",
      "...KKPPPKK...",
      ".KKPP...PLKK.",
      ".KP.L...L.LK.",
      "KP.D...D...MK",
      "KP.........MK",
      "KP.........MK",
      ".KL.L...L.MK.",
      ".KKMM..LMMKK.",
      "...KKMMMKK...",
      ".....KKK.....",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      "..KK.....KK..",
      ".KDDK...KDLK.",
      ".KDDK...KDLK.",
      ".KLMK...KLMK.",
      "..KK.....KK..",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".KK.......KK.",
      "KPLK.....KLLK",
      "KLLK.....KLMK",
      ".KK.......KK.",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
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
      ".............",
      ".............",
      "............."
    ]
  ]
}

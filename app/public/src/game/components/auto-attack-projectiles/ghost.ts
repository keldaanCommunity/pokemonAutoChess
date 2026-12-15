import type { PixelArt } from "./pixel-art-grid"

/**
 * GHOST auto-attack base: a soul floating weightless to its target, wisps trail, gathering launch, shadow flame burst.
 * The pale blue and lavenders are the will-o'-wisps of the former GHOST/range (also Poltergeist), the dark
 * violets the outline of Hex and Shadow Ball: bluer and darker than the psychic pinks.
 * Ghost floats: no gravity and no arc, the soul weaves to its target along a sine wave, drifting off and onto
 * the line, its outline rippling, where dark's orb is a smooth slate void that swallows specks of light, and
 * fire, rock and water arc. The impact bursts into a ring of shadow
 * flame that flings puffs of gas which rise, turn and dissolve. Electric jitters, water falls, fire rises,
 * grass spins a leaf, psychic pulses, flying swirls and bug buzzes.
 */
const GHOST_PALETTE = {
  W: "#ffffff",
  P: "#bdcef7",
  L: "#b594de",
  M: "#8c63bd",
  D: "#42217b",
  K: "#210829"
}

/**
 * A soul: a pale will-o'-wisp whose outline never holds still, a ripple running round it as it bobs, with
 * two motes circling it. Symmetric, so it needs no direction: the weave of its flight and its trail give it.
 */
export const GHOST_SOUL: PixelArt = {
  key: "auto-attack/ghost/soul",
  palette: GHOST_PALETTE,
  frameDuration: 70,
  frames: [
    [
      ".............",
      ".............",
      ".....DDD.....",
      "....DMMMD....",
      "...DMLPLD....",
      "...DMPPLMD...",
      "L.DMLPPPLMD.P",
      "..DMLPPPPMD..",
      "...DMMMLLMD..",
      "....DDDDDD...",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".....DD......",
      "....DMMD..P..",
      "...DMLPMD....",
      "...DMPPLMD...",
      "...DMLPPLMD..",
      "...DLPPPLMD..",
      "...DLPLLMD...",
      "..LDMMMDD....",
      "....DDD......",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "......P......",
      "....DDDD.....",
      "...DMLLMDD...",
      "...DMPPLLMD..",
      "...DMPPPPMD..",
      "...DLPPPLMD..",
      "...DLPPMMD...",
      "...DMLMDD....",
      "....DDD......",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      "..P.DDD......",
      "...DMLMDDD...",
      "..DMLPLLLMD..",
      "..DMLPPPPLD..",
      "...DLPPPLMD..",
      "...DMLPLMD...",
      "....DMMDD.L..",
      ".....DD......",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      "...DDDDDD....",
      "..DMLLMMMD...",
      "..DMPPPPLMD..",
      "P.DMLPPPLMD.L",
      "...DMLPPMD...",
      "....DLPLMD...",
      "....DMMMD....",
      ".....DDD.....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "......DDD....",
      "....DDMMMDL..",
      "...DMLLPLD...",
      "..DMLPPPLD...",
      "..DMLPPLMD...",
      "...DMLPPMD...",
      "....DMPLMD...",
      "..P..DMMD....",
      "......DD.....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "......DDD....",
      "....DDMLMD...",
      "...DMMPPLD...",
      "..DMLPPPLD...",
      "..DMPPPPMD...",
      "..DMLLPPMD...",
      "...DDMLLMD...",
      ".....DDDD....",
      "......P......",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "......DD.....",
      "..L.DDMMD....",
      "...DMLPLMD...",
      "..DMLPPPLD...",
      "..DLPPPPLMD..",
      "..DMLLLPLMD..",
      "...DDDMLMD...",
      "......DDD.P..",
      ".............",
      ".............",
      "............."
    ]
  ]
}

/** A wisp of the soul left behind, thinning and fading. */
export const GHOST_TRAIL: PixelArt = {
  key: "auto-attack/ghost/trail",
  palette: GHOST_PALETTE,
  frameDuration: 70,
  frames: [
    [".LLL.", "LLPLL", "LPPPL", "LLPLL", ".LLL."],
    [".....", ".LLL.", ".LPL.", ".LLL.", "....."],
    [".....", "..M..", ".MLM.", "..M..", "....."],
    [".....", ".....", "..M..", ".....", "....."]
  ]
}

/** Gas gathers from a wide ragged ring into a seed with the soul's pale core (no white), which the soul takes over. */
export const GHOST_LAUNCH: PixelArt = {
  key: "auto-attack/ghost/launch",
  palette: GHOST_PALETTE,
  frameDuration: 45,
  frames: [
    [
      "......L......",
      ".....M.M.....",
      "..........L..",
      ".............",
      "L............",
      ".M.........L.",
      "L...........L",
      ".L.........M.",
      "............L",
      ".............",
      "..L..........",
      ".....M.M.....",
      "......L......"
    ],
    [
      ".............",
      ".....LL......",
      "....LMML.....",
      "...LLMMMLL...",
      "..LM.....ML..",
      "..LM.....ML..",
      "..LM.....ML..",
      "..LM.....ML..",
      "..LM.....ML..",
      "...LLMMMLL...",
      ".....LMML....",
      "......LL.....",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      "....LLLL.....",
      "...LMMMMLL...",
      "...LMDLDML...",
      "...LMLPLML...",
      "...LMDLDML...",
      "...LLMMMML...",
      ".....LLLL....",
      ".............",
      ".............",
      "............."
    ]
  ]
}

/** The ball bursts into a ring of shadow flame that widens, then flings puffs of gas that rise, turn and dissolve. */
export const GHOST_IMPACT: PixelArt = {
  key: "auto-attack/ghost/impact",
  palette: GHOST_PALETTE,
  frameDuration: 45,
  frames: [
    [
      "...................",
      "...................",
      "...................",
      "...................",
      "........LLL........",
      ".......LMMMLL......",
      "......LMDDDMML.....",
      "....LLMMDKDDML.....",
      "....MDDDKPKDML.....",
      "....LMDKPWPKDML....",
      ".....LMDKPKDDDM....",
      ".....LMDDKDMMLL....",
      ".....LMMDDDML......",
      "......LLMMML.......",
      "........LLL........",
      "...................",
      "...................",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      "........LL.........",
      ".......LMML........",
      ".......LDDML.......",
      ".....LLMKKMMLLL....",
      "...LLMMDKKDDDDM....",
      "...LMDDKKKKKKDML...",
      "...LMDKKKPKKKDML...",
      "...LMDKKPWPKKDML...",
      "...LMDKKKPKKKDML...",
      "...LMDKKKKKKDDML...",
      "....MDDDDKKDMMLL...",
      "....LLLMMKKMLL.....",
      ".......LMDDL.......",
      "........LMML.......",
      ".........LL........",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      ".......LLLL........",
      "......LMMMML.......",
      ".....LMDDDDMLL.....",
      "...LMMDKKKKDMMLLL..",
      "...LMDDKDDDKDDDML..",
      "...LMKKD...DKKKML..",
      "...LMDD.....DKDML..",
      "...LMDD.....DDML...",
      "..LMDKD.....DDML...",
      "..LMKKKD...DKKML...",
      "..LMDDDKDDDKDDML...",
      "..LLLMMDKKKKDMML...",
      ".....LLMDDDDML.....",
      ".......LMMMML......",
      "........LLLL.......",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      "......LLLLMLL......",
      "...LLLMMMMDMLL.....",
      "...LMDDDDDDDMMLL...",
      "...LDKDD...DDDMLL..",
      "...LMDD.....DDDMML.",
      "..LMDD.......DKDM..",
      "..LMD.........DML..",
      "..LMD.........DML..",
      "..LMD.........DML..",
      "..MDKD.......DDML..",
      ".LMMDDD.....DDML...",
      "..LLMDDD...DDKDL...",
      "...LLMMDDDDDDDML...",
      ".....LLMDMMMMLLL...",
      "......LLMLLLL......",
      "...................",
      "..................."
    ],
    [
      "...................",
      "...................",
      ".......LLL.........",
      "......LMMML........",
      "......LMDML..LLL...",
      "...LL.LLML..LMMML..",
      "..LMLL..L...LMDML..",
      ".LMDML......LLLL...",
      ".LLMML.............",
      "..LLL.........LLL..",
      ".............LMMLL.",
      "...LLLL......LMDML.",
      "..LMDML...L..LLML..",
      "..LMMML..LMLL.LL...",
      "...LLL..LMDML......",
      "........LMMML......",
      ".........LLL.......",
      "...................",
      "..................."
    ],
    [
      "...................",
      ".......LLLL........",
      ".......LMML........",
      ".......LLML...LL...",
      "..LLL...LL...LLML..",
      ".LMML........LMDL..",
      ".LMML.........LLL..",
      "..LL...............",
      "...................",
      "...............LL..",
      "..LLL.........LMML.",
      "..LDML........LMML.",
      "..LMLL...LL...LLL..",
      "...LL...LMLL.......",
      "........LMML.......",
      "........LLLL.......",
      "...................",
      "...................",
      "..................."
    ],
    [
      "........LLLL.......",
      "........LMML.......",
      "..LL.....LL........",
      "..LML..........LLL.",
      "..LML..........LML.",
      "...L...........LLL.",
      "...................",
      "...................",
      "...................",
      ".LLL...........L...",
      ".LML..........LML..",
      ".LLL..........LML..",
      "........LL.....LL..",
      ".......LMML........",
      ".......LLLL........",
      "........LL.........",
      "...................",
      "...................",
      "..................."
    ],
    [
      "...........L.......",
      "..L.L..............",
      "...L...............",
      "................L..",
      ".................L.",
      "...................",
      "...................",
      "...................",
      ".L.................",
      "..L................",
      "...............L...",
      "..............L.L..",
      ".......L...........",
      "........L..........",
      "...................",
      "...................",
      "...................",
      "...................",
      "..................."
    ],
    [
      "....L..............",
      "...................",
      "...................",
      ".................L.",
      "...................",
      "...................",
      "...................",
      ".L.................",
      "...................",
      "...................",
      "..............L....",
      ".......L.......L...",
      "......L............",
      "...................",
      "...................",
      "...................",
      "...................",
      "...................",
      "..................."
    ]
  ]
}

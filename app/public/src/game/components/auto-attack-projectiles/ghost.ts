import type { PixelArt } from "./pixel-art-grid"

/**
 * GHOST auto-attack base: a Shadow Ball wrapped in ghost gas, gas wisps trail, gathering launch, shadow flame burst.
 * The pale blue and lavenders are the will-o'-wisps of the former GHOST/range (also Poltergeist), the dark
 * violets the outline of Hex and Shadow Ball: bluer and darker than the psychic pinks.
 * Ghost billows: a ragged gas aura, like Gastly's, licks round a dark core and never holds its shape, where
 * dark's orb is a smooth slate void that swallows specks of light. The impact bursts into a ring of shadow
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

/** A Shadow Ball: a round dark core with a glint, its ragged gas aura licking round it in a seamless loop. */
export const GHOST_SHADOW_BALL: PixelArt = {
  key: "auto-attack/ghost/shadow-ball",
  palette: GHOST_PALETTE,
  frameDuration: 60,
  frames: [
    [
      ".............",
      ".....LLL.....",
      "....LMMMLL...",
      "...LLDDDMM...",
      ".LLLDPKKDM...",
      ".MMDPWKKKDL..",
      ".LMDKKKKKDML.",
      "..LDKKKKKDMM.",
      "...MDKKKDLLL.",
      "...MMDDDLL...",
      "...LLMMML....",
      ".....LLL.....",
      "............."
    ],
    [
      ".....LL......",
      ".....MM......",
      "....LMML.....",
      "...LLDDDLLL..",
      "..MMDPKKDML..",
      "..LDPWKKKDML.",
      ".LMDKKKKKDML.",
      ".LMDKKKKKDL..",
      "..LMDKKKDMM..",
      "..LLLDDDLL...",
      ".....LMML....",
      "......MM.....",
      "......LL....."
    ],
    [
      ".............",
      "......LL.....",
      "....LMMM.....",
      "..LLMDDDLLLL.",
      "..LMDPKKDMMM.",
      "..LDPWKKKDML.",
      "..LDKKKKKDL..",
      ".LMDKKKKKDL..",
      ".MMMDKKKDML..",
      ".LLLLDDDMLL..",
      ".....MMML....",
      ".....LL......",
      "............."
    ],
    [
      ".............",
      ".............",
      "..LMLLLML....",
      "..LMMDDDMML..",
      "...MDPKKDMML.",
      "..LDPWKKKDML.",
      "..LDKKKKKDL..",
      ".LMDKKKKKDL..",
      ".LMMDKKKDM...",
      "..LMMDDDMML..",
      "....LMLLLML..",
      ".............",
      "............."
    ],
    [
      ".............",
      "........LL...",
      "..LLLLLLML...",
      "..LMMDDDMM...",
      "..LMDPKKDM...",
      "..LDPWKKKDML.",
      ".LMDKKKKKDML.",
      ".LMDKKKKKDL..",
      "...MDKKKDML..",
      "...MMDDDMML..",
      "...LMLLLLLL..",
      "...LL........",
      "............."
    ],
    [
      ".............",
      "........LL...",
      "....MLLMMM...",
      "...LMDDDML...",
      "..LMDPKKDL...",
      ".LMDPWKKKDL..",
      ".LMDKKKKKDML.",
      "..LDKKKKKDML.",
      "...LDKKKDML..",
      "...LMDDDML...",
      "...MMMLLM....",
      "...LL........",
      "............."
    ]
  ]
}

/** A wisp of gas left behind, thinning and dissolving. */
export const GHOST_TRAIL: PixelArt = {
  key: "auto-attack/ghost/trail",
  palette: GHOST_PALETTE,
  frameDuration: 70,
  frames: [
    [".LL..", "LMML.", "LMMML", ".LML.", "..L.."],
    [".L...", "LML..", ".LMLL", "..LL.", "....."],
    ["L....", ".L.L.", "..L..", "...L.", "....."]
  ]
}

/** Gas gathers from a wide ragged ring into a dark seed, which the flying ball takes over. */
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
      "...LMDPDML...",
      "...LMPWPML...",
      "...LMDPDML...",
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

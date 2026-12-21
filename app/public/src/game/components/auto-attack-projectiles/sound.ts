import type { PixelArt } from "./pixel-art-grid"

/**
 * SOUND auto-attack base: a bobbing note, a trail of rising notes, sound arc launch, burst and notes impact.
 * The hot pink and wine outline are those of the sound synergy icon (types/SOUND.svg): one hue family like
 * every other type, where the former SOUND/range notes were multicolored. Notes and their wine outline keep
 * it apart from fairy's paler pink hearts.
 * Sound keeps the beat: the note bobs in rhythm as it flies straight (an arc read as a note falling under
 * gravity), the notes it leaves and those off the target rise, where
 * electric jitters, water drips, fire rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes,
 * ghost phases, rock falls, fairy twinkles, ice freezes, poison bubbles, flora blooms and dragon orbits.
 */
const SOUND_PALETTE = {
  W: "#ffffff",
  L: "#ffb0c8",
  M: "#ff6095",
  N: "#c8305e",
  D: "#5c2537"
}

/**
 * A beamed note flying straight to its target, bobbing 2 art px up and down at an even pace: a float in
 * rhythm, where a bounce that lingers at the top would read as falling.
 */
export const SOUND_NOTE: PixelArt = {
  key: "auto-attack/sound/note",
  palette: SOUND_PALETTE,
  frameDuration: 80,
  frames: [
    [
      "...NNNNN.",
      "...NLLLN.",
      "...NNNNN.",
      "...N...N.",
      "...N...N.",
      ".NNN.NNN.",
      "NLMNNLMN.",
      "NMMNNMMN.",
      ".NN..NN..",
      ".........",
      "........."
    ],
    [
      ".........",
      "...NNNNN.",
      "...NLLLN.",
      "...NNNNN.",
      "...N...N.",
      "...N...N.",
      ".NNN.NNN.",
      "NLMNNLMN.",
      "NMMNNMMN.",
      ".NN..NN..",
      "........."
    ],
    [
      ".........",
      ".........",
      "...NNNNN.",
      "...NLLLN.",
      "...NNNNN.",
      "...N...N.",
      "...N...N.",
      ".NNN.NNN.",
      "NLMNNLMN.",
      "NMMNNMMN.",
      ".NN..NN.."
    ],
    [
      ".........",
      "...NNNNN.",
      "...NLLLN.",
      "...NNNNN.",
      "...N...N.",
      "...N...N.",
      ".NNN.NNN.",
      "NLMNNLMN.",
      "NMMNNMMN.",
      ".NN..NN..",
      "........."
    ]
  ]
}

/** An eighth note left behind: it rises 4 art px as it darkens and fades. */
export const SOUND_TRAIL_EIGHTH: PixelArt = {
  key: "auto-attack/sound/trail-eighth",
  palette: SOUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      ".....",
      ".....",
      ".....",
      ".....",
      "..N..",
      "..NN.",
      "..N.N",
      "..N..",
      "MMN..",
      "MM..."
    ],
    [
      ".....",
      ".....",
      ".....",
      "..N..",
      "..NN.",
      "..N.N",
      "..N..",
      "MMN..",
      "MM...",
      "....."
    ],
    [
      ".....",
      ".....",
      "..N..",
      "..NN.",
      "..N.N",
      "..N..",
      "NNN..",
      "NN...",
      ".....",
      "....."
    ],
    [
      ".....",
      "..D..",
      "..DD.",
      "..D.D",
      "..D..",
      "NND..",
      "NN...",
      ".....",
      ".....",
      "....."
    ],
    [
      ".....",
      ".....",
      ".....",
      ".....",
      "DD...",
      "DD...",
      ".....",
      ".....",
      ".....",
      "....."
    ]
  ]
}

/** A quarter note left behind, rising and fading like the eighth. */
export const SOUND_TRAIL_QUARTER: PixelArt = {
  key: "auto-attack/sound/trail-quarter",
  palette: SOUND_PALETTE,
  frameDuration: 60,
  frames: [
    ["...", "...", "...", "...", "..N", "..N", "..N", "..N", "MMN", "MM."],
    ["...", "...", "...", "..N", "..N", "..N", "..N", "MMN", "MM.", "..."],
    ["...", "...", "..N", "..N", "..N", "..N", "NNN", "NN.", "...", "..."],
    ["...", "..D", "..D", "..D", "..D", "NND", "NN.", "...", "...", "..."],
    ["...", "...", "...", "...", "DD.", "DD.", "...", "...", "...", "..."]
  ]
}

/** Two beamed notes left behind, rising and fading like the eighth. */
export const SOUND_TRAIL_BEAMED: PixelArt = {
  key: "auto-attack/sound/trail-beamed",
  palette: SOUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "......",
      "......",
      "......",
      "......",
      "..NNNN",
      "..N..N",
      "..N..N",
      "MMNMMN",
      "MM.MM."
    ],
    [
      "......",
      "......",
      "......",
      "..NNNN",
      "..N..N",
      "..N..N",
      "MMNMMN",
      "MM.MM.",
      "......"
    ],
    [
      "......",
      "......",
      "..NNNN",
      "..N..N",
      "..N..N",
      "NNNNNN",
      "NN.NN.",
      "......",
      "......"
    ],
    [
      "......",
      "..DDDD",
      "..D..D",
      "..D..D",
      "NNDNND",
      "NN.NN.",
      "......",
      "......",
      "......"
    ],
    [
      "......",
      "......",
      "......",
      "DD.DD.",
      "DD.DD.",
      "......",
      "......",
      "......",
      "......"
    ]
  ]
}

/** Dropped in turn, so the trail reads as a melody rather than a dotted line. */
export const SOUND_TRAILS = [
  SOUND_TRAIL_EIGHTH,
  SOUND_TRAIL_QUARTER,
  SOUND_TRAIL_BEAMED
]

/** Sound arcs opening out from the sprite. */
export const SOUND_LAUNCH: PixelArt = {
  key: "auto-attack/sound/launch",
  palette: SOUND_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      ".........",
      "...M.M...",
      "..M...M..",
      "...M.M...",
      ".........",
      ".........",
      "........."
    ],
    [
      ".........",
      ".........",
      "..M...M..",
      ".MM...MM.",
      ".M.....M.",
      ".MM...MM.",
      "..M...M..",
      ".........",
      "........."
    ],
    [
      ".........",
      ".N.....N.",
      "NN.....NN",
      "N.......N",
      "N.......N",
      "N.......N",
      "NN.....NN",
      ".N.....N.",
      "........."
    ]
  ]
}

/** A spiky sound burst (white core first), then notes flying up from the target. */
export const SOUND_IMPACT: PixelArt = {
  key: "auto-attack/sound/impact",
  palette: SOUND_PALETTE,
  frameDuration: 55,
  frames: [
    [
      ".............",
      ".............",
      ".....D.D.....",
      ".....M.M.....",
      "...DDMDMDD...",
      "....MWMWM....",
      "..DMWWWWWMD..",
      "....MWMWM....",
      "...DDMDMDD...",
      ".....M.M.....",
      ".....D.D.....",
      ".............",
      "............."
    ],
    [
      ".............",
      "....DD.DD....",
      "....MMDMD....",
      ".DMDD.M.DMM..",
      "..DMM.MMMMD..",
      "...M....MMD..",
      ".MM.......MM.",
      "..DMM....M...",
      "..DMMMM.MMD..",
      "..MMD.M.DDMD.",
      "....DMDMM....",
      "....DD.DD....",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".........N...",
      "...D.....NN..",
      "...DD....N...",
      "...DLD.MMN...",
      "...D.LDMM..D.",
      "...D..D....DD",
      ".DDD.......D.",
      "DLLMD....MMD.",
      "DMMMD....MM..",
      ".DDD........."
    ],
    [
      ".............",
      ".............",
      ".........N...",
      "..D......NN..",
      "..DD.....N...",
      "..D....MMN...",
      "MMD....MM..D.",
      "MM.........DD",
      "...........D.",
      ".........MMD.",
      ".........MM..",
      ".............",
      "............."
    ]
  ]
}

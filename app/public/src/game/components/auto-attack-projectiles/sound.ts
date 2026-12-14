import type { PixelArt } from "./pixel-art-grid"

/**
 * SOUND auto-attack base: a bouncing note, rising note trail, sound arc launch, burst and notes impact.
 * The hot pink and wine outline are those of the sound synergy icon (types/SOUND.svg): one hue family like
 * every other type, where the former SOUND/range notes were multicolored. Notes and their wine outline keep
 * it apart from fairy's paler pink hearts.
 * Sound keeps the beat: the note bounces in rhythm and notes fly up off the target, where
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

/** A beamed note flying to its target, bouncing on the beat. */
export const SOUND_NOTE: PixelArt = {
  key: "auto-attack/sound/note",
  palette: SOUND_PALETTE,
  frameDuration: 110,
  frames: [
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
      ".NN..NN.."
    ],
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
      "........."
    ]
  ]
}

/** Little notes left behind that rise and fade. */
export const SOUND_TRAIL: PixelArt = {
  key: "auto-attack/sound/trail",
  palette: SOUND_PALETTE,
  frameDuration: 70,
  frames: [
    ["....", "....", "..D.", "..DD", "..D.", "MMD.", "MM.."],
    ["....", "..N.", "..NN", "..N.", "MMN.", "MM..", "...."],
    ["..N.", "..NN", "..N.", "NNN.", "NN..", "....", "...."],
    ["....", "....", "....", "NN..", "....", "....", "...."]
  ]
}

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

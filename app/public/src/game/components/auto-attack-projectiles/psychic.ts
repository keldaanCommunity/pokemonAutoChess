import type { PixelArt } from "./pixel-art-grid"

/**
 * PSYCHIC auto-attack base: launch ring, pulsing orb in flight, ripple trail, impact shockwave.
 * The palette is the one of the game's psychic attacks (the former PSYCHIC/hit, Psybeam, Meditate), with
 * the pale pink of PSYCHIC/melee, so these effects match the psychic melee animation.
 * Psychic pulses: rings swell around the orb and its trail spreads as ripples, where electric jitters,
 * water falls, fire rises and grass spins. It flies by telekinesis: held up off the caster, then thrown
 * straight at the target, speeding up all the way (no arc, which read as gravity).
 */
const PSYCHIC_PALETTE = {
  W: "#ffffff",
  L: "#d694de",
  M: "#ad6bb5",
  D: "#843984",
  // The pale pink of PSYCHIC/melee: the game's violets are as dark as most maps, the orb needs a light core.
  P: "#ffc6d6"
}

/** A glowing orb whose ring swells out and fades, over and over; light shades keep it on dark maps. */
export const PSYCHIC_ORB: PixelArt = {
  key: "auto-attack/psychic/orb",
  palette: PSYCHIC_PALETTE,
  frameDuration: 80,
  frames: [
    [
      "...........",
      "...........",
      "....DDD....",
      "...DLPLD...",
      "..DLPPPLD..",
      "..DLPPLMD..",
      "..DMLLMMD..",
      "...DMMMD...",
      "....DDD....",
      "...........",
      "..........."
    ],
    [
      "...LLLLL...",
      "..L.....L..",
      ".L..DDD..L.",
      "L..DLPLD..L",
      "L.DLPPPLD.L",
      "L.DLPPLMD.L",
      "L.DMLLMMD.L",
      "L..DMMMD..L",
      ".L..DDD..L.",
      "..L.....L..",
      "...LLLLL..."
    ],
    [
      "...M.M.M...",
      "...........",
      "M...DDD...M",
      "...DLPLD...",
      "M.DLPPPLD.M",
      "..DLPPLMD..",
      "M.DMLLMMD.M",
      "...DMMMD...",
      "M...DDD...M",
      "...........",
      "...M.M.M..."
    ]
  ]
}

/** Ripples left behind the orb: a spark that opens into a ring and fades. */
export const PSYCHIC_TRAIL: PixelArt = {
  key: "auto-attack/psychic/trail",
  palette: PSYCHIC_PALETTE,
  frameDuration: 55,
  frames: [
    [".....", ".....", "..P..", ".....", "....."],
    [".....", "..L..", ".L.L.", "..L..", "....."],
    [".MMM.", "M...M", "M...M", "M...M", ".MMM."],
    ["..D..", ".....", "D...D", ".....", "..D.."]
  ]
}

/** A ring opens where the orb leaves the caster; no white, which would read as a hit. */
export const PSYCHIC_LAUNCH: PixelArt = {
  key: "auto-attack/psychic/launch",
  palette: PSYCHIC_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "...P...",
      "..P.P..",
      "...P...",
      ".......",
      "......."
    ],
    [
      "..LLL..",
      ".L...L.",
      "L.....L",
      "L.....L",
      "L.....L",
      ".L...L.",
      "..LLL.."
    ],
    [
      "..M.M..",
      ".......",
      "M.....M",
      ".......",
      "M.....M",
      ".......",
      "..M.M.."
    ]
  ]
}

/** Shockwave: a white core, then rings that open one inside the other and fade. */
export const PSYCHIC_IMPACT: PixelArt = {
  key: "auto-attack/psychic/impact",
  palette: PSYCHIC_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....MLM.....",
      "....MLWLM....",
      "....LWWWL....",
      "....MLWLM....",
      ".....MLM.....",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".....LLL.....",
      "....L...L....",
      "...L..M..L...",
      "..L..MLM..L..",
      "..L.MLWLM.L..",
      "..L..MLM..L..",
      "...L..M..L...",
      "....L...L....",
      ".....LLL.....",
      ".............",
      "............."
    ],
    [
      "....MMMMM....",
      "..MM.....MM..",
      ".M.........M.",
      ".M...LLL...M.",
      "M...L...L...M",
      "M..L.....L..M",
      "M..L..M..L..M",
      "M..L.....L..M",
      "M...L...L...M",
      ".M...LLL...M.",
      ".M.........M.",
      "..MM.....MM..",
      "....MMMMM...."
    ],
    [
      "....M.M.M....",
      "..M.......M..",
      ".............",
      ".M....L....M.",
      ".............",
      "M...........M",
      "M..L.....L..M",
      "M...........M",
      ".............",
      ".M....L....M.",
      ".............",
      "..M.......M..",
      "....M.M.M...."
    ]
  ]
}

import type { PixelArt } from "./pixel-art-grid"

/**
 * DRAGON auto-attack base: an orb with an orbiting ring, shed scale trail, ring launch, ring burst impact.
 * The indigos are those of Twister and the cyan core that of Dragon Rage; the former DRAGON/range violet is
 * already psychic's, ghost's and poison's. Zygarde's green variant (DRAGON_GREEN) draws the same grids with
 * Core Enforcer's greens instead of tinting them.
 * Dragon orbits: a ring turns around the orb and widens on impact, where electric jitters, water drips, fire
 * rises, grass spins a leaf, psychic pulses, flying swirls, bug buzzes, ghost phases, rock falls, fairy
 * twinkles, ice freezes, poison bubbles and flora blooms.
 */
const DRAGON_PALETTE = {
  W: "#ffffff",
  C: "#71e3ff",
  L: "#c0c0f8",
  M: "#8880f8",
  I: "#6860f0",
  D: "#4840e0"
}

/** Zygarde's green: Core Enforcer's greens, outlined with Zygarde's near-black (green alone vanishes on grass maps). */
const DRAGON_GREEN_PALETTE = {
  W: "#ffffff",
  C: "#d4fcd0",
  L: "#a2f8a0",
  M: "#65f858",
  I: "#107808",
  D: "#1a2e16"
}

/** An energy orb flying to its target, a tilted ring orbiting it (back half behind the orb, front half over it). */
const ORB_FRAMES = [
  [
    "...........",
    "...........",
    "....DDD....",
    "...DLLLD...",
    "IIDLLCLLDII",
    "M.DLCCCLD.M",
    "MMMMMMMMMMM",
    "...DLLLD...",
    "....DDD....",
    "...........",
    "..........."
  ],
  [
    "...........",
    ".MII.......",
    ".M.IDDD....",
    ".MMDLLLD...",
    "..MMLCLLD..",
    "..DMMCCLD..",
    "..DLMMLLD..",
    "...DLMMDII.",
    "....DDMM.I.",
    ".......MMM.",
    "..........."
  ],
  [
    "....MMI....",
    "....M.I....",
    "....MDD....",
    "...DMLLD...",
    "..DLMCLLD..",
    "..DLMCCLD..",
    "..DLMCLLD..",
    "...DMLLD...",
    "....MDD....",
    "....M.I....",
    "....MMI...."
  ],
  [
    "...........",
    ".......MMM.",
    "....DDMM.I.",
    "...DLMMDII.",
    "..DLMMLLD..",
    "..DMMCCLD..",
    "..MMLCLLD..",
    ".MMDLLLD...",
    ".M.IDDD....",
    ".MII.......",
    "..........."
  ]
]

export const DRAGON_ORB: PixelArt = {
  key: "auto-attack/dragon/orb",
  palette: DRAGON_PALETTE,
  frameDuration: 60,
  frames: ORB_FRAMES
}

export const DRAGON_GREEN_ORB: PixelArt = {
  key: "auto-attack/dragon-green/orb",
  palette: DRAGON_GREEN_PALETTE,
  frameDuration: 60,
  frames: ORB_FRAMES
}

/** Dragon scales shed along the way. */
const TRAIL_FRAMES = [
  [".M.", "MLD", ".D."],
  [".I.", "IMD", ".D."],
  ["...", ".I.", "..."]
]

export const DRAGON_TRAIL: PixelArt = {
  key: "auto-attack/dragon/trail",
  palette: DRAGON_PALETTE,
  frameDuration: 60,
  frames: TRAIL_FRAMES
}

export const DRAGON_GREEN_TRAIL: PixelArt = {
  key: "auto-attack/dragon-green/trail",
  palette: DRAGON_GREEN_PALETTE,
  frameDuration: 60,
  frames: TRAIL_FRAMES
}

/** A flare opening into a flat ring. */
const LAUNCH_FRAMES = [
  [
    ".........",
    ".........",
    ".........",
    "...MMM...",
    "...MCM...",
    "...MMM...",
    ".........",
    ".........",
    "........."
  ],
  [
    ".........",
    ".........",
    ".........",
    "..IIIII..",
    ".II.C.II.",
    "..MMMMM..",
    ".........",
    ".........",
    "........."
  ],
  [
    ".........",
    ".........",
    "..IIIII..",
    "III...III",
    "I.......I",
    "III...III",
    "..IIIII..",
    ".........",
    "........."
  ]
]

export const DRAGON_LAUNCH: PixelArt = {
  key: "auto-attack/dragon/launch",
  palette: DRAGON_PALETTE,
  frameDuration: 45,
  frames: LAUNCH_FRAMES
}

export const DRAGON_GREEN_LAUNCH: PixelArt = {
  key: "auto-attack/dragon-green/launch",
  palette: DRAGON_GREEN_PALETTE,
  frameDuration: 45,
  frames: LAUNCH_FRAMES
}

/** The orb flares white, its ring widens and breaks, scattering scales. */
const IMPACT_FRAMES = [
  [
    ".............",
    ".............",
    "..MII........",
    "..M.IDDD.....",
    "..MMDCCCD....",
    "...MCCWCCD...",
    "...MMWWWCD...",
    "...DMMWCCD...",
    "....DMMCDII..",
    ".....DMMM.I..",
    "........MMM..",
    ".............",
    "............."
  ],
  [
    ".............",
    "...MM........",
    "..LMMMM......",
    ".LL...MM.....",
    ".LL...LMM....",
    "..L..LCLMM...",
    "..LLLCWCLMM..",
    "...LLLCL..M..",
    "....LLL...MM.",
    ".....LL...MM.",
    "......LLLLL..",
    "........LL...",
    "............."
  ],
  [
    ".............",
    "..IIIII......",
    ".II..MDII....",
    ".I......IID..",
    ".I.......II..",
    ".IMD......I..",
    ".I.........I.",
    "..I.......MI.",
    "..II.......I.",
    "...II......I.",
    "....II.MD.II.",
    "......IIIII..",
    "............."
  ],
  [
    ".............",
    ".....ID......",
    "..........ID.",
    ".............",
    ".ID..........",
    ".............",
    ".............",
    ".............",
    "...........ID",
    ".............",
    "..ID.........",
    ".......ID....",
    "............."
  ]
]

export const DRAGON_IMPACT: PixelArt = {
  key: "auto-attack/dragon/impact",
  palette: DRAGON_PALETTE,
  frameDuration: 55,
  frames: IMPACT_FRAMES
}

export const DRAGON_GREEN_IMPACT: PixelArt = {
  key: "auto-attack/dragon-green/impact",
  palette: DRAGON_GREEN_PALETTE,
  frameDuration: 55,
  frames: IMPACT_FRAMES
}

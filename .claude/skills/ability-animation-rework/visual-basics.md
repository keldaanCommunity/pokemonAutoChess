# Visual basics

Rules for every effect: readability, sizes, palettes, ground perspective, resizing and Phaser drawing pitfalls. Effect-family patterns live in [effects-travel-impact.md](effects-travel-impact.md), [effects-area.md](effects-area.md) and [effects-caster.md](effects-caster.md).

## Readability

- Build a clear anticipation, motion, contact and fade. Do not hide units, health bars or neighboring cells longer than needed, and avoid large flashes; a contact cloud may cover its target for about 0.5 s.
- Size for the fit-board canvas at 100% (720–820 px for the whole board, slightly under one screen pixel per world pixel). Minimums that read: particles and motes 6 px (4 px ones barely show on the fit board), spark strokes 3 px (4 px and about 20 px long for caster cues, which battle zoom shrinks), drops 4–6 px wide; over a body of the same hue, double them (drops 7–8 px with a dark outline, tendril strokes 6 px at the base). A contact cue must reach beyond any flash drawn over it, and a body cue must wait until opaque layers over the body have thinned out.
- Details at a caster's feet hide behind the sprite, and shapes in the background's or the Pokemon's own hue or luminance vanish (a gold pop on Combee, violet bubbles on grey ground). Move them toward the footprint's edge and give them a dark outline, a light highlight or a contrasting tone before enlarging them.
- Scale detail to on-screen time: a fast projectile needs a clear silhouette and a few high-contrast cues, not filaments.
- When particles mix two materials, give each a random mix value over 0–1 and interpolate fill, outline, highlight and alpha with `interpolateColor`; intermediate tones (murky water) read better than two fixed variants.
- Low-alpha warm fills (a gold or orange disc or halo) over grey or dark ground read as a muddy stain, and thin strokes fading linearly turn into brown dashes, as do dark outlines fading with their gold fill. Lowering the alpha of a yellow layer turns it mustard: lighten its color in the same edit. Prefer opaque cores or a stroke, fade halos with a steep (cubic) falloff, keep streaks opaque for most of their life before a short fade, fade outlines at alpha squared, and thin a crescent out, or open a disc into a ring from its center, rather than fading it. Thin dark-red strokes on dark ground read as legs or tentacles: give ground cracks an outline at least 10 px wide, taper them, and retract them before they cool to dark red.
- Judge proportions against the reference and the Pokemon at normal scale, not against the old effect. Skip per-target cues that status visuals would hide.
- A brief FILL tint of the target in the move's main color sells contact or a status cheaply (`addPokemonTintOverlay`; contact: peak about 0.5 within 60 ms, gone by about 280 ms; soaked: peak 0.5, short hold). Check it against every user's sprite before proposing a peak: a hue far from the sprite's needs about 0.7 (orange or gold over green reads olive at 0.5).

## Assets and palettes

- Sample colors from opaque pixels of several frames in `app/public/src/assets/abilities{tps}` (or the Pokemon's sprite, or the game icon), not from a composited screenshot. Use the sampled shadow, midtone and highlight for procedural parts; keep the ability's palette unless a change was asked or the references all show another material.
- An ability with a single user takes only colors already seen on that Pokemon: the effect drawn in its ability sprite and its auto attack's palette (export it from `auto-attack-projectiles/` rather than copying values, `charge-beam.ts`). Do not add a more saturated body or a darker outline of your own for contrast. Give the hex values and their origin in the proposal, and compare sprite, auto attack and ability side by side before showing. In a pale palette, keep pure white for the cores of wide shapes (off-white looks milky) and out of thin arcs, or everything reads white.
- Before drawing a material procedurally, ask whether a source sprite sheet exists and offer adding it to `abilities{tps}` (the user repacks the atlas); generating a texture in code is the fallback. Inspect every frame at native size before naming its role (the `FIRE` frame 0 is a spawn spark, not a ring).
- Next to pixel sprites, draw procedural strokes and dots on a 2 px grid with `fillRect`; smooth lines, circles and outlines read as a different style (`fillPixelRing` in `terrain-pulse.ts` draws rings and discs in 2 px rows).
- To reproduce an asset's material without its sprites, inspect early, full and dissipating frames enlarged with nearest-neighbor, then reproduce its contour steps, internal shading, tone count and fragmentation with bounded geometry, not a recolored ellipse.
- A cue colored from a secondary palette of a sprite (the blue sparkles inside a fire sprite) does not stand on its own: build new cues from the move's dominant material.
- Gate form-specific particles on the identified Pokemon, matching normal and shiny palettes; keep user-requested ability-wide motifs on every user. Prefer sampled shadow or midtone outlines over black unless the reference has black.
- For a palette that depends on the caster's form or types, read it from the caster sprite at the cast cell, not the broadcast (`judgement.ts`). Dynamic forms keep their `name` and change `pokemon.index` (`PkmByIndex[index]` gives `ARCEUS_FIRE`; mapping in `ArceusFormPerSynergy`), and `pokemon.types` is empty in the viewer. Use a fallback chain (displayed form, first type's form, default) with the per-type palettes of `animations/type-palettes.ts` (`getTypePalette`), and `SYNERGY_COLORS` only for secondary accents; type-mixed accents can only be checked in battle. A form locked at evolution while its item can be swapped reads the held item first (Silvally's memory, `multi-attack.ts`); the viewer has no items, so it only shows the form fallback.
- For "less bright" feedback, darken colors and keep alpha, timing and geometry.

## Ground perspective

- Every ground halo, ripple, wave and dome footprint uses `GROUND_EFFECT_HEIGHT_RATIO` (0.50) for its height/width ratio, consistently across ellipse, fill and dome base. It does not set a dome's height and does not apply to rings around a body. Compare another ratio only when the user explicitly asks, at the same phase and zoom.

## Resizing and retiming

- Apply percentage feedback to the current version (reduce 1.5x by 20% → 1.2x); ask whether a multiplier is relative to the original or the current version when unclear.
- Resize one role (caster, target, ally) by scaling that role's centered layers once, including initial, peak and fade scales; keep drawing coordinates relative to the cell and leave travel unchanged unless included.
- Lengthen one role by extending its own phase window, not a shared timeline that would retime contacts. A whole-effect slowdown scales all visual windows without moving the start or gameplay. Treat rise, hold, fade and total as separate intervals: slowing an expansion lengthens its rise and moves fade and total with it.
- Apply a speed multiplier to the layer's own duration or angular velocity; accelerate a rotating contour and its highlights together. Keep cleanup and preview duration past the last staggered particle's delay plus lifetime.
- For a weapon length or width change, scale the blade in its local axes and keep grip and guard in an unscaled layer so the pivot stays put.
- Quote sizes measured on a capture, not read from constants (a `width` can be a half width, a container can be scaled). If the user cites a viewer timestamp as the size reference, measure that frame first; elapsed preview time is not local tween progress when movement waits precede the cast.
- Alpha is capped at 1: when a layer is already opaque, raise visibility through size, contrast or hold instead.

## Phaser drawing pitfalls

- `Graphics.fillPoints` and `strokePoints` need `Phaser.Math.Vector2[]` (import `Phaser` as a value), not plain objects, or typecheck fails.
- Set `lineStyle` before adding points to a variable-width path: the WebGL renderer records widths as points are added.
- The game uses `pixelArt: true`: stacked alpha strips show as steps, and a taper thinner than about 2 px breaks into dashes, so end the shape there. Use `fillGradientStyle` with per-corner alpha in WebGL and a flat lower-alpha fallback for `Phaser.CANVAS` (`geomancy.ts`).
- `BlendModes.ADD` on every layer washes saturated colors to white on light maps; draw bodies in normal blend and keep ADD for a thin core or leading edge.
- A crescent is a polygon of an outer arc and an offset inner arc; keep its halo near 0.12 alpha or it reads as a bubble.

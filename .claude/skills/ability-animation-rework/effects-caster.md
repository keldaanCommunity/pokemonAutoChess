# Caster, buff and healing visuals

Patterns for effects centered on the caster or on allies. Team payloads are in [targeting.md](targeting.md#team-wide-effects).

## Caster cues

- A body envelope or aura that follows the silhouette is an outline of FILL-tinted copies behind the image: `addPokemonRims(scene, pokemon, layers)` (outer layer first), then `syncPokemonRims(rims, source, alpha, radiusOf)` each frame, animating the offset radius to undulate or tighten (`acid-armor.ts`). Sibling abilities read apart at a glance by rim color (crimson `WICKED_BLOW`, blue `SURGING_STRIKES`). Never scale a copy: frames are padded and asymmetric, so it slides off the body.
- Anything that surrounds a Pokemon (halo, storm, spiral, rings) is split into a layer behind and a layer in front of the sprite, with the front part translucent and brief so the Pokemon stays readable; leave the center clear. Size it well beyond the sprite (radius about 45 px or more) or the sprite and its back layer hide it, and give pale palettes a darker rim on grey ground.
- An aura swirling behind the caster is rows of bent torn flames whose radii vary by 10–35%, so that the colors marble (`fiery-wrath.ts`). Even teeth around a disc read as a saw blade, clean concentric colors as a target.
- Rising light streaks are tapered lozenges, widest near their base: a saturated glow about 8 px wide around a 3 px white core. Rectangles with a pale translucent halo read as grey bars on grey ground (`fleur-cannon.ts`), and curved blades with a dark outline or more than about 7 px wide read as leaves. Fan them outward, the steep ones behind the body.
- An energy curtain rising around a unit is two halves of 4 px columns standing on the ground ellipse, pale at the base and saturated at the tip. Give each column a random height, lower at both sides (even heights read as a box), keep the front half about a third as tall as the back, and end it by dropping the columns at random times rather than fading it (`terrain-pulse.ts`).
- A `Swing` ability sprite (about 40 users) circles once in 444 ms, clockwise on screen in every facing, up to 50 px ahead of the cell. Center what surrounds the caster on its shadow followed with an exponential lag (about 130 ms), which encloses the whole loop; cut the lag to about 35 ms when a ground burst must open under the body coming back. Turn ribbons and particles clockwise too (`quiver-dance.ts`).
- A cue placed in front of the caster is positioned from the transformed launch direction and checked while the projectile emerges: same-depth creation order can hide a focal star behind the projectile, but it must not cover the projectile for its whole flight.
- A ring drawn in the air before firing through it sits about 0.35 cell toward the target at body height, flattened along the aim (squash about 0.42 for a horizontal aim, 0.8 for a vertical one). Reveal it as a stroke led by a glowing tip, fill it with the move's material, then break it outward as the projectile leaves its center (`mystical-fire.ts`). Wide casters still overlap it a little.
- Foreground pillars go in their own layer below the health bar. Stacked buff rings wider at the bottom get larger radii lower down. Smooth pillar opacity with a WebGL gradient and fine non-overlapping bands for Canvas.
- Ribbons or bands that read as jelly or string: keep the silhouette on a smooth arc, give it the reference's width with adjoining color bands, broken highlights and a few moving filaments or droplets. Small local flurries at launch and arrival signal cold without ambient snowfall.

## Healing and recovery

- A heal or buff needs a visible recovery cue built from the ability's own material and story, not another ability's cue (a clean-water sheen rinsing mud, not a generic green glow with stars). Avoid medical crosses and rigid squares unless the reference shows them.
- If the user asks to borrow another ability's cue, preview it inside the new sequence before extracting it to `helpers.ts`.
- One shared area ring centered on the destination can replace copies around each ally; it starts at zero radius and scales its band, highlights and secondary rings together. Add small cues only on authoritative affected allies, and check dense and empty ally lists.
- For a requested fixed-size ground halo with an inner wave, keep the outer contour still and animate a bounded ripple inside it.

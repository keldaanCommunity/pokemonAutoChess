# Beams, fronts, terrain, water and smoke

Patterns for effects that cover cells or the board. Targeting rules for areas are in [targeting.md](targeting.md#area-and-multi-target-payloads); gradients and blend modes in [visual-basics.md](visual-basics.md#phaser-drawing-pitfalls).

## Beams and curtains

- Soft beam edges: split the beam into two halves with `fillGradientStyle` (transparent edge, opaque center line) and cap each end with corner-only gradients.
- A sweep across the board needs a marked leading edge (thin bright line with fading ends, short tinted wash behind); fade it once the sweep reaches the far side.
- A curtain drawn above the Pokemon tints and hides them: draw its body below them and keep only cores, contact cues and sparkles above.
- With several emitters where one fires, leave the firing emitter at its source and start the beam at its visible edge; moving the orb while drawing from its origin leaves a gap. A jet leaving a body point starts at about 30% width, widens over its first ~18 px and keeps a small glow on the emitter while attached; a full-width base looks cut off.
- An electric beam is an uneven body struck again with a new shape every 50 ms or so, crossed by two or three short arcs (`charge-beam.ts`): arcs wound evenly along it read as a rope. Paint outline, shade, body and core one layer at a time over all the shapes, so that beam and balls merge, and drop a shape once only its outline is left (a dark dot).
- A beam between units follows their visible bodies: read `getPokemonAnchors` every frame, since lunges and hops carry them off their cells, and stop following past about 1.2 cells, or a dash stretches it across the board. Release it on the discharge frame of the caster's sprite, read live and waited for up to 100 ms: in battle the animation starts later than the ability event.
- A beam extended to the board edge is not interchangeable with one ending at its target (`getBoardBeamLine`).

## Spreading fronts

- Size the number of objects to the front's current length: a count that closes it at full radius crams them all around the caster at the start. Start with about a third and let the others join as it spreads (`overheat.ts`).
- Break the ring with uneven packets, varying lags and a shorter second row. Small gaps are better than larger objects: enlarging them to close the last gaps floods the board.
- A swirling front is torn flames bent along the circle, tips trailing inward, whose angle grows with the logarithm of the distance (`fiery-wrath.ts`). Smooth crescents of the same width read as leaves.
- Measure the flooding on stills 17 ms apart: share of the board's pixels in the effect's exact colors, with neutral weather. For a LEGENDARY, 30% at the peak was too much and 17% was accepted.

## Terrain

- Reveal ruptures, fissures and seismic rings as precomputed segments staggered outward from the origin, never by scaling a finished shape (a growing crack reads as a vine). Use cell-relative coordinates that account for both cell dimensions and diagonals.
- Clip segments to board bounds with room for stroke width instead of clamping vertices into straight edges; visual overflow never extends the hit list. Do not pile moving particles against board edges.
- Raised stone: jagged silhouettes, asymmetric facets and restrained highlights, with dark irregular openings inside the crack, not flat isolated triangles. Use it only when it matches the requested direction.
- Terrain propagation plays even with an empty hit list; target bursts are reserved for authoritative hits.
- A total duration given by the user includes every delay, hold, fade and particle lifetime.

## Falling water

- A pour reads as a downpour only with density and width at 100% (`soak.ts`): about 24 elongated drops staggered by ~18 ms, 4–6 px wide and 20–34 px long, pale blue (`0x8fd6ff`) with a 1 px white highlight, falling with `Quadratic.In` from above the body top to points scattered around the shadow, about a third behind the target. Fourteen 3 px drops read as light rain.
- Contact: spray droplets on parabolas from landing points, pale foam puffs with `drawSmokeCloud` spreading on the ground ellipse, and two staggered ripple rings.
- A team bonus from the same material (a few drops and a ripple per ally, delayed by distance) stays subordinate to the main pour.

## Smoke

- Billowing smoke needs irregular volutes and restrained shading (`drawSmokeCloud`), not transparent circles, mirrored rows or evenly spaced clouds with identical motion. The caller owns each puff's center, drift, delay and phase; precompute them once.
- Draw every steam, smoke or flame layer of one move in one material (same sprite, one tint family): a procedural cloud beside sprite puffs, or sprite flames beside drawn ones, reads as two effects. Keep a contact cloud in place on its target rather than lifting it to reveal the target: a lifting cloud reads as drifting away.
- Separate texture from placement: a texture request keeps density, drift and timing; a placement request moves origin or drift only.
- Smoke crowning a fire column sits above the flame tips, small and dark: behind same-depth flames it vanishes, and a large flat crimson cloud reads as a stain.
- To soften a pillar's ground junction, overlap some smoke with its foot instead of two detached side clouds.
- Flattened or aligned overlapping clouds can look cut off without any mask; diagnose with [rendering.md](rendering.md#clipping-and-masks) first. If smoke hides the main effect, try a small downward offset before adding brightness or layers.

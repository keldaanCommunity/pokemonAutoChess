# Projectiles, strikes and impacts

Patterns for anything that travels from the caster and lands on a target. General sizes and palettes are in [visual-basics.md](visual-basics.md).

## Silhouette and travel

- Establish a recognizable projectile or weapon silhouette before adding trails, sparks or glow, and orient it from its actual path. A trail or same-depth creation order must not hide the object, and a trail behind a sprite must be wider than the sprite's body at its base or the body hides it (`SUNSTEEL_STRIKE`). A tumble that squashes the width keeps at least about 65% of it, and a streak touches its object, or it reads as dashes. If it is unreadable, fix shape, contrast or layering rather than enlarging everything; when resizing only the projectile, scale its body and internal strokes around its moving center.
- Carry a charge motif into travel rather than fading it in place: wind it into the projectile at launch and keep a lighter echo around it in flight (`AURASPHERE`'s spiral arms collapse into the orb, then two ring arcs orbit it), so nothing lingers at the caster.
- Precompute per-cast randomness and stagger particles that leave the caster; do not reveal stationary particles along the path.
- Time each contact from the projected distance and the inverse of the travel easing. Check the installed easing rather than assuming linear: `Power2` is `Cubic.Out`, `1 - (1 - t)^3`, so arrival at normalized distance `f` is `1 - cbrt(1 - f)` outbound and `cbrt(1 - f)` after a yoyo turnaround. A speed-dependent trail length comes from the easing's speed and is capped by the distance traveled.
- Comets that sweep before diving: put the curve's controls above the higher endpoint and swing them sideways in screen space (perpendicular offsets collapse on short or vertical paths). Per-axis `Phaser.Math.Interpolation.CubicBezier` allows S-curves; draw the trail between `ease(u - tail)` and `ease(u)` and let `u` run past 1 so the tail slides into contact. Give the first streak a short direct path.
- Falling debris that should suggest a caster origin: offset each start toward the cast origin captured at launch, keep the landing cell, and keep the arc offset at zero on arrival.
- Lashes and vines that turn around a target follow one continuous path (approach, turn, return); the turn's apex meets the visible target and gives the hit cue's point and time. Attach thorns along the local tangent.
- Swarms that circle and return use a precomputed arc-length route with bounded per-cast lane variations. If the route revisits a cell, choose explicitly which passage triggers its impact.

## Material recipes

- Water stream: irregular moving foam, translucent water and fine spray, not a smooth beam or regular beads (`hydroPumpAnimation`). Splash droplets are teardrops stretched along their velocity with a dark-blue outline; round dots read as bead chains.
- Flame breath or jet: per color layer (red, orange, gold, cream), one connected polygon whose noisy half-width tapers from source to tip, with round end caps and bright blobs racing inside; not stacked flame sprites. Rings along it only when a reference shows them: split each ring into its caster-side half drawn before the jet and the other after.
- Lightning: a sharp zigzag whose joints alternate sides with large, uneven offsets (5–10 px) over at least five joints (four read as the letter Z), an optional short fork, appearing whole and cut out after about 100 ms, re-struck with a new precomputed shape rather than held. Smooth small jitter, progressive growth, a dot at the tip or a long hold read as tentacles; a fast alpha oscillation reads as blinking (`dark-void.ts`).
- Fireball: a comet of overlapping circles (red edge, orange, gold, white core) shrinking backward with a small wobble, plus a trail of four-point stars that linger about 250 ms (`mystical-fire.ts`).
- Multicolor energy orb: blended translucent hues and a few moving filaments, not pie-slice wedges (they read as a beach ball).
- Spinning drill: tilt gently around the traveling tip if a wobble is wanted, so contact point and timing stay fixed; rocky contact uses brief flashes and angular debris from the tip.
- Traveling slashes: each blade's impact comes from its own endpoint and arrival; match the reference's edge treatment rather than assuming a smooth crescent.

## Held weapons

- A swing rotates the blade around a grip kept near the relevant sprite feature; it does not translate to the target. Orient a transverse slash perpendicular to the transformed caster-to-target axis and sync its crossing with the swing. Attach the weapon to the moving `PokemonSprite` above the image and below the health bar. Locate the caster conservatively (its model position may already have changed) and never fall back to a nearest, unrelated sprite.

## Contact

- The projectile's disappearance, the flash and the first particle positions share one endpoint and one timeline boundary. Center contact on the target's shadow unless the reference says otherwise, and reused impact sprites too (origin 0.5 on `getPokemonAnchors(...).x/.y`).
- Fire contact: a cloud of flame puffs bursting from the shadow center to about the target's width and rising as it fades, a brief white-gold core and radial streaks, then small flame tongues climbing the body for about 600 ms (`mystical-fire.ts`). On an area hit with many victims, budget about 5 small flames around the shadow and 3 at the sides of the body, and check the densest payload 100–250 ms after contact: a full burst per victim hides every unit (`searing-shot.ts`).
- Ring of fire around a unit: per color layer, one connected band per half (the back half behind the Pokemon, a lower front half over it) whose top is jagged with flickering tips, white-hot at the base; separate teardrop tongues read as water drops. To end it, split the band into tongues that thin and go out at staggered times while embers rise: a band or outline that only fades in place leaves a thin ellipse that reads as a portal (`dragon-pulse.ts`).
- Make contact readable with a brief local flash or burst matching the reference, not a default symmetric star or lingering aura. A projectile's burst throws forward: lengthen its spikes and particles along the travel direction (about +40% ahead, −40% behind). Check it against the target at normal scale; if it disappears, strengthen its local contrast, footprint or hold only. On a single-target hit, keep every contact layer within the target's footprint: arcs or shards traveling past it read as hitting the unit behind (`WICKED_BLOW` uses a centered ring). Power comes from a brief hold at full strength (about 70 ms) and a white-then-type-colored flash on the target sprite. Start a ring around a burst about 30 ms after the flash from a radius wider than the core, or it reads as a bullseye.
- Radial sharp rays read as branches; prefer a smooth contact shape with moving particles for dissipation.
- For a balanced burst in opposing directions, pair opposite angles and check the full width-to-height silhouette; shorten and widen a core that mirroring made too tall rather than adding a layer.
- Check background burst and outward fragments separately and together: the target or burst can hide small fragments even above the Pokemon.
- In a falling barrage, keep most landings near the target and sync a few readable impacts to individual particles' real landing times. Visual hits never add damage ticks, and pending effects stay in the cleanup group so a clear cannot produce late impacts.
- Faceted rock fragments on short arcs add sharp contact detail without another eruption layer; start them from the existing contact cue.
- Beam contacts that swirl use tapered curved arcs oriented to the beam (`drawBeamImpactArcs`), with a brief flash.
- When correcting only placement, keep the established impact time.

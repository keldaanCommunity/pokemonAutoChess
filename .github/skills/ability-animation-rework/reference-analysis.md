# Analyzing visual references

How to find and read the user's videos, gifs and screenshots, and what the breakdown in the proposal must contain.

## Finding the material

- `ffprobe`/`ffmpeg` read `.gif` like video; probe every file for duration, frame rate and size before extracting.
- Preserve user inputs. Save generated frames only in the session scratchpad and delete them when done.

## Establishing the visual direction

1. Establish the requested direction from the user's description and references. Use video for motion, phase order and relative timing; use screenshots or extracted key frames for silhouette, material, texture, colors and proportions. Neither format replaces the other. A move-description URL may establish mechanics without establishing appearance. When direction is open, invite a short video or screenshots alongside the initial proposal, without requiring both, and the timestamps of its key moments (cast, each contact). Follow the user's stated priorities, including a screenshot supplied to correct an earlier interpretation.
2. References show the main-series move. When the game's version adds a mechanic the main series does not have (for example `SOAK` also restores 10 PP to every ally), no reference will show it: design that cue from the requested direction, keep it visually subordinate to the referenced effect, and ask about it as a separate question in the proposal.
3. Some abilities exist only in this game (`MUD_BUBBLE`, the Mudkip line's self-heal). There is no move to match, and the references are usually still images of the Pokemon (trading cards, artwork). Extract recurring motifs and materials from them (bubbles rising underwater, mud splashing at the feet, shallow muddy water) together with the line's types and lore, and turn them into a sequence that fits the ability's gameplay (a self-heal becomes bathe, rinse, clean). In the proposal, say which reference each phase comes from, since no single reference shows the whole effect.
4. Before replacing an effect, inspect the current registered sprite at native scale: it may be unrelated to the move (the old `SOAK` sprite was a purple hand with a vortex). Tile its frames, for example `ffmpeg -framerate 1 -i "app/public/src/assets/abilities{tps}/SOAK/%03d.png" -vf "scale=iw*2:ih*2:flags=neighbor,tile=11x4" sheet.png`, and grep for other users of the key before deciding whether to reuse, keep or delete it (ask before deleting).

## Video analysis in two passes

- **Overview.** When the user gives the key timestamps, skip it and sample only those windows densely. Otherwise extract a timestamped contact sheet spanning the whole clip and note its sampling interval. Distinguish camera cuts, zoom and UI from the effect. An overview locates phases; it is not sufficient evidence for brief projectiles or impacts. If text overlay fails but decoding works, supply a font or label frames separately with their recorded timestamps; do not mistake a font error for a decoding failure.
- **Several variants of one move** (one per type or game): extract every overview at the same rate (`ffmpeg -i in.mp4 -vf "fps=3,scale=320:-1,tile=4x5" -frames:v 1 out.png` covers ~6 s) and compare them side by side first. Separate the shared phase structure from what varies (palette, impact material, dissipation), then sample densely only one representative variant, preferably the pixel-art one closest to this game's style (for `SOAK`, the Gen 5 gif).
- **Dense pass.** Revisit launch, travel, each contact and the start of dissipation in short windows (`-ss <start> -t <len>` with `fps=6..10` and a `crop` around the action). Sample every 1–3 source frames where needed to resolve the moving shape and its transition into impact; a 170 ms strike can fall between samples 400 ms apart. Stop once the silhouette and motion are clear.
- Inspect selected key frames at source resolution or as focused crops, not only as thumbnails. State when analysis used sampled frames rather than continuous playback. If decoding fails, say so and request usable frames rather than guessing.

## The breakdown to put in the proposal

- Phase by phase: caster effect, traveling object or sweep, contact, dissipation, as applicable. For each, the defining silhouette, material cues, size relative to the Pokemon, layer order and motion. For a traveling object, describe its path shape (rise, arc, hover, drop, underground pass) and compare it across variants: a path that recurs in every variant is a defining feature, not just its endpoints (`DARK_VOID`'s orb rises over the caster, crosses high and drops onto the target). Distinguish a solid object from its motion blur or trail, and dust from light, sparks or metallic bands. Do not substitute generic ribbons, rings or flashes for recognizable reference features. A material and motion shared by every variant define the move: recommend them over the old sprite's or the type's color, which go to accents, and reproduce the motion, not one frame (`PLAY_ROUGH`'s cloud is white in every variant and keeps boiling). Keep this breakdown in the proposal rather than a separate document.
- Note cues that change the target itself (for `SOAK`, the target briefly turns blue): they are often the most recognizable part of a status-like move and are cheap with `addPokemonTintOverlay`.
- If a defining feature is still ambiguous, inspect denser frames or a larger crop first. Ask for a screenshot only when the evidence remains insufficient. Do not assume every effect should be procedural or share one style.
- Ground-plane halos, waves and dome footprints use the project-wide `0.50` height/width ratio ([visual-basics.md](visual-basics.md#ground-perspective)).

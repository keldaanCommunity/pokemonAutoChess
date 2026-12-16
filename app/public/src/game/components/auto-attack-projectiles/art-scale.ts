/** Pokemon sprites are drawn at twice their art resolution; effects must share that pixel grid. */
export const ART_SCALE = 2

/**
 * Screen px per art pixel of an auto attack fired with `atk` by a Pokemon whose base ATK is `baseAtk`:
 * `ART_SCALE` up to twice its base ATK, then one size more at each doubling (x3 from twice the base, x4
 * from four times...), with no cap. Relative to the base, so a strong species is not drawn bigger
 * unbuffed: the size shows how far its ATK was raised. Always a whole number, because a fractional
 * scale draws its art pixels unevenly (some 2 px wide, some 3).
 */
export function getAutoAttackArtScale(atk: number, baseAtk: number) {
  if (!Number.isFinite(atk) || !Number.isFinite(baseAtk) || baseAtk <= 0) {
    return ART_SCALE
  }
  let scale = ART_SCALE
  for (let tier = baseAtk * 2; atk >= tier; tier *= 2) {
    scale++
  }
  return scale
}

/**
 * The center coordinate that puts a centered sprite's edge on a whole screen px: at an odd scale, an
 * odd-sized art spans an odd number of px, so its center sits on a half px.
 */
export function alignPixelCenter(center: number, size: number, scale: number) {
  const half = (size * scale) / 2
  return Math.round(center - half) + half
}

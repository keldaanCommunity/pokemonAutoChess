export enum TechnicalTerm {
  ADJACENT = "ADJACENT",
  ADJACENT_IN_THE_SAME_ROW = "ADJACENT_IN_THE_SAME_ROW",
  BASE = "BASE",
  BOARD_EFFECT = "BOARD_EFFECT",
  CHANNEL = "CHANNEL",
  CONE = "CONE",
  DASH = "DASH",
  DAMAGE_REDUCTION_OVER_DISTANCE = "DAMAGE_REDUCTION_OVER_DISTANCE",
  FLY_AWAY = "FLY_AWAY",
  INIMITABLE = "INIMITABLE",
  ON_CAST = "ON_CAST",
  ON_HIT = "ON_HIT",
  ON_ATTACK = "ON_ATTACK",
  STRONGEST = "STRONGEST"
}

export const TechnicalTerms = Object.values(TechnicalTerm)

export const TechnicalTermsWithoutIcons: TechnicalTerm[] = [TechnicalTerm.BASE]

/** A profile must explicitly opt in to the original mutable league rules.
 * Absent policy means fixed profile rules, not the KBO voting model. */
export interface LeagueBoardPolicy {
  ruleChanges: boolean;
  /** New profiles never enter the original Korean board implementation. */
  agenda?: 'npb' | 'mlb';
}

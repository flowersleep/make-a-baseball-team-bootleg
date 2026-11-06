/** Parent-affiliated farm clubs only. The 2026 official East/Central/West groups include
 * two farm-only clubs, excluded by the user's expansion policy. The remaining twelve
 * affiliates form 4/4/4 before expansion; the adopted expanded structure is 5/5/4.
 * Source: https://npb.jp/news/detail/20260122_01.html
 * This is grouping data, not a farm schedule or a runtime integration. */
export const NPB_FARM_GROUP_IDS = ['east', 'central', 'west'] as const;
export type NpbFarmGroupId = typeof NPB_FARM_GROUP_IDS[number];

/** Farm affiliation is independent of the parent club's major league and city label. */
export const NPB_FARM_BASE_GROUPS: Readonly<Record<string, NpbFarmGroupId>> = Object.freeze({
  'npb-c01': 'central',
  'npb-c02': 'west',
  'npb-c03': 'central',
  'npb-c04': 'west',
  'npb-c05': 'east',
  'npb-c06': 'central',
  'npb-p01': 'west',
  'npb-p02': 'west',
  'npb-p03': 'central',
  'npb-p04': 'east',
  'npb-p05': 'east',
  'npb-p06': 'east',
});

export const NPB_FARM_EXPANDED_COUNTS: Readonly<Record<NpbFarmGroupId, number>> = Object.freeze({ east: 5, central: 5, west: 4 });

export interface NpbFarmGroup {
  id: NpbFarmGroupId;
  teamIds: string[];
}

/** Requires an explicit saved farm division for each expansion club. Keeping all base
 * placements and the approved quotas leaves one East and one Central slot; it does
 * not authorize silently placing a Kyoto/Matsuyama club from its geographic region.
 * Input order never changes the division or within-division order. */
export function npbFarmGroups(
  teamIds: readonly string[],
  expansionAssignments: Readonly<Record<string, string>> = {},
): NpbFarmGroup[] {
  if (![12, 14].includes(teamIds.length)) throw new Error('NPB farm requires 12 or 14 parent clubs');
  if (teamIds.some((id) => !id || id.trim() !== id) || new Set(teamIds).size !== teamIds.length) throw new Error('NPB farm club IDs must be unique and nonempty');
  const baseIds = Object.keys(NPB_FARM_BASE_GROUPS);
  if (baseIds.some((id) => !teamIds.includes(id))) throw new Error('NPB farm must retain every base parent club');
  const owns = (record: Readonly<Record<string, unknown>>, id: string) => Object.prototype.hasOwnProperty.call(record, id);
  const baseGroup = (id: string) => owns(NPB_FARM_BASE_GROUPS, id) ? NPB_FARM_BASE_GROUPS[id] : undefined;
  for (const [id, group] of Object.entries(expansionAssignments)) {
    if (!teamIds.includes(id)) throw new Error('NPB farm assignment refers to an absent parent club');
    if (!(NPB_FARM_GROUP_IDS as readonly string[]).includes(group)) throw new Error('Unknown NPB farm group');
    if (baseGroup(id) && baseGroup(id) !== group) throw new Error('NPB farm assignment conflicts with a base club');
  }
  const groupOf = (id: string) => baseGroup(id) ?? (owns(expansionAssignments, id) ? expansionAssignments[id] : undefined);
  if (teamIds.some((id) => groupOf(id) === undefined)) throw new Error('NPB expansion farm clubs need explicit group assignments');
  const groups = NPB_FARM_GROUP_IDS.map((id) => ({ id, teamIds: teamIds.filter((team) => groupOf(team) === id).sort((a, b) => {
    const byBase = Number(baseGroup(a) === undefined) - Number(baseGroup(b) === undefined);
    return byBase || (a < b ? -1 : a > b ? 1 : 0);
  }) }));
  if (groups.some((group) => group.teamIds.length !== (teamIds.length === 12 ? 4 : NPB_FARM_EXPANDED_COUNTS[group.id]))) throw new Error('NPB expanded farm groups require East 5, Central 5 and West 4 clubs');
  return groups;
}

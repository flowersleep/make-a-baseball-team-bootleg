/** D7: background prefetch is also inert in external distribution builds. */
export const renderer = () => ({ stadium: { requestPark: async (_options: Record<string, unknown>): Promise<null> => null } });

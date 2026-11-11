import {it} from 'vitest';
// Explicit long-flow audit. Normal runs use the focused scenario contracts instead.
it.skipIf(!process.env.CAREER_AUDIT)('completes career founding and appointment through the next winter',async()=>{
  await import('../scripts/audit-career-progress');
},1_200_000);

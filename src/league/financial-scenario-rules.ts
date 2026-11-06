/** The original scenario constants, shared by both league formats.
 * Keep these independent of league state, localization and result simulation. */
export type FinancialScenario='recession'|'unpopular';
export interface SourceFinancialScenario {
 money:{fund?:number;payroll?:number;support:number};
 crowd?:number;titleWithin:5;
}
export const SOURCE_FINANCIAL_SCENARIOS:Record<FinancialScenario,SourceFinancialScenario>={
 recession:{money:{fund:0.7,payroll:0.75,support:0.75},titleWithin:5},
 unpopular:{money:{support:0.85},crowd:0.72,titleWithin:5},
};
export const isFinancialScenario=(id:unknown):id is FinancialScenario=>id==='recession'||id==='unpopular';

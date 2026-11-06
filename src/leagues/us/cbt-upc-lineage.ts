/** QO acceptance creates a new next-season UPC (XX(B)(3)). Prior expired
 * contracts retained for payroll provenance do not become its compensation. */
import {validateUSDContract,type USDContract} from './personnel';
export function usMajorUPCTerms(contract:USDContract):USDContract[] {
 validateUSDContract(contract);
 return [contract,...(contract.acceptedQualifyingOffer?[]:(contract.previousTerms??[]).filter(c=>c.kind==='major'))];
}

/** Persist formal Rule5 notices and answers without moving a player or money.
 * Each answer is an explicit choice; no CPU acceptance policy is inferred. */
import {validateUSRosterTransactionBook,type USRosterTransactionBook} from './roster-transactions';
import {openUSRule5ReturnNotice,attachUSRule5PlayerResponse,answerUSRule5Return,type USRule5ReturnNotice} from './rule5-return-notice';
import {USRuleError} from './types';

function put(book:USRosterTransactionBook,n:USRule5ReturnNotice):USRosterTransactionBook {
 const next={...book,rule5Returns:{...book.rule5Returns,[n.id]:structuredClone(n)}};
 validateUSRosterTransactionBook(next);return next;
}
export function fileUSRule5ReturnNotice(book:USRosterTransactionBook,input:Omit<Parameters<typeof openUSRule5ReturnNotice>[0],'transactions'>):USRosterTransactionBook {
 validateUSRosterTransactionBook(book);
 if(book.rule5Returns?.[input.id]||Object.values(book.rule5Returns??{}).some(n=>n.waiverId===input.waiverId))throw new USRuleError('contract');
 return put(book,openUSRule5ReturnNotice({...input,transactions:book}));
}
export function recordUSRule5ReturnPlayerResponse(book:USRosterTransactionBook,id:string,consentId:string,clubNotifiedAt:string,notificationReceiptId:string):USRosterTransactionBook {
 validateUSRosterTransactionBook(book);const n=book.rule5Returns?.[id];if(!n)throw new USRuleError('contract');
 return put(book,attachUSRule5PlayerResponse(n,book,consentId,clubNotifiedAt,notificationReceiptId));
}
export function recordUSRule5ReturnClubResponse(book:USRosterTransactionBook,id:string,response:NonNullable<USRule5ReturnNotice['clubResponse']>):USRosterTransactionBook {
 validateUSRosterTransactionBook(book);const n=book.rule5Returns?.[id];if(!n)throw new USRuleError('contract');
 return put(book,answerUSRule5Return(n,response));
}

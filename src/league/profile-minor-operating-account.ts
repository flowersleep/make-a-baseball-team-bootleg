import { commitProfileCash, openProfileCashAccount, prepareProfileCash, type ProfileCashBook } from './profile-cash-book';
import { profileCashDate } from './profile-cash-calendar';

export interface ProfileMinorOperatingEvent {
  id: string; clubId: string; date: string; kind: 'monthly-budget' | 'salary-batch'; amountCents: number; evidenceRef: string;
}
export interface ProfileMinorOperatingBook {
  schema: 1; year: number; closedOn?: string;
  clubs: Record<string,{ accountId: string; budgetCents: number; salaryCents: number; committedCents: number; through: string }>;
  events: Record<string,ProfileMinorOperatingEvent>;
}
export const minorOperatingAccountId = (year:number,clubId:string) => `minor-operations:${year}:${clubId}`;
export const minorOperatingCredit = (book:ProfileMinorOperatingBook,clubId:string) => {
  const row=book.clubs[clubId]; return row ? Math.max(0,row.budgetCents-row.salaryCents) : 0;
};

/** M2 has one included-wage budget. Monthly funding and P15 salary are not two expenses.
 * The restricted account opens at zero and can receive only actual transfers; it is not a grant.
 * Total parent obligations are max(monthly budget to date, salaries batched to date). */
export function prepareMinorOperatingEvent(cash:ProfileCashBook,book:ProfileMinorOperatingBook,event:ProfileMinorOperatingEvent) {
  const staged = { ...cash, clubs: { ...cash.clubs }, operations: { ...cash.operations }, reservations: { ...cash.reservations } };
  const result = applyMinorOperatingEvent(staged, book, event);
  return { ...result, cash: result.changed ? staged : cash };
}

/** Apply to a caller-owned transaction copy. The caller discards the copy if any event fails. */
export function applyMinorOperatingEvent(cash: ProfileCashBook, book: ProfileMinorOperatingBook, event: ProfileMinorOperatingEvent) {
  if(book.schema!==1 || profileCashDate(event.date).year!==book.year || !event.id || !event.clubId || !event.evidenceRef ||
    !['monthly-budget','salary-batch'].includes(event.kind) || !Number.isSafeInteger(event.amountCents) || event.amountCents<0 ||
    [event.id,event.clubId].some(id=>['__proto__','prototype','constructor'].includes(id))) throw new Error('Invalid minor operating event');
  const prior=book.events[event.id];
  if(prior) {
    if(JSON.stringify(prior)!==JSON.stringify(event)) throw new Error('Conflicting minor operating event');
    return {book,changed:false,accountId:book.clubs[event.clubId]!.accountId, fundingId: undefined};
  }
  if(book.closedOn) throw new Error('Minor operating year already closed');
  const accountId=minorOperatingAccountId(book.year,event.clubId),old=book.clubs[event.clubId] ?? {accountId,budgetCents:0,salaryCents:0,committedCents:0,through:event.date};
  if(event.date<old.through) throw new Error('Minor operations cannot backdate an event');
  if(old.accountId!==accountId || old.committedCents!==Math.max(old.budgetCents,old.salaryCents)) throw new Error('Invalid minor operating balance');
  const row={...old,through:event.date,budgetCents:old.budgetCents+(event.kind==='monthly-budget'?event.amountCents:0),salaryCents:old.salaryCents+(event.kind==='salary-batch'?event.amountCents:0)};
  row.committedCents=Math.max(row.budgetCents,row.salaryCents);
  if(![row.budgetCents,row.salaryCents,row.committedCents].every(Number.isSafeInteger)) throw new Error('Unsafe minor operating amount');
  if(!cash.clubs[accountId]) openProfileCashAccount(cash,{id:`opening:${accountId}`,clubId:accountId,openedOn:event.date,amountCents:0,
    source:{kind:'restricted-minor-operations',ownerClubId:event.clubId,evidenceRef:`M2:${book.year}:${event.clubId}`}});
  const funding=row.committedCents-old.committedCents;
  const fundingId = funding ? `minor-funding:${event.id}` : undefined;
  if(fundingId) commitProfileCash(cash,prepareProfileCash(cash,{id:fundingId,basis:'actual',kind:'payment',date:event.date,
    accountingYear:book.year,category:'minor-budget-funding',evidenceRef:event.evidenceRef,fromClubId:event.clubId,toClubId:accountId,
    admission:'obligation',amountCents:funding}));
  const nextBook:ProfileMinorOperatingBook={...book,clubs:{...book.clubs,[event.clubId]:row},events:{...book.events,[event.id]:{...event}}};
  return {book:nextBook,changed:true,accountId,fundingId};
}

/** At year end, only the included budget left after salaries is non-payroll operation expense.
 * Funding was already charged monthly; this consumes restricted cash without charging the club twice. */
export function closeMinorOperatingYear(cash:ProfileCashBook,book:ProfileMinorOperatingBook,completedThrough:string) {
  if(completedThrough!==`${book.year}-12-31`) throw new Error('Minor operation close requires completed calendar year');
  if(book.closedOn) return {cash,book};
  const date=`${book.year}-12-31`,next:ProfileCashBook={...cash,clubs:{...cash.clubs},operations:{...cash.operations},reservations:{...cash.reservations}};
  for(const [clubId,row] of Object.entries(book.clubs)) {
    const amountCents=minorOperatingCredit(book,clubId);
    if(amountCents) commitProfileCash(next,prepareProfileCash(next,{id:`minor-operations-close:${book.year}:${clubId}`,basis:'actual',kind:'payment',date,
      accountingYear:book.year,category:'minor-nonpayroll',evidenceRef:`M2-close:${book.year}:${clubId}`,fromClubId:row.accountId,admission:'obligation',amountCents}));
  }
  return {cash:next.revision===cash.revision?cash:next,book:{...book,closedOn:date}};
}

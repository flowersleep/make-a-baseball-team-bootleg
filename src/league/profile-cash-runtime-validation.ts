import { addCalendarDays } from './profile-calendar';
import { validateUSRule5SalaryShare } from '../leagues/us/rule5-return-salary';
import { assertProfileCashBookSemantics } from './profile-cash-validation';
import { profileCashDate } from './profile-cash-calendar';
import { minorOperatingAccountId } from './profile-minor-operating-account';
import { runtimeAcquisitionCash,type ProfileCashRuntime } from './profile-cash-runtime';
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const cents=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const fail=(message:string):never=>{throw new Error(message);};
const days=(from:string,through:string)=>(Date.parse(through)-Date.parse(from))/86_400_000+1;

/** Structural/arithmetic validation, not authentication of an externally edited financial history. */
export function profileCashRuntimeProblem(raw:unknown):string|null {
  try {
    if(!object(raw)||raw.schema!==1||typeof raw.openedOn!=='string'||!object(raw.payroll)||!object(raw.minor)||!object(raw.solvency)||!object(raw.months)) fail('Invalid actual cash runtime');
    const book=raw as unknown as ProfileCashRuntime;
    profileCashDate(book.openedOn);
    if(book.through && (profileCashDate(book.through),book.through<book.openedOn)) fail('Invalid actual cash timeline');
    assertProfileCashBookSemantics(book.cash);
    const through=book.through ?? book.openedOn;
    if (book.confirmedObligations !== undefined && !object(book.confirmedObligations)) fail('Invalid confirmed liabilities');
    for (const [id, obligation] of Object.entries(book.confirmedObligations ?? {})) {
      const payment = obligation.payment;
      profileCashDate(obligation.confirmedOn); profileCashDate(payment.date);
      const account = payment.fromClubId && book.cash.clubs[payment.fromClubId];
      if (!account || account.opening.source.kind === 'restricted-minor-operations' ||
          obligation.confirmedOn < account.opening.openedOn || obligation.confirmedOn > (book.through ? addCalendarDays(book.through, 1) : book.openedOn) ||
          payment.id !== id || !id || payment.kind !== 'payment' || payment.basis !== 'actual' ||
          payment.admission !== 'obligation' || payment.toClubId || payment.consumeReservationIds?.length ||
          !cents(payment.amountCents) || !payment.amountCents || !payment.category || !payment.evidenceRef ||
          !Number.isSafeInteger(payment.accountingYear) || payment.accountingYear < 1 || payment.accountingYear > 9999 ||
          payment.date <= obligation.confirmedOn || payment.date <= through || book.cash.operations[id] ||
          book.scheduledPayments?.[id] || book.cash.reservations[id]) fail('Confirmed liability contradicts its payment boundary');
    }
    if (book.scheduledPayments !== undefined && !object(book.scheduledPayments)) fail('Invalid scheduled cash');
    for (const [id, payment] of Object.entries(book.scheduledPayments ?? {})) {
      const reservation = book.cash.reservations[id];
      const receipt = book.cash.operations[`reserve:${id}`];
      const request = receipt?.request;
      profileCashDate(payment.date);
      if (payment.id !== id || payment.kind !== 'payment' || payment.basis !== 'actual' ||
          payment.date <= through || !cents(payment.amountCents) || !payment.amountCents || payment.toClubId ||
          payment.admission !== 'obligation' || payment.consumeReservationIds?.length !== 1 ||
          payment.consumeReservationIds[0] !== id || book.cash.operations[id] ||
          reservation?.state !== 'held' || reservation.lastOperationId !== receipt?.request.id ||
          request?.kind !== 'reserve' || request.reservationId !== id || request.clubId !== payment.fromClubId ||
          request.evidenceRef !== payment.evidenceRef || request.category !== payment.category ||
          request.accountingYear !== payment.accountingYear || request.amountCents !== payment.amountCents) {
        fail('Scheduled payment contradicts its cash reservation');
      }
    }
    for (const reservation of Object.values(book.cash.reservations)) {
      if (reservation.state === 'held' && reservation.id.startsWith('fa-bonus:') && !book.scheduledPayments?.[reservation.id]) {
        fail('Missing scheduled FA payment');
      }
    }
    for(const [yearKey,payroll] of Object.entries(book.payroll)) {
      if(payroll.schema!==1||String(payroll.year)!==yearKey||profileCashDate(payroll.openedOn).year!==payroll.year||!payroll.through||payroll.through>through||payroll.through<payroll.openedOn||!object(payroll.players)||!object(payroll.clubs)||!object(payroll.batches)) fail('Invalid observed payroll year');
      const payrollThrough=payroll.through!;
      const totals:Record<string,{majorCents:number;minorCents:number;unbatchedCents:number}>={};
      const paidByPlayer:Record<string,number>={};
      for(const [id,batch] of Object.entries(payroll.batches)) {
        if(batch.id!==id||batch.year!==payroll.year||!profileCashDate(batch.dueOn).payday||batch.dueOn>payrollThrough||batch.dueOn<payroll.openedOn||!['major','minor'].includes(batch.cost)||!cents(batch.amountCents)||!Array.isArray(batch.players)||new Set(batch.players.map(r=>r.playerId)).size!==batch.players.length) fail('Invalid payroll batch');
        let sum=0;
        for(const row of batch.players) {
          if(!cents(row.amountCents)||!payroll.players[row.playerId]) fail('Invalid payroll batch player');
          sum+=row.amountCents;
          const key=`${row.playerId}\0${batch.clubId}:${batch.cost}`;
          paidByPlayer[key]=(paidByPlayer[key] ?? 0)+row.amountCents;
        }
        const cash=book.cash.operations[id],r=cash?.request;
        if(sum!==batch.amountCents||!r||r.kind!=='payment'||r.amountCents!==sum||r.date!==batch.dueOn||r.accountingYear!==batch.year||r.category!==`salary:${batch.cost}`||r.fromClubId!==(batch.cost==='minor'?minorOperatingAccountId(batch.year,batch.clubId):batch.clubId)) fail('Payroll batch contradicts cash obligation');
      }
      for(const [id,player] of Object.entries(payroll.players)) {
        if(!Array.isArray(player.segments)||!object(player.totals)) fail('Invalid payroll player');
        let previous='';const calculated:Record<string,number>={};
        for(const segment of player.segments) {
          const start=profileCashDate(segment.from),end=profileCashDate(segment.through);
          if(start.year!==payroll.year||end.year!==payroll.year||segment.from<payroll.openedOn||segment.through>payrollThrough||segment.from>segment.through||segment.from<=previous||segment.assignment.playerId!==id||!Number.isFinite(segment.dailyNative)||segment.dailyNative<=0||!['major','minor'].includes(segment.cost)) fail('Invalid observed payroll interval');
          const share=segment.assignment.rule5Share, allocations=segment.allocations;
          if(share) {
            validateUSRule5SalaryShare(share);
            if(share.playerId!==id||share.originalClub!==segment.assignment.teamId||segment.assignment.contractKind!=='major'||
                segment.from<share.from||segment.through>share.through||!Array.isArray(allocations)||!allocations.length||allocations.length>2||
                new Set(allocations.map(row=>row.clubId)).size!==allocations.length||allocations.some(row=>
                  ![share.originalClub,share.returningClub].includes(row.clubId)||!book.cash.clubs[row.clubId]||!Number.isFinite(row.dailyNative)||row.dailyNative<=0)||
                Math.abs(allocations.reduce((sum,row)=>sum+row.dailyNative,0)-segment.dailyNative)>Math.max(1,segment.dailyNative)*1e-10)
              fail('Invalid Rule 5 salary allocation');
          } else if(allocations!==undefined) fail('Salary allocation has no return evidence');
          for(const allocation of allocations ?? [{clubId:segment.assignment.teamId,dailyNative:segment.dailyNative}]) {
            const key=`${allocation.clubId}:${segment.cost}`;
            calculated[key]=(calculated[key] ?? 0)+days(segment.from,segment.through)*allocation.dailyNative;
          }
          previous=segment.through;
        }
        if(Object.keys(calculated).length!==Object.keys(player.totals).length) fail('Payroll interval totals incomplete');
        for(const [key,total] of Object.entries(player.totals)) {
          if(key!==`${total.clubId}:${total.cost}`||!['major','minor'].includes(total.cost)||!cents(total.accruedCents)||!cents(total.batchedCents)||total.batchedCents>total.accruedCents||Math.round(total.rawNative*100_000)!==total.accruedCents||!Number.isFinite(calculated[key])||Math.abs(calculated[key]!-total.rawNative)>Math.max(1,total.rawNative)*1e-10||total.batchedCents!==(paidByPlayer[`${id}\0${key}`] ?? 0)) fail('Payroll total contradicts intervals or batches');
          const row=totals[total.clubId] ??= {majorCents:0,minorCents:0,unbatchedCents:0};
          row[total.cost==='major'?'majorCents':'minorCents']+=total.accruedCents;row.unbatchedCents+=total.accruedCents-total.batchedCents;
        }
      }
      if(Object.keys(totals).length!==Object.keys(payroll.clubs).length) fail('Payroll club totals incomplete');
      for(const [id,total] of Object.entries(totals)) for(const key of ['majorCents','minorCents','unbatchedCents'] as const) if(payroll.clubs[id]?.[key]!==total[key]) fail('Payroll club total differs');
    }
    for(const [yearKey,minor] of Object.entries(book.minor)) {
      if(minor.schema!==1||String(minor.year)!==yearKey||!object(minor.clubs)||!object(minor.events)||!book.payroll[minor.year]) fail('Invalid minor operating year');
      const sums:Record<string,{budget:number;salary:number;through:string}>={};
      for(const [id,event] of Object.entries(minor.events)) {
        if(event.id!==id||profileCashDate(event.date).year!==minor.year||event.date>through||!cents(event.amountCents)||!['monthly-budget','salary-batch'].includes(event.kind)) fail('Invalid minor operating event');
        const sum=sums[event.clubId] ??= {budget:0,salary:0,through:event.date},old=Math.max(sum.budget,sum.salary);
        if(event.date<sum.through) fail('Minor operating history reverses time');
        sum[event.kind==='monthly-budget'?'budget':'salary']+=event.amountCents;sum.through=event.date;
        const amount=Math.max(sum.budget,sum.salary)-old,r=book.cash.operations[`minor-funding:${id}`]?.request;
        if(amount && (!r||r.kind!=='payment'||r.amountCents!==amount||r.fromClubId!==event.clubId||r.toClubId!==minorOperatingAccountId(minor.year,event.clubId))) fail('Minor funding differs from recorded commitment');
        if(event.kind==='salary-batch' && book.payroll[minor.year]!.batches[id]?.amountCents!==event.amountCents) fail('Minor funding has no salary batch');
      }
      if(Object.keys(sums).length!==Object.keys(minor.clubs).length) fail('Minor operating club totals incomplete');
      for(const [id,sum] of Object.entries(sums)) {
        const row=minor.clubs[id];
        if(!row||row.accountId!==minorOperatingAccountId(minor.year,id)||row.budgetCents!==sum.budget||row.salaryCents!==sum.salary||row.committedCents!==Math.max(sum.budget,sum.salary)||row.through!==sum.through) fail('Minor operating balance differs');
      }
      if(minor.closedOn && (minor.closedOn!==`${minor.year}-12-31`||minor.closedOn>through)) fail('Minor operating year closed early');
    }
    const flows:Record<string,{inflow:number;outflow:number}>={};
    for(const receipt of Object.values(book.cash.operations)) {
      const r=receipt.request;if(r.kind!=='payment'||receipt.status!=='paid') continue;
      for(const [clubId,side] of [[r.fromClubId,'outflow'],[r.toClubId,'inflow']] as const) {
        if(!clubId||book.cash.clubs[clubId]!.opening.source.kind==='restricted-minor-operations') continue;
        const key=`${receipt.paidOn!.slice(0,7)}:${clubId}`;
        (flows[key] ??= {inflow:0,outflow:0})[side]+=receipt.paidCents;
      }
    }
    const closing:Record<string,number>={};
    const latest:Record<string,ProfileCashRuntime['months'][string]>={};
    for(const [key,row] of Object.entries(book.months).sort(([a],[b])=>a.localeCompare(b))) {
      const account=book.cash.clubs[row.clubId],flow=flows[key] ?? {inflow:0,outflow:0};
      if(!account||account.opening.source.kind==='restricted-minor-operations'||key!==`${row.month}:${row.clubId}`||!row.openedOn.startsWith(`${row.month}-`)||!row.through.startsWith(`${row.month}-`)||row.openedOn>row.through||row.inflowCents!==flow.inflow||row.outflowCents!==flow.outflow||row.openingCents!==(closing[row.clubId] ?? account.opening.amountCents)||row.closingCents!==row.openingCents+row.inflowCents-row.outflowCents||!Number.isSafeInteger(row.availableCents)) fail('Monthly cash flow differs from paid receipts');
      profileCashDate(row.openedOn);profileCashDate(row.through);closing[row.clubId]=row.closingCents;delete flows[key];
      latest[row.clubId]=row;
    }
    // An open first-of-month transaction follows the previous closed day. Compare
    // current available cash with the newest month, never yesterday's closing snapshot.
    for(const row of Object.values(latest)) if(row.through>=through && row.availableCents!==runtimeAcquisitionCash(book,row.clubId)) fail('Latest available cash differs');
    if(Object.keys(flows).length) fail('Missing monthly cash flow');
    for(const [id,value] of Object.entries(closing)) if(value!==book.cash.clubs[id]!.balanceCents) fail('Monthly closing balance differs');
    for(const [yearKey,year] of Object.entries(book.solvency)) {
      if(String(year.year)!==yearKey||!object(year.clubs)) fail('Invalid solvency year');
      for(const [id,row] of Object.entries(year.clubs)) if(!book.cash.clubs[id]||profileCashDate(row.lastDate).year!==year.year||row.lastDate>through||!cents(row.negativeDays)||row.negativeDays>days(`${year.year}-01-01`,row.lastDate)||!Number.isSafeInteger(row.minimumAvailableCents)||(row.negativeDays>0)!==(row.minimumAvailableCents<0)) fail('Invalid solvency observation');
    }
    return null;
  } catch(error) { return error instanceof Error?error.message:'Malformed actual cash runtime'; }
}

import { nameLocale } from '../i18n';
/** Exact stored bench-clearing sentences only; amounts and bans remain the recorded event. */
import { k, type Locale, type MessageKey } from '../i18n';
import { messageFor, translateFor } from '../i18n/runtime';
import messages from '../i18n/profiles/npb-brawl.json';
import type { LeagueState } from '../league/state';
import type { NewsItem } from '../league/news';
import { eunneun } from '../league/josa';
import { profileOf } from '../rules/profile';
import { npbNameLabel } from '../rules/profiles/npb-names';
import { profileStoryIdentities } from './profile-story-identity';

const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function storedSentence(value:string,key:MessageKey):Record<string,string>|null {
  const template=k(key),params:string[]=[];
  const source=template.split(/(\{\w+\})/g).map((part)=>{
    const token=/^\{(\w+)\}$/.exec(part);if(!token)return escape(part);
    const name=token[1]!;params.push(name);
    return name==='games'?'(\\d+)':name==='fine'?'(\\d[\\d,]*)':'(.+?)';
  }).join('');
  const match=new RegExp(`^${source}$`).exec(value);
  return match?Object.fromEntries(params.map((name,i)=>[name,match[i+1]!])):null;
}

export function profileBrawlBody(s:LeagueState,item:NewsItem,locale:Locale,amount:(stored:number)=>string):string|null {
  if(s.league!=='npb'||!/^brawl-/.test(item.id)||item.kind!=='game'||!Number.isInteger(item.facts.suspended)||!['standoff','scuffle','fight'].includes(String(item.facts.level)))return null;
  const render=(key:keyof typeof messages,values:Record<string,string>)=>messages[key][nameLocale(locale)].replace(/\{(\w+)\}/g,(token,name:string)=>values[name]??token);
  const league=messageFor(locale,profileOf('npb').terms.league,{})??k(profileOf('npb').terms.league);
  const reasons=['league.brawl.text.e579b0cc','league.brawl.text.dd00e16b','league.brawl.text.56b644b2'] as const;
  let changed=false;
  const result=item.body.split(/(?<=\.) /).map((line)=>{
    const current=storedSentence(line,'league.brawl.text.504348a9');
    const legacy=current?null:storedSentence(line,'league.brawl.text.892b6d1b');
    const ban=current??legacy;
    if(ban){
      const why=current?reasons.find(key=>k(key)===ban.why):null;
      if(current&&(!why||ban.particle!==eunneun(ban.name!).slice(ban.name!.length)))return line;
      const fine=Number(ban.fine!.replace(/,/g,''));if(!Number.isSafeInteger(fine))return line;
      changed=true;
      return render(current?'penalty':'legacyPenalty',{
        name:npbNameLabel(ban.name!,locale),club:profileStoryIdentities(s,ban.club!,locale),
        particle:locale==='ko'?(ban.particle??eunneun(ban.name!).slice(ban.name!.length)):'',
        why:why?(messageFor(locale,why,{})??k(why)):'',games:ban.games!,amount:amount(fine),league,
      });
    }
    const club=storedSentence(line,'league.brawl.text.7b8c67d8');
    // Translate each remaining complete source sentence before Japanese output removes Korean sentence boundaries.
    if(!club)return translateFor(locale,profileStoryIdentities(s,line,locale));
    const fine=Number(club.fine!.replace(/,/g,''));if(!Number.isSafeInteger(fine))return line;
    changed=true;return render('clubFine',{amount:amount(fine)});
  }).join(' ');
  return changed?result:null;
}

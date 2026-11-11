import { nameLocale } from '../i18n';
/** Native-profile story display. Read stored numbers and templates; never recalculate records or contracts. */
import { getLocale, k, type Locale, type MessageKey } from '../i18n';
import { messageFor, translateFor } from '../i18n/runtime';
import messages from '../i18n/profiles/npb-story.json';
import { profileOf } from '../rules/profile';
import { competitionLeagueLabel } from '../league/profile-competition-view';
import { profileYearDates } from '../league/profile-calendar';
import type { LeagueState } from '../league/state';
import type { NewsItem } from '../league/news';
import { profileStoryIdentities } from './profile-story-identity';
import { profileFoundingNewsView } from './profile-founding-events';
import { iga, wagwa, ro, eulreul, eunneun } from '../league/josa';
import { npbNameLabel } from '../rules/profiles/npb-names';
import { profileBrawlBody } from './profile-brawl-text';

export const storyText=(key:keyof typeof messages,values:Record<string,string|number>={},locale:Locale=getLocale())=>
  messages[key][nameLocale(locale)].replace(/\{(\w+)\}/g,(token,name:string)=>String(values[name]??token));
const formatted=(locale:Locale,key:MessageKey,values:Record<string,unknown>)=>messageFor(locale,key,values)??k(key,values);
const number=(value:string)=>Number(value.replace(/,/g,''));
export const storyYen=(stored:number,locale:Locale=getLocale())=>storyText('amount',{value:Math.round(stored*10_000).toLocaleString(locale)},locale);

/** The stored legacy writer used Korean unit words for native storage. No exchange-rate conversion. */
function moneyText(value:string,locale:Locale):string {
  return value.replace(/(?:(\d[\d,]*(?:\.\d+)?)억\s*)?(?:(\d[\d,]*(?:\.\d+)?)만\s*)?원/g,(source,oku:string|undefined,man:string|undefined)=>
    oku!==undefined||man!==undefined?storyYen((oku?number(oku)*10_000:0)+(man?number(man):0),locale):source);
}

export function profileAllStarSide(s:Pick<LeagueState,'league'>,side:'dream'|'nanum',fallback:string,locale:Locale=getLocale()):string {
  if(s.league!=='npb')return fallback;
  const policy=profileOf(s.league).founding!;const index=side==='dream'?0:1;
  return storyText('allStarSide',{league:competitionLeagueLabel(policy.leagues[index],index,locale)},locale);
}

/** Explicit stat parsers keep fractional innings, rates, zeroes and WAR exactly as stored. */
function recordText(value:string,locale:Locale):string|null {
  let m=/^(\d+)경기 타율 ([\d.]+) 홈런 (\d+)개 (\d+)타점 도루 (\d+)개 OPS ([\d.]+)$/.exec(value);
  if(m)return formatted(locale,'league.movenews.batLine.10efcb20',{g:m[1],f3:m[2],hr:m[3],rbi:m[4],sb:m[5],f32:m[6]});
  m=/^(\d+)경기 (\d+)승 (\d+)패(?: (\d+)세이브)?(?: (\d+)홀드)? (\d+(?: [12]\/3)?)이닝 평균자책점 ([\d.]+) 삼진 (\d+)개$/.exec(value);
  if(m)return formatted(locale,'league.movenews.pitLine.77140cde',{g:m[1],w:m[2],l:m[3],value:m[4]?formatted(locale,'league.movenews.pitLine.addf22ee',{sv:m[4]}):'',value2:m[5]?formatted(locale,'league.movenews.pitLine.dcf052c7',{hld:m[5]}):'',innings:m[6],value3:m[7],value4:m[8]});
  m=/^(\d{4}) 시즌 (.+)$/.exec(value);
  if(m){const prev=recordText(m[2]!,locale);return prev?formatted(locale,'league.movenews.recent.68b5c538',{year:m[1],prev}):null;}
  m=/^올 시즌 (.+)$/.exec(value);
  if(m){const cur=recordText(m[1]!,locale);return cur?formatted(locale,'league.movenews.recent.f16774cc',{cur}):null;}
  return null;
}

function storedText(s:LeagueState,item:NewsItem,value:string,locale:Locale):string {
  const identity=(text:string)=>profileStoryIdentities(s,text,locale);
  const translate=(text:string)=>translateFor(locale,identity(text));
  const stats=recordText(value,locale);if(stats)return stats;
  const facts=/^(.+?) (\d{4}) 시즌 1군 \((.+?)\) (.+), WAR (-?[\d.]+)$/.exec(value);
  if(facts){const lastLine=recordText(facts[4]!,locale);if(lastLine)return formatted(locale,'league.movenews.playerFacts.dbf633df',{name:translate(facts[1]!),year:facts[2],short:identity(facts[3]!),lastLine,value:facts[5]});}
  if(locale!=='ko'&&/^mv-trade-/.test(item.id)) {
    const descriptions=value.split(/(?<=\.)\s+(?=[가-힣A-Za-z])/);
    if(descriptions.length>1&&descriptions.every((line)=>/^.+?(?:은|는) \d+세 .+로 /.test(line)))return descriptions.map((line)=>storedText(s,item,line,locale)).join(' ');
  }
  const about=/^(.+?)(?:은|는) (\d+)세 (선발투수|불펜투수|포수|1루수|2루수|3루수|유격수|좌익수|중견수|우익수)로 (.+)\.$/.exec(value);
  if(about&&locale!=='ko'){const record=recordText(about[4]!,locale);if(record)return formatted(locale,'league.movenews.moveNews.about.dfd559e3',{name:translate(about[1]!),ageIn:about[2],posOf:translate(about[3]!),value:formatted(locale,'league.movenews.moveNews.about.f7542594',{r:record})});}
  let raw=value;
  if(/^alumni-hire-/.test(item.id))raw=raw.split(k('league.alumni.rOLE_WORD.farm.347796cf')).join(storyText('farmManager',{},locale));
  if(/^mv-/.test(item.id)) {
    raw=moneyText(raw,locale);
    if(/^mv-trade-/.test(item.id))raw=raw.replace(/현금 (\d+(?:\.\d+)?)억/g,(_,amount:string)=>storyText('cash',{amount:storyYen(Number(amount)*10_000,locale)},locale));
  }
  if(/^protest-/.test(item.id)) {
    // The producer records the reason in facts under a Korean key; the id plus canonical fine sentence anchors this path.
    raw=raw.replace(/제재금 (\d[\d,]*(?:\.\d+)?)만 원\./g,(_,amount:string)=>storyText('fine',{amount:storyYen(number(amount),locale)},locale));
  }
  if(/^protest-/.test(item.id))for(const key of ['outSafe','homeRunFoul','fairFoul','ballStrike'] as const)raw=raw.split(messages[key].ko).join(messages[key][nameLocale(locale)]);
  if(/^mv-home-/.test(item.id))raw=raw.replace('KBO',formatted(locale,profileOf('npb').terms.league,{}));
  if(/^series-mvp-\d{4}-ks-/.test(item.id)&&item.facts.round===k('league.postseason.rOUND_NAME.ks.3c8e7785'))raw=raw.replace(String(item.facts.round),formatted(locale,profileOf('npb').terms.finalSeries,{}));
  if(/^allstar-/.test(item.id)) {
    const sides=[['dream',k('league.allstar.sIDE_LABEL.dream.58e7ade7')],['nanum',k('league.allstar.sIDE_LABEL.nanum.6f46ad29')]] as const;
    for(const [side,label]of sides)raw=raw.split(label).join(profileAllStarSide(s,side,label,locale));
  }
  if(locale!=='ko')raw=raw.replace(/\d+경기 (?:타율 [\d.]+ 홈런 \d+개 \d+타점 도루 \d+개 OPS (?:\d*\.)?\d+|\d+승 \d+패(?: \d+세이브)?(?: \d+홀드)? \d+(?: [12]\/3)?이닝 평균자책점 [\d.]+ 삼진 \d+개)/g,(record)=>recordText(record,locale)??record);
  raw=identity(raw);
  let whole=translate(raw);
  if(/^other-sport-/.test(item.id)&&value.includes(k('league.othersport.text.1d5a2765')))whole=whole.split(formatted(locale,'league.othersport.text.1d5a2765',{})).join(messages.domesticCombat[nameLocale(locale)].replace(/[.。]$/,''));
  if(locale==='ko'||!/[가-힣]/.test(whole))return whole;
  // Long composed text is translated sentence by sentence, preserving numbers with decimal points.
  const parts=raw.split(/(?<=[.!?])\s+(?=[가-힣A-Za-z])/);
  if(parts.length>1)return parts.map((part)=>part===value?translate(part):storedText(s,item,part,locale)).join(' ');
  return translate(raw);
}

/** Rebuild only a precisely identified canonical FA article from its stored facts. No contract recalculation. */
function faArticle(s:LeagueState,item:NewsItem,locale:Locale):{title:string;body:string}|null {
  if(!/^mv-fa-/.test(item.id)||item.kind!=='move')return null;
  const f=item.facts;
  if(typeof f.player!=='string'||typeof f.from!=='string'||typeof f.to!=='string'||typeof f.annual!=='string'||typeof f.total!=='string'||typeof f.years!=='number')return null;
  const player=f.player,from=f.from,to=f.to,stay=from===to;
  const extra=typeof f.option==='string'?/^(\d+)년 (구단|선수) 옵션$/.exec(f.option):null;
  if(f.option&&!extra)return null;
  const marker='__RECORD__',tail=k('league.movenews.moveNews.body.0bc32b32',{name:player,r:marker}).split(marker);
  const at=item.body.indexOf(tail[0]!);
  const record=at>=0?item.body.slice(at+tail[0]!.length).split(tail[1]!+' ')[0]!.replace(/\.$/,''):'';
  const render=(canonical:boolean)=>{
    const fmt=(key:MessageKey,values:Record<string,unknown>)=>canonical?k(key,values):formatted(locale,key,values);
    const club=(value:string)=>canonical?value:profileStoryIdentities(s,value,locale);
    const raw=canonical||locale==='ko',name=raw?player:npbNameLabel(player,locale);
    const amount=(value:unknown)=>canonical?String(value):moneyText(String(value),locale);
    const len=extra?fmt('league.movenews.moveNews.len.1538dc1f',{years:f.years,years2:extra[1]}):fmt('league.movenews.moveNews.len.044a2535',{years:f.years});
    const terms=f.bonus||f.options?fmt('league.movenews.moveNews.terms.e9388db1',{len,won:amount(f.total)}):fmt('league.movenews.moveNews.terms.5253a19f',{len,won:amount(f.annual)});
    const parts=[f.bonus?fmt('league.movenews.moveNews.parts.2c68d3e0',{won:amount(f.bonus)}):'',fmt('league.movenews.moveNews.parts.ffaecbf6',{won:amount(f.annual)}),f.options?fmt('league.movenews.moveNews.parts.1d8c1f09',{won:amount(f.options)}):''].filter(Boolean).join(', ');
    const option=extra?fmt(extra[2]===k('league.movenews.facts.option.58756112')?'league.movenews.moveNews.option.5fa83554':'league.movenews.moveNews.option.6afda4c9',{years:f.years,years2:extra[1]}):'';
    return {title:fmt(stay?'league.movenews.moveNews.title.c4fb97e2':'league.movenews.moveNews.title.d45d16f9',{name,to:!stay&&raw?ro(club(to)):club(to),terms}),
      body:fmt('league.movenews.moveNews.body.b0de8e91',{grade:f.grade,name:raw?iga(name):name,
        value:stay?fmt('league.movenews.moveNews.body.6756de1b',{to:club(to)}):fmt('league.movenews.moveNews.body.de7f3f81',{from:raw?eulreul(club(from)):club(from),to:raw?wagwa(club(to)):club(to)}),terms,value2:f.bonus||f.options?` (${parts})`:'',option,
        value3:record?fmt('league.movenews.moveNews.body.0bc32b32',{name,r:canonical?record:recordText(record,locale)??record}):'',
        value4:!stay?fmt('league.movenews.moveNews.body.ac5d7b33',{from:raw?eunneun(club(from)):club(from)}):''})};
  };
  const canonical=render(true);
  return canonical.title===item.title&&canonical.body===item.body?render(false):null;
}

export function profileStoryView(s:LeagueState,item:NewsItem,locale:Locale=getLocale()):NewsItem {
  if(s.league!=='npb')return item;
  const founded=profileFoundingNewsView(s,item,locale);if(founded!==item)return founded;
  const fa=faArticle(s,item,locale);
  let body=profileBrawlBody(s,item,locale,(stored)=>storyYen(stored,locale))??fa?.body??item.body,title=fa?.title??item.title;
  if(/^mv-home-/.test(item.id)) {
    const f=item.facts,player=String(f.player??''),club=String(f.club??'');
    const marker='__RECORD__', tail=k('league.movenews.moveNews.body.1da4805b',{r:marker}).split(marker);
    const at=body.lastIndexOf(tail[0]!);
    const record=at>=0&&body.endsWith(tail[1]!)?body.slice(at+tail[0]!.length,-tail[1]!.length):'';
    const own=k('league.movenews.moveNews.body.e152bb11',{club}),released=k('league.movenews.moveNews.body.eef964a6',{club:ro(club)});
    const rights=body.includes(own)?'league.movenews.moveNews.body.e152bb11':body.includes(released)?'league.movenews.moveNews.body.eef964a6':null;
    const values={name:iga(player),abroad:f.abroad,club:wagwa(club),terms:k('league.movenews.moveNews.terms.eecf3803',{years:f.years,won:f.annual}),
      value:f.posted!==undefined?k('league.movenews.moveNews.body.d0cf0dda',{posted:f.posted}):'',value2:rights?k(rights,{club:rights.endsWith('e152bb11')?club:ro(club)}):'',value3:record?k('league.movenews.moveNews.body.1da4805b',{r:record}):''};
    if(rights&&body===k('league.movenews.moveNews.body.898f8b68',values)) {
      const displayClub=profileStoryIdentities(s,club,locale);
      body=formatted(locale,'league.movenews.moveNews.body.898f8b68',{...values,name:locale==='ko'?values.name:npbNameLabel(player,locale),club:locale==='ko'?wagwa(displayClub):displayClub,
        terms:formatted(locale,'league.movenews.moveNews.terms.eecf3803',{years:f.years,won:moneyText(String(f.annual),locale)}),
        value:f.posted!==undefined?formatted(locale,'league.movenews.moveNews.body.d0cf0dda',{posted:f.posted}):'',
        value2:formatted(locale,rights,{club:locale==='ko'&&!rights.endsWith('e152bb11')?ro(displayClub):displayClub}),
        value3:record?formatted(locale,'league.movenews.moveNews.body.1da4805b',{r:recordText(record,locale)??record}):''})
        .replace('KBO',formatted(locale,profileOf('npb').terms.league,{}));
    }
  }
  if(/^allstar-elect-/.test(item.id)) {
    const election=/^투표가 끝나 드림과 나눔 올스타의 베스트12가 정해졌다\. 감독 추천 선수까지 양 팀 (\d+)명씩이다\. (.+)$/.exec(body);
    if(election)body=storyText('allStarElection',{first:profileAllStarSide(s,'dream','',locale),second:profileAllStarSide(s,'nanum','',locale),squad:election[1]!,tail:translateFor(locale,election[2]!)},locale);
  }
  if(/^viral-otter-/.test(item.id)&&item.players.length===2&&locale!=='ko') {
    const [a,b]=item.players.map((id)=>s.players[id]?.name);
    if(a&&b){const original=k('league.viral.text.19356ea1',{a:wagwa(a),b:iga(b)});
      if(body.startsWith(original))body=formatted(locale,'league.viral.text.19356ea1',{a:npbNameLabel(a,locale),b:npbNameLabel(b,locale)})+' '+translateFor(locale,body.slice(original.length).trim());}
  }
  const legacyBoard=/^board-\d{4}$/.test(item.id)&&item.kind==='season';
  if(legacyBoard&&locale!=='ko') {
    for(const key of ['league.board.text.c18acbde','league.board.text.b9443ba2'] as const)body=body.split(k(key).trim()).join(formatted(locale,key,{}).trim());
    body=body.replace(/찬성 (\d+)표로 (통과|부결)\(필요 (\d+)표\)/g,(_,yes:string,result:string,need:string)=>storyText(result===k('league.gamedetail.seasonDetail.66409b62')?'passed':'rejected',{yes,need},locale));
    body=body.replace(/(\d{4})시즌부터/g,(_,year:string)=>storyText('effective',{year},locale));
    body=body.replace(/FA 자격 (\d+)시즌 → (\d+)시즌/g,(_,old:string,next:string)=>storyText('faService',{old,next},locale));
  }
  const preview=/^draft-watch-(\d{4})-top10$/.exec(item.id);
  if(preview&&item.kind==='month') {
    const start=k('league.draftlog.text.6fb429d3',{list:'__NPB_LIST__'}).split('__NPB_LIST__');
    if(body.startsWith(start[0]!)&&body.endsWith(start[1]!)) {
      const list=body.slice(start[0]!.length,-start[1]!.length).replace(/(\d+)\. ([^()]+)\(([^()]+), ([^(),]+)\)/g,(_,rank:string,name:string,school:string,pos:string)=>
        `${rank}. ${npbNameLabel(name,locale)} (${profileStoryIdentities(s,school,locale)}, ${translateFor(locale,pos)})`);
      const date=profileYearDates(Number(preview[1]),profileOf('npb').calendar!).draftOn;
      title=storyText('draftPreviewTitle',{date,n:10},locale);
      body=storyText('draftPreview',{date,list,tail:formatted(locale,'league.draftlog.text.6fb429d3',{list:'__NPB_LIST__'}).split('__NPB_LIST__')[1]!.replace(/^[.。] ?/,'')},locale);
    }
  }
  return {...item,title:storedText(s,item,title,locale),body:[...((legacyBoard||(/^mv-home-/.test(item.id)&&item.body.includes('KBO')))?[storyText('legacyRecord',{},locale)]:[]),...body.split('\n').map((line)=>storedText(s,item,line,locale))].join('\n'),
    ...(item.detail?{detail:item.detail.map((line)=>storedText(s,item,line,locale))}:{}),
    quotes:item.quotes.map((quote)=>({...quote,who:storedText(s,item,quote.who,locale),text:storedText(s,item,quote.text,locale)}))};
}

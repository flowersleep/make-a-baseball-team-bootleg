import { useEffect,useMemo,useRef,useState } from 'preact/hooks';
import { displayText,onLocale,t } from '../i18n';
import { hashUnit } from '../draftroom';
import { cityLayout,CITY_PROJECTS } from '../content/city/districts';
import { cityWorld } from '../content/iso/worlds';
import { createSceneCanvas,type Time } from '../content/iso/scene';
import { fitWorldView } from '../content/iso/fit';
import './CampusMap.css';
import './ClubCity.css';
const selectableProjects=new Set(CITY_PROJECTS.map(p=>p.id));
export function CityMap({cityId,projects,season,count,open,selected,onSelect}:{cityId:string;projects:{id:string;readyIn:number}[];season:number;count:number;open:boolean;selected:string|null;onSelect:(id:string)=>void}){
 const ref=useRef<HTMLCanvasElement>(null),painter=useRef<ReturnType<typeof createSceneCanvas>|null>(null),redraw=useRef(()=>{});
 const [rotation,setRotation]=useState(0),[zoom,setZoom]=useState(1),[time,setTime]=useState<Time>('day'),[labels,setLabels]=useState(true),[locale,setLocale]=useState(0);
 useEffect(()=>onLocale(()=>setLocale(n=>n+1)),[]);
 const world=useMemo(()=>{
  const w=cityWorld({districts:cityLayout(cityId),built:new Set(projects.map(p=>p.id)),investments:count,open,time,seed:Math.floor(hashUnit(`club-content:city-map:${cityId}`)*0x7fffffff),selected,text:displayText});
  for(const item of w.items){const p=projects.find(p=>p.id===item.id);if(p&&p.readyIn>season)item.mark='building';}
  return w;
 },[cityId,projects,season,count,open,time,selected,locale]);
 redraw.current=()=>{const node=ref.current;if(!node?.clientWidth||!painter.current)return;
  painter.current.draw(world,fitWorldView(world,rotation,node.clientWidth,node.clientHeight,zoom),labels?'all':'selected',ms=>{node.dataset.paintMs=ms.toFixed(3);});
 };
 useEffect(()=>{const node=ref.current!;painter.current=createSceneCanvas(node);const resize=new ResizeObserver(()=>redraw.current());resize.observe(node);let mounted=true;void document.fonts.ready.then(()=>{if(mounted)redraw.current();});redraw.current();return()=>{mounted=false;resize.disconnect();painter.current?.destroy();painter.current=null;};},[]);
 useEffect(()=>redraw.current(),[world,rotation,zoom,labels]);
 return <section class={`campus-map city-map ${open?'':'city-locked'}`} aria-label={t('port.content.city.ui.title')}>
  <div class="campus-toolbar"><button onClick={()=>setRotation(n=>(n+1)%4)}>{t('port.content.campus.rotate')}</button>
   <label>{t('port.content.campus.zoom')} <input type="range" min="0.8" max="2" step="0.1" value={zoom} onInput={e=>setZoom(Number(e.currentTarget.value))}/></label>
   <button onClick={()=>{setRotation(0);setZoom(1);}}>{t('port.content.campus.fit')}</button>
   <label>{t('port.content.campus.time')} <select value={time} onChange={e=>setTime(e.currentTarget.value as Time)}>{(['day','dusk','night'] as const).map(v=><option value={v}>{t(`port.content.campus.${v}`)}</option>)}</select></label>
   <label><input type="checkbox" checked={labels} onChange={e=>setLabels(e.currentTarget.checked)}/>{t('port.content.campus.labels')}</label>
  </div>
  <canvas ref={ref} class="campus-scene city-scene" role="img" aria-label={t('port.content.city.ui.description')} onClick={e=>{const rect=e.currentTarget.getBoundingClientRect(),id=painter.current?.pickItem(e.clientX-rect.left,e.clientY-rect.top,selectableProjects);if(id&&CITY_PROJECTS.some(p=>p.id===id))onSelect(id);}}/>
  {!open&&<p class="city-lock-note">{t('port.content.city.ui.closed')}</p>}
 </section>;
}

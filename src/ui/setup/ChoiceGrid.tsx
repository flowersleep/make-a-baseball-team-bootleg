import type { ComponentChildren } from 'preact';
/** Shared selection primitive: selecting a card never starts a game or opens a dialog. */
export function ChoiceGrid<T extends string>({label,value,options,onChange,disabled=false}: {
  label:string; value:T; options:readonly {id:T; title:ComponentChildren; description?:ComponentChildren; detail?:ComponentChildren}[];
  onChange:(id:T)=>void; disabled?:boolean;
}) {
  const active=options.some(o=>o.id===value)?value:options[0]?.id;
  const navigate=(event:KeyboardEvent,index:number)=>{
    const delta=event.key==='ArrowRight'||event.key==='ArrowDown'?1:event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:0;
    const next=event.key==='Home'?0:event.key==='End'?options.length-1:delta?(index+delta+options.length)%options.length:-1;
    if(next<0||disabled)return;event.preventDefault();onChange(options[next]!.id);
    (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };
  return <div class="bento-choices" role="radiogroup" aria-label={label}>
    {options.map((option,index)=><button key={option.id} type="button" role="radio" aria-checked={value===option.id}
      tabIndex={active===option.id?0:-1} onKeyDown={e=>navigate(e,index)} disabled={disabled} class="bento-choice" onClick={()=>onChange(option.id)}>
      <strong>{option.title}</strong>{option.description&&<span>{option.description}</span>}{option.detail&&<small>{option.detail}</small>}
    </button>)}
  </div>;
}

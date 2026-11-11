import type { ComponentChildren } from 'preact';
/** Shared selection primitive: selecting a card never starts a game or opens a dialog. */
export function ChoiceGrid<T extends string>({label,value,options,onChange,disabled=false}: {
  label:string; value:T; options:readonly {id:T; title:ComponentChildren; description?:ComponentChildren; detail?:ComponentChildren}[];
  onChange:(id:T)=>void; disabled?:boolean;
}) {
  return <div class="bento-choices" role="radiogroup" aria-label={label}>
    {options.map(option=><button key={option.id} type="button" role="radio" aria-checked={value===option.id}
      disabled={disabled} class="bento-choice" onClick={()=>onChange(option.id)}>
      <strong>{option.title}</strong>{option.description&&<span>{option.description}</span>}{option.detail&&<small>{option.detail}</small>}
    </button>)}
  </div>;
}

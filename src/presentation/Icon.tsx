import { ICON_GLYPHS, type IconName } from './icon-map';
import './icons.css';

export interface IconProps {
  name: IconName;
  /** Omit when adjoining text or a button label already describes the icon. */
  label?: string;
  class?: string;
}

/** Unmodified Tossface glyphs; no OS emoji fallback or icon drawings. */
export function Icon({ name, label, class: className }: IconProps) {
  return (
    <span
      class={['toss-icon', className].filter(Boolean).join(' ')}
      data-icon={name}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {ICON_GLYPHS[name]}
    </span>
  );
}

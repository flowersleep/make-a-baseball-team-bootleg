import { Icon } from './Icon';
import type { IconName } from './icon-map';

const INLINE_ICONS: Readonly<Record<string, IconName>> = {
  '\u{1f947}': 'gold',
  '\u{1f948}': 'silver',
  '\u{1f949}': 'bronze',
  '\u2605': 'favorite',
  '\u2606': 'favorite',
  '\u2714': 'clear',
  '\u25b8': 'expand',
};
const ICON_PATTERN = /(\u{1f947}|\u{1f948}|\u{1f949}|\u2605|\u2606|\u2714|\u25b8)/u;

/** Render existing translated/data symbols without changing translations or saved game strings. */
export function IconText({ text }: { text: string }) {
  return <>{text.split(ICON_PATTERN).map((part, i) => {
    const name = INLINE_ICONS[part];
    return name ? <Icon key={i} name={name} /> : part;
  })}</>;
}

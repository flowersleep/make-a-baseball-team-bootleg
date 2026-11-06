import { displayText, getLocale, t } from '../i18n/index';

/** The imported field writes DOM directly, outside Preact's translation boundary. */
export function localizeField(root: HTMLElement) {
  if (getLocale() === 'ko') return;
  const label = (text: string): string => {
    const occupied = text.match(/^([123])루　주자 있음$/);
    if (occupied) return t('port.match.base', { base: Number(occupied[1]) }) + ' · ' + t('port.match.occupied');
    const base = text.match(/^([123])루$/);
    if (base) return t('port.match.base', { base: Number(base[1]) });
    const runner = text.match(/^(.*) 주자$/);
    if (runner) return t('port.match.runnerName', { name: label(runner[1]!) });
    return displayText(text);
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent) node.textContent = label(node.textContent);
  }
  for (const node of root.querySelectorAll('[aria-label], [title]')) {
    for (const attr of ['aria-label', 'title']) {
      const text = node.getAttribute(attr);
      if (text) node.setAttribute(attr, label(text));
    }
  }
}

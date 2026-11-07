import { k } from '../i18n';

/** Saved labels are language-neutral. Only presentation expands board tags. */
export function profileDraftLabel(label: string): string {
  return label.replace(/\b(CB-A|CB-B|PPI)\b/g, tag => k(tag === 'CB-A' ? 'port.content.lboard.ui.cbA' :
    tag === 'CB-B' ? 'port.content.lboard.ui.cbB' : 'port.content.lboard.ui.ppi'));
}

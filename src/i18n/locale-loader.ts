import type { Locale } from './index';

type Target = Exclude<Locale, 'ko'>;
type Catalog = Record<string, string>;
const imports = {
  en: () => import('virtual:locale/en'),
  ja: () => import('virtual:locale/ja'),
  es: () => import('virtual:locale/es'),
};
const pending = new Map<Target, Promise<Catalog>>();

/** A failed load can be retried. Spanish keeps English messages until ES2 provides each key. */
export function loadCatalog(locale: Target): Promise<Catalog> {
  const cached = pending.get(locale);
  if (cached) return cached;
  const job = imports[locale]().then(module => module.default()).then(async catalog =>
    locale === 'es' ? {
      ...await loadCatalog('en'),
      ...Object.fromEntries(Object.entries(catalog).filter(([, value]) => typeof value === 'string' && value.trim())),
    } : catalog,
  ).catch(error => { pending.delete(locale); throw error; });
  pending.set(locale, job);
  return job;
}

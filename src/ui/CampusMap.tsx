import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { displayText, onLocale, t } from '../i18n';
import { buildingDef } from '../content/campus/catalog';
import { DEFAULT_SPOTS } from '../content/campus/legacy';
import { cellsOf, activeSynergies, type CampusState, type Placement } from '../content/campus/layout';
import { campusCell, campusWorld } from '../content/iso/worlds';
import { createSceneCanvas, glyph, badgeColor, type Time } from '../content/iso/scene';
import { SIGNATURES } from '../content/iso/signatures';
import './CampusMap.css';

export function CampusGlyph({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, sig = SIGNATURES[id];
    if (!canvas || !sig?.icon) return;
    const g = canvas.getContext('2d'); if (!g) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = canvas.height = Math.round(28 * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const color = badgeColor(sig);
    g.fillStyle = color; g.fillRect(0, 0, 28, 28);
    glyph(g, sig.icon, 14, 14, 9, color);
    return () => { canvas.width = canvas.height = 0; };
  }, [id]);
  return SIGNATURES[id]?.icon ? <canvas ref={ref} class="campus-glyph" width="28" height="28" aria-hidden="true" /> : null;
}

/** A view of saved buildings, never a second simulation. Drawing stops after each interaction. */
const EMPTY_NAMES: Readonly<Record<string, string>> = {};

export function CampusMap({ campus, season, initialTime = 'day', names = EMPTY_NAMES, selected, onSelect, onCell, focusSite, preview }: {
  campus: CampusState; season: number; initialTime?: Time; names?: Readonly<Record<string, string>>;
  selected: string | null; onSelect: (id: string) => void;
  onCell?: (site: string, x: number, y: number) => void;
  focusSite?: string;
  preview?: Pick<Placement,'building'|'site'|'x'|'y'|'turned'>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof createSceneCanvas> | null>(null);
  const redraw = useRef<() => void>(() => {});
  const [siteId, setSite] = useState(campus.sites[0]!.id);
  const [rot, setRot] = useState(0), [zoom, setZoom] = useState(1);
  const [time, setTime] = useState<Time>(initialTime), [labels, setLabels] = useState(true);
  const [localeRevision, setLocaleRevision] = useState(0);
  useEffect(() => onLocale(() => setLocaleRevision(n => n + 1)), []);
  useEffect(() => setTime(initialTime), [initialTime]);
  useEffect(() => {
    if (!selected) return;
    const placement = campus.placements.find(p => p.building === selected);
    const target = placement?.site ?? DEFAULT_SPOTS[selected]?.site ?? (buildingDef(selected).attach ? 'stadium' : null);
    if (target && campus.sites.some(site => site.id === target)) setSite(target);
  }, [selected, campus]);
  useEffect(() => { if(focusSite) setSite(focusSite); }, [focusSite]);
  const site = campus.sites.find(p => p.id === siteId) ?? campus.sites[0]!;
  const placements = campus.placements.filter(p => p.site === site.id);
  const label = (id: string) => displayText(names[id] ?? buildingDef(id).label);
  const world = useMemo(() => {
    const owned = new Set(campus.acquired);
    const rows = site.rows.map((row, y) => [...row].map((cell, x) =>
      owned.has(`${site.id}:${x},${y}`) && cell !== 'x' ? 'o' : cell).join(''));
    const synergy = new Set(activeSynergies(campus, season).flatMap(pair => [pair.a, pair.b]));
    const ghost = preview?.site===site.id && preview.x>=0 && preview.y>=0 && preview.x<site.w && preview.y<site.d &&
      !placements.some(p=>p.building===preview.building && p.x===preview.x && p.y===preview.y && p.turned===preview.turned) ? preview : undefined;
    const shown = ghost ? [...placements.filter(p=>p.building!==ghost.building),{...ghost,level:1,readyIn:season+1}] : placements;
    const world = campusWorld({ site: { ...site, rows }, placements: shown.map(p => ({ ...p,
      work: p.readyIn > season || !!p.upgrade && p.upgrade.readyIn > season })),
      parts: campus.parts, selected: selected && buildingDef(selected).attach ? 'ballpark' : selected, synergy, time, text: displayText });
    for (const item of world.items) if (names[item.id]) item.label = displayText(names[item.id]!);
    return world;
  }, [campus, site.id, season, selected, time, names, localeRevision, preview]);
  redraw.current = () => {
    const node = canvas.current; if (!node || !painter.current || !node.clientWidth) return;
    const fit = Math.min((node.clientWidth - 24) * 2 / (world.w + world.d),
      (node.clientHeight - 68) * 4 / (world.w + world.d));
    painter.current.draw(world, { rot, tile: Math.max(5, fit) * zoom, dy: 24 }, labels ? 'all' : 'selected', ms => {
      node.dataset.paintMs = ms.toFixed(3);
    });
  };
  useEffect(() => {
    const node = canvas.current!;
    painter.current = createSceneCanvas(node);
    const observer = new ResizeObserver(() => redraw.current()); observer.observe(node);
    let mounted = true;
    void document.fonts.ready.then(() => { if (mounted) redraw.current(); });
    redraw.current();
    return () => { mounted = false; observer.disconnect(); painter.current?.destroy(); painter.current = null; };
  }, []);
  useEffect(() => { redraw.current(); }, [world, rot, zoom, labels]);
  const select = (id: string) => {
    const p = campus.placements.find(row => row.building === id);
    if (p) setSite(p.site);
    onSelect(id);
  };
  return <section class="campus-map" aria-label={t('port.content.campus.title')}>
    <div class="campus-toolbar">
      <div class="campus-sites" role="group" aria-label={t('port.content.campus.site')}>
        {campus.sites.map(row => <button type="button" key={row.id} aria-pressed={row.id === site.id}
          onClick={() => { setSite(row.id); setZoom(1); }}>
          {t(row.kind === 'stadium' ? 'port.content.campus.stadiumSite' : 'port.content.campus.farmSite')}
        </button>)}
      </div>
      <button type="button" onClick={() => setRot(n => (n + 1) % 4)}>{t('port.content.campus.rotate')}</button>
      <label>{t('port.content.campus.zoom')} <input type="range" min="0.8" max="2" step="0.1" value={zoom}
        onInput={e => setZoom(Number(e.currentTarget.value))} /></label>
      <button type="button" onClick={() => { setRot(0); setZoom(1); }}>{t('port.content.campus.fit')}</button>
      <label>{t('port.content.campus.time')} <select value={time} onChange={e => setTime(e.currentTarget.value as Time)}>
        {(['day', 'dusk', 'night'] as const).map(value => <option key={value} value={value}>{t(`port.content.campus.${value}`)}</option>)}
      </select></label>
      <label><input type="checkbox" checked={labels} onChange={e => setLabels(e.currentTarget.checked)} /> {t('port.content.campus.labels')}</label>
    </div>
    <canvas ref={canvas} class="campus-scene" role="img" aria-label={t('port.content.campus.mapDescription')}
      onClick={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const hit = painter.current?.pickItem(event.clientX - bounds.left, event.clientY - bounds.top);
        if (hit && placements.some(p => p.building === hit)) { select(hit); return; }
        const point = painter.current?.pick(event.clientX - bounds.left, event.clientY - bounds.top);
        const cell = point && campusCell(point, site); if (!cell) return;
        const p = placements.find(row => cellsOf(row).some(([x, y]) => x === cell[0] && y === cell[1]));
        if (p) select(p.building); else onCell?.(site.id, cell[0], cell[1]);
      }} />
    <div class="campus-legend" role="group" aria-label={t('port.content.campus.legend')}>
      {placements.map(p => <button type="button" key={p.building} aria-pressed={selected === p.building}
        onClick={() => select(p.building)}><CampusGlyph id={p.building} /><span>{label(p.building)}</span></button>)}
    </div>
  </section>;
}

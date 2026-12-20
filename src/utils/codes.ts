import type { AviLevel, Story } from '../types';

/** Een tekst is zichtbaar voor leerlingen tenzij ze nog een concept is (oude teksten hebben geen status). */
export const isZichtbaar = (s: Pick<Story, 'status'>): boolean => s.status !== 'concept';

/** Voorvoegsel van de automatische code: het niveau (M4, E5, START, PLUS). */
export function codeVoorvoegsel(level: AviLevel): string {
  if (level === 'AVI Start') return 'START';
  return String(level).toUpperCase().replace(/\s+/g, '');
}

/** Volgende vrije code voor een niveau, bv. M4-024. Nooit een code die al bestaat (ook niet in `extra`). */
export function volgendeCode(level: AviLevel, stories: Pick<Story, 'code'>[], extra: string[] = []): string {
  const voor = codeVoorvoegsel(level);
  const bezet = new Set([...stories.map(s => (s.code || '').trim().toUpperCase()), ...extra.map(c => c.trim().toUpperCase())]);
  const re = new RegExp(`^${voor}-(\\d+)$`);
  let max = 0;
  bezet.forEach(c => { const m = c.match(re); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  let n = max + 1;
  let code = `${voor}-${String(n).padStart(3, '0')}`;
  while (bezet.has(code)) { n++; code = `${voor}-${String(n).padStart(3, '0')}`; }
  return code;
}

/** Een andere tekst (ander id) die dezelfde code heeft. */
export function tekstMetCode(code: string, stories: Story[], ikId?: string): Story | undefined {
  const c = code.trim().toUpperCase();
  if (!c) return undefined;
  return stories.find(s => s.id !== ikId && (s.code || '').trim().toUpperCase() === c);
}

/** Alle codes die bij meer dan één tekst voorkomen. */
export function dubbeleCodes(stories: Story[]): { code: string; teksten: Story[] }[] {
  const per = new Map<string, Story[]>();
  stories.forEach(s => {
    const c = (s.code || '').trim().toUpperCase();
    if (!c) return;
    per.set(c, [...(per.get(c) || []), s]);
  });
  return [...per.entries()].filter(([, l]) => l.length > 1).map(([code, teksten]) => ({ code, teksten }));
}

/** Thema-labels: vrij, optioneel, gescheiden door komma. Bestaande schrijfwijze wordt hergebruikt. */
export function bestaandeLabels(stories: Pick<Story, 'category'>[]): string[] {
  const set = new Map<string, string>();
  stories.forEach(s => (s.category || '').split(',').map(l => l.trim()).filter(Boolean).forEach(l => {
    if (!set.has(l.toLowerCase())) set.set(l.toLowerCase(), l);
  }));
  return [...set.values()].sort((a, b) => a.localeCompare(b));
}

export function normaliseerLabels(invoer: string, bestaand: string[]): string {
  const kaart = new Map(bestaand.map(l => [l.toLowerCase(), l]));
  const uit: string[] = [];
  invoer.split(/[,;]/).map(l => l.trim()).filter(Boolean).forEach(l => {
    const gekend = kaart.get(l.toLowerCase());
    const mooi = gekend || (l.charAt(0).toUpperCase() + l.slice(1));
    if (!uit.some(u => u.toLowerCase() === mooi.toLowerCase())) uit.push(mooi);
  });
  return uit.join(', ');
}

/** Op de kaart en boven de tekst tonen we maximaal één label. */
export const eersteLabel = (category?: string): string => (category || '').split(',')[0].trim();

/** ---- Eenmalig opruimvoorstel (vastgelegd met Frank op 20/12/2026) ---- */
const CODE_WIJZIGINGEN: { titel: string; oud: string; nieuw: string }[] = [
  { titel: 'Het magische boek', oud: 'TK01-01', nieuw: 'TK04-12' },
  { titel: 'De kerstman in de boom', oud: 'TK01-01', nieuw: 'TK02-11' },
  { titel: 'Yasin leert over de jeugd van papa', oud: 'TK01-01', nieuw: 'TK02-12' },
  { titel: 'Meester Frank haalt een grap uit met juf An.', oud: 'AW0403', nieuw: 'AW0408' },
  { titel: 'Wat vertelt jouw naam?', oud: 'AW0402', nieuw: 'AW0407' },
  { titel: 'De nacht in de tent', oud: 'AW0101', nieuw: 'AW0102' },
  { titel: 'De aap in de zoo', oud: 'HK0101', nieuw: 'HK0104' },
];
const TITELS_MET_PUNT = [
  'Sint wil geen kind zien.',
  'De sint komt op school.',
  'Anna en Bas vieren oud en nieuw.',
  'Dat doet pijn.',
  'Meester Frank haalt een grap uit met juf An.',
];

export interface OpruimWijziging {
  id: string;
  oudeTitel: string;
  nieuweTitel?: string;
  oudeCode: string;
  nieuweCode?: string;
}

export function maakOpruimVoorstel(stories: Story[]): { wijzigingen: OpruimWijziging[]; blijftDubbel: { code: string; titels: string[] }[] } {
  const bezet = new Set(stories.map(s => (s.code || '').trim().toUpperCase()));
  const wijzigingen: OpruimWijziging[] = [];
  const toegekend = new Set<string>();
  stories.forEach(s => {
    const w: OpruimWijziging = { id: s.id, oudeTitel: s.title, oudeCode: s.code };
    const cw = CODE_WIJZIGINGEN.find(c => c.titel === s.title && c.oud.toUpperCase() === (s.code || '').trim().toUpperCase());
    if (cw && !bezet.has(cw.nieuw.toUpperCase()) && !toegekend.has(cw.nieuw.toUpperCase())) {
      w.nieuweCode = cw.nieuw;
      toegekend.add(cw.nieuw.toUpperCase());
    }
    if (TITELS_MET_PUNT.includes(s.title)) w.nieuweTitel = s.title.replace(/\.\s*$/, '');
    if (w.nieuweCode || w.nieuweTitel) wijzigingen.push(w);
  });
  // Wat na toepassing nog dubbel zou zijn: tonen, niet aanraken.
  const nieuw = stories.map(s => {
    const w = wijzigingen.find(x => x.id === s.id);
    return { ...s, code: w?.nieuweCode || s.code };
  });
  const blijftDubbel = dubbeleCodes(nieuw as Story[]).map(d => ({ code: d.code, titels: d.teksten.map(t => t.title) }));
  return { wijzigingen, blijftDubbel };
}

export function pasOpruimingToe(stories: Story[], wijzigingen: OpruimWijziging[]): Story[] {
  return stories.map(s => {
    const w = wijzigingen.find(x => x.id === s.id);
    if (!w) return s;
    return { ...s, code: w.nieuweCode || s.code, title: w.nieuweTitel || s.title };
  });
}

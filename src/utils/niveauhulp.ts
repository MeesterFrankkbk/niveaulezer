import type { AviLevel, Story } from '../types';
import { kalGetal, calculateAviLevel, countDutchSyllables, ReadabilityMetrics, stripInlineImages, zonderWoordenblok } from './aviCalculator';

export interface BibliotheekMeting { story: Story; m: ReadabilityMetrics; langeWoorden: number }

const mediaan = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const h = Math.floor(s.length / 2); return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const r1 = (n: number) => Math.round(n * 10) / 10;

export const langeWoordenPct = (tekst: string): number => {
  const w = zonderWoordenblok(stripInlineImages(tekst).trim()).split(/\s+/).map(x => x.replace(/[^\wà-ÿ'-]/gi, '')).filter(Boolean);
  if (!w.length) return 0;
  return (w.filter(x => countDutchSyllables(x) >= 3).length / w.length) * 100;
};

/** Eenmalig per bibliotheek: de metingen van alle teksten (voor vergelijking). */
export function meetBibliotheek(stories: Story[]): BibliotheekMeting[] {
  return stories.map(story => ({ story, m: calculateAviLevel(story.content), langeWoorden: langeWoordenPct(story.content) }));
}

export interface NiveauHulp {
  schatting: ReadabilityMetrics;
  langeWoorden: number;
  /** Mediaan van je eigen teksten op het gekozen niveau (enkel bij minstens 2 teksten). */
  typisch?: { aantal: number; zinslengte: number; lettergrepen: number; langeWoorden: number };
  langsteZinnen: { tekst: string; woorden: number }[];
  lastigeWoorden: string[];
  lijktOp: { title: string; level: AviLevel; code: string }[];
  /** Eén zin met wat je kunt doen om dichter bij het gekozen niveau te komen. */
  advies: string;
}

export function maakNiveauHulp(tekst: string, gekozen: AviLevel, bib: BibliotheekMeting[], eigenId?: string): NiveauHulp {
  const schone = zonderWoordenblok(stripInlineImages(tekst).trim());
  const m = calculateAviLevel(tekst);
  const lange = langeWoordenPct(tekst);
  const anderen = bib.filter(b => b.story.id !== eigenId);

  const zelfde = anderen.filter(b => b.story.level === gekozen);
  const typisch = zelfde.length >= 2 ? {
    aantal: zelfde.length,
    zinslengte: r1(mediaan(zelfde.map(b => b.m.avgSentenceLength))),
    lettergrepen: Math.round(mediaan(zelfde.map(b => b.m.gemLettergrepen)) * 100) / 100,
    langeWoorden: Math.round(mediaan(zelfde.map(b => b.langeWoorden)))
  } : undefined;

  // Langste zinnen
  const zinnen = schone.split(/(?<=[.!?]['"”’»)]*)\s+/).map(z => z.trim()).filter(Boolean)
    .map(z => ({ tekst: z, woorden: z.split(/\s+/).filter(Boolean).length }))
    .sort((a, b) => b.woorden - a.woorden);
  const grens = Math.max(10, Math.round((typisch?.zinslengte || m.avgSentenceLength) * 1.6));
  const langsteZinnen = zinnen.filter(z => z.woorden > grens).slice(0, 3);

  // Lange woorden (4 of meer lettergrepen), uniek
  const gezien = new Set<string>();
  const lastigeWoorden: string[] = [];
  schone.split(/\s+/).map(x => x.replace(/[^\wà-ÿ'-]/gi, '')).filter(Boolean).forEach(w => {
    const k = w.toLowerCase();
    if (!gezien.has(k) && countDutchSyllables(w) >= 4) { gezien.add(k); lastigeWoorden.push(w); }
  });

  // Teksten uit de bibliotheek die er het meest op lijken
  const lijktOp = [...anderen]
    .sort((a, b) => Math.abs(a.m.niveauGetal - m.niveauGetal) - Math.abs(b.m.niveauGetal - m.niveauGetal))
    .slice(0, 3)
    .map(b => ({ title: b.story.title, level: b.story.level, code: b.story.code }));

  const gi = kalGetal(gekozen);
  const verschil = m.niveauGetal - gi;
  let advies = `De tekst past waarschijnlijk bij ${gekozen}.`;
  if (verschil > 1.5) advies = `De tekst lijkt moeilijker dan ${gekozen}. Kort de langste zinnen in en vervang lange woorden door kortere.`;
  else if (verschil < -1.5) advies = `De tekst lijkt makkelijker dan ${gekozen}. Gebruik wat langere zinnen of rijkere woorden, of kies een lager niveau.`;
  else if (Math.abs(verschil) > 0.5) advies = `De tekst ligt dicht bij ${gekozen} (schatting ${m.level}). Dat is binnen de normale afwijking.`;

  return { schatting: m, langeWoorden: r1(lange), typisch, langsteZinnen, lastigeWoorden: lastigeWoorden.slice(0, 8), lijktOp, advies };
}

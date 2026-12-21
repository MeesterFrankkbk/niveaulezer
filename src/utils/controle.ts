import type { AviLevel, Story } from '../types';
import { calculateAviLevel, AVI_VOLGORDE, kalGetal } from './aviCalculator';
const minVragen = (l: string) => (AVI_VOLGORDE.indexOf(l as any) <= 2 ? 5 : AVI_VOLGORDE.indexOf(l as any) <= 4 ? 6 : 8);
const maxWoorden = (l: string) => (AVI_VOLGORDE.indexOf(l as any) <= 2 ? 4 : AVI_VOLGORDE.indexOf(l as any) <= 6 ? 6 : 8);
export { AVI_VOLGORDE };

export interface ControlePunt {
  ernst: 'fout' | 'let-op';
  tekst: string;
}

type Controleerbaar = Pick<Story, 'title' | 'content' | 'level' | 'difficultWords' | 'questions' | 'image'>;

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Vaste, controleerbare kwaliteitscontroles (geen AI): wat een leerkracht anders met de hand zou nakijken
 * voor hij een concept goedkeurt. 'fout' = zo niet goedkeuren, 'let-op' = even kijken.
 */
export function controleerTekst(s: Controleerbaar): ControlePunt[] {
  const punten: ControlePunt[] = [];
  const fout = (tekst: string) => punten.push({ ernst: 'fout', tekst });
  const letOp = (tekst: string) => punten.push({ ernst: 'let-op', tekst });

  if (!s.title.trim()) fout('De tekst heeft geen titel.');
  if (!s.content.trim()) { fout('De tekst is leeg.'); return punten; }

  // Vragen
  const vragen = s.questions || [];
  if (vragen.length === 0) fout('Er zijn nog geen vragen.');
  else if (vragen.length < minVragen(s.level)) letOp(`Maar ${vragen.length} vraag/vragen (voor ${s.level} liefst minstens ${minVragen(s.level)}).`);
  vragen.forEach((q, i) => {
    const nr = `Vraag ${i + 1}`;
    if (!q.question.trim()) fout(`${nr} heeft geen vraagtekst.`);
    const opties = q.options || [];
    if (opties.length !== 4) letOp(`${nr} heeft ${opties.length} antwoordopties (verwacht: 4).`);
    if (opties.some(o => !String(o).trim())) fout(`${nr} heeft een lege antwoordoptie.`);
    if (!(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < opties.length)) fout(`${nr} heeft geen juist antwoord aangeduid.`);
    const unieke = new Set(opties.map(o => norm(String(o)).trim()));
    if (unieke.size < opties.length) letOp(`${nr} heeft twee gelijke antwoordopties.`);
    if (!String(q.explanation || '').trim()) letOp(`${nr} heeft geen uitleg bij het juiste antwoord.`);
  });
  if (vragen.length >= 4) {
    const posities = new Set(vragen.map(q => q.correctIndex));
    if (posities.size === 1) letOp('Het juiste antwoord staat bij alle vragen op dezelfde plaats. Verspreid ze.');
  }

  // Moeilijke woorden
  const woorden = s.difficultWords || [];
  if (woorden.length < 2) letOp(`Maar ${woorden.length} moeilijk(e) woord(en) (liefst minstens 2).`);
  const tekstGenormeerd = norm(s.content);
  woorden.forEach(w => {
    if (!w.word.trim()) { fout('Een moeilijk woord is leeg.'); return; }
    if (!String(w.definition || '').trim()) fout(`"${w.word}" heeft geen uitleg.`);
    if (!tekstGenormeerd.includes(norm(w.word).trim())) letOp(`"${w.word}" komt niet in de tekst voor.`);
  });

  // Niveau
  // Een verschil van één stap is normaal (de schatting is nooit exact); pas bij 2 of meer stappen melden we het.
  const m = calculateAviLevel(s.content);
  const verschil = Math.abs(kalGetal(m.level) - kalGetal(s.level));
  if (verschil >= 2) {
    letOp(`Gekozen niveau ${s.level}, geschat niveau ${m.level} (waarschijnlijk ${m.bereik[0]} tot ${m.bereik[1]}). Zie de Niveau-hulp onder de tekst.`);
  }
  // Te veel moeilijke woorden doet het leesplezier dalen.
  const aantalWoorden = m.wordCount;
  if (woorden.length > maxWoorden(s.level)) {
    letOp(`${woorden.length} moeilijke woorden op ${aantalWoorden} woorden: dat is veel. Overweeg er enkele te schrappen (leesplezier).`);
  }

  if (!s.image) letOp('Nog geen omslagfoto.');
  return punten;
}

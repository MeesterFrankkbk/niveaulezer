/**
 * Koppeling met MELK-hart (versie "melk", december 2026).
 * melk.js (public/melk.js, de gedeelde versie van alle MELK-apps) regelt het aanmelden via MELK-start.
 *  - Leerling: klas -> naam -> code op MELK-start; daarna komt hij hier aangemeld binnen.
 *  - Leerkracht (beheerder): niveaulezer.netlify.app/#leerkracht (link per mail via MELK).
 * Teksten, vragen, moeilijke woorden, afbeeldingen en opnames blijven waar ze stonden (Netlify).
 * Elk afgewerkt pakket gaat naar de eigen opslag (resultaten) én als één rij naar MELK-hart.
 * De stem van leerlingen gaat nooit naar een AI-dienst: opnames blijven gewone bestanden in Netlify.
 */
import { StudentResult } from '../types';

const HART: any = (typeof window !== 'undefined' && (window as any).MELK && typeof (window as any).MELK.start === 'function') ? (window as any).MELK : null;

export type MelkModus = 'leerling' | 'leerkracht' | 'omgeleid' | 'geen';
let modus: MelkModus = 'geen';
let aanmelding: any = null;

/** Eén keer bij het opstarten, vóór de app getekend wordt. */
export function melkStart(): MelkModus {
  if (!HART) { modus = 'geen'; return modus; }
  const s = HART.start({ app: 'niveaulezer' });
  if (s.omgeleid) { modus = 'omgeleid'; return modus; }
  if (s.leerkracht) { modus = 'leerkracht'; return modus; }
  if (s.aanmelding) { modus = 'leerling'; aanmelding = s.aanmelding; return modus; }
  modus = 'geen';
  return modus;
}

export const melkModus = () => modus;
export const melkAanmelding = () => aanmelding;
export const melkKlaar = () => { if (HART) HART.klaar(); };
export const melkLeerkrachtSlot = (): Promise<any> => HART.slot({ app: 'niveaulezer', beheerder: true });

/** Voor elke aanroep van de eigen functies: wie vraagt het (gecontroleerd bij het MELK-hart). */
export function authHeaders(): Record<string, string> {
  if (!HART) return {};
  if (modus === 'leerkracht') { const t = HART.leerkrachtToken(); return t ? { 'x-melk-lk': t } : {}; }
  const a = HART.huidige();
  return a && a.token ? { 'x-melk-ll': a.token } : {};
}
export function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, headers: { ...(init.headers as any || {}), ...authHeaders() } });
}

/** Is dit tempo betrouwbaar genoeg om te vergelijken? (niet meteen op klaar geklikt, geen onmogelijke snelheid) */
export function isTempoBetrouwbaar(durationSeconds: number, wpm: number): boolean {
  return durationSeconds >= 15 && wpm >= 10 && wpm <= 300;
}

/** Eén afgewerkt pakket als rij voor MELK-hart (klasoverzicht en overzichtsmail). */
export function melkStuurResultaat(r: StudentResult, extra: { bekeken: number }) {
  if (modus !== 'leerling' || !HART) return;
  try {
    HART.stuur({
      onderdeel: `Niveaulezen · ${r.level} · ${r.storyTitle}`,
      oefening: r.storyCode,
      opgaven: r.totalQuestions,
      juist: r.correctAnswersCount,
      hulp: 0,
      moeilijk: [],
      begin: new Date(Date.now() - 1000 * (r.durationSeconds || 0)).toISOString(),
      extra: {
        titel: r.storyTitle, code: r.storyCode, niveau: r.level, score: r.score,
        wpm: r.wpm, betrouwbaar: isTempoBetrouwbaar(r.durationSeconds, r.wpm), leestijd: r.durationSeconds,
        bekeken: extra.bekeken,
        opname: r.audioBlobUrl && !r.audioBlobUrl.startsWith('blob:') ? `${location.origin}${r.audioBlobUrl}` : '',
        resultaatId: r.id,
      },
    });
  } catch (e) { console.warn('MELK', e); }
}

// ---- eigen opslag van resultaten: wachtrij (geen verbinding = later opnieuw, nooit dubbel) ----------------
const K_WACHT = 'niveaulezer_result_wachtrij';
const lees = (): { result: StudentResult; nr: string }[] => { try { return JSON.parse(localStorage.getItem(K_WACHT) || '[]'); } catch { return []; } };
const schrijf = (l: unknown[]) => { try { localStorage.setItem(K_WACHT, JSON.stringify(l)); } catch { /* niets */ } };
let bezig = false;

export async function verwerkResultaatWachtrij() {
  if (bezig || modus !== 'leerling' || !aanmelding) return;
  bezig = true;
  try {
    for (const item of lees().filter(i => i.nr === String(aanmelding.nr))) {
      try {
        const r = await apiFetch('/api/add-result', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ result: item.result }) });
        if (r.ok || r.status === 413 || r.status === 400) schrijf(lees().filter(i => !(i.nr === item.nr && i.result.id === item.result.id)));
        else break;
      } catch { break; }
    }
  } finally { bezig = false; }
}
export function bewaarResultaat(r: StudentResult) {
  if (modus !== 'leerling' || !aanmelding) return;
  schrijf([...lees(), { result: r, nr: String(aanmelding.nr) }]);
  verwerkResultaatWachtrij();
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { verwerkResultaatWachtrij(); });
  setInterval(() => { verwerkResultaatWachtrij(); }, 30000);
}

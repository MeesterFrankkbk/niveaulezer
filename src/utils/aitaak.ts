import { apiFetch } from './melk';

const wacht = (ms: number) => new Promise(r => setTimeout(r, ms));
const nieuwId = () => (globalThis.crypto && 'randomUUID' in globalThis.crypto ? globalThis.crypto.randomUUID() : `t-${Date.now()}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`);

export const foutTekst = (status: number, uitleg: string) =>
  status === 502 || status === 504 || status === 408
    ? `De server wachtte te lang op de AI (code ${status}). ${uitleg}`
    : `De server gaf geen bruikbaar antwoord (code ${status}). ${uitleg}`;

/**
 * Voert een AI-opdracht uit op de achtergrond (tot 15 minuten) en wacht op het resultaat.
 * 1. Stuur de opdracht naar /api/<naam>-background (antwoordt meteen 202).
 * 2. Vraag elke paar seconden aan /api/ai-taak of ze klaar is.
 * 3. Lukt dat niet (bv. geen achtergrondfuncties op dit Netlify-abonnement), dan valt de app terug op de gewone functie (max. 30 s).
 */
export async function voerAITaakUit(naam: 'generate-story' | 'verwerk-tekst', body: any, uitleg: string, opStatus?: (tekst: string) => void): Promise<any> {
  const id = nieuwId();
  let start: Response | null = null;
  try {
    start = await apiFetch(`/api/${naam}-background`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, taakId: id })
    });
  } catch { start = null; }

  if (start && start.status === 202) {
    const begin = Date.now();
    let onbekendSinds = 0;
    while (Date.now() - begin < 6 * 60 * 1000) {
      await wacht(3000);
      let t: any = null;
      try {
        const r = await apiFetch(`/api/ai-taak?id=${encodeURIComponent(id)}`);
        if (r.ok) t = await r.json();
      } catch { /* even geen verbinding: opnieuw proberen */ }
      if (!t) continue;
      if (t.status === 'klaar') return t.resultaat;
      if (t.status === 'fout') throw new Error(t.fout || 'De AI gaf geen bruikbaar antwoord.');
      if (t.status === 'bezig') { onbekendSinds = 0; opStatus?.(`De AI is bezig… (${Math.round((Date.now() - begin) / 1000)} s)`); continue; }
      // 'onbekend': de opdracht is nog niet geregistreerd
      if (!onbekendSinds) onbekendSinds = Date.now();
      if (Date.now() - onbekendSinds > 60000) break;
    }
    throw new Error('De AI-opdracht is niet op tijd klaar geraakt. Je tekst is niet verloren. Probeer het later opnieuw.');
  }

  // Terugval: de gewone functie
  const r = await apiFetch(`/api/${naam}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) {
    const errBody = await r.json().catch(() => null);
    throw new Error(errBody?.error || foutTekst(r.status, uitleg));
  }
  return r.json();
}

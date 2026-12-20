import { getStore } from '@netlify/blobs';

/**
 * Gemeenschappelijke hulpmiddelen voor alle functies (versie "melk").
 *
 * 1. SLOT OP DE ECHTE OPSLAG
 *    Enkel het echte adres (niveaulezer.netlify.app) mag teksten, afbeeldingen en de echte resultaten wijzigen.
 *    Elk ander adres (testadres van de branch "melk", deploy-previews, je eigen computer) is een TESTOMGEVING:
 *    teksten en afbeeldingen zijn daar enkel LEESBAAR (schrijven wordt geweigerd), resultaten en opnames
 *    gaan naar aparte test-opslag. Zo kan een fout in de testversie nooit je echte gegevens raken.
 *    Extra echte adressen (bv. een eigen domein): omgevingsvariabele NIVEAULEZER_PROD_HOSTS, gescheiden door komma's.
 *
 * 2. WIE MAG WAT
 *    - Leerkracht (beheerder in MELK): header x-melk-lk = leerkrachttoken van MELK. Wordt bij het MELK-hart nagekeken.
 *    - Leerling: header x-melk-ll = toegangsbewijs van MELK-start. Wordt bij het MELK-hart nagekeken.
 */
const OPTS = () => ({ siteID: process.env.SITE_ID, token: process.env.NETLIFY_BLOBS_TOKEN });
const DEUR = () => process.env.MELK_DEUR || 'https://melk-start.netlify.app/api/deur';
const APP = 'niveaulezer';

export const json = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body)
});

export const header = (event: any, naam: string): string => {
  const h = event.headers || {};
  const sleutel = Object.keys(h).find(k => k.toLowerCase() === naam.toLowerCase());
  return sleutel ? String(h[sleutel] || '') : '';
};

export function isProductie(event: any): boolean {
  const context = process.env.CONTEXT;
  if (context && context !== 'production') return false;
  // De hostnaam komt uit het echte verzoekadres (rawUrl) of anders uit de Host-header. Nooit uit een header die de bezoeker zelf kan meesturen.
  let host = '';
  try { host = event.rawUrl ? new URL(event.rawUrl).hostname.toLowerCase() : ''; } catch { host = ''; }
  if (!host) host = header(event, 'host').toLowerCase().split(':')[0];
  const toegelaten = ['niveaulezer.netlify.app', ...String(process.env.NIVEAULEZER_PROD_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)];
  return toegelaten.includes(host);
}

export const TESTMELDING = 'Dit is de testversie van Niveaulezer: hier kunnen geen teksten of afbeeldingen bewaard worden. Dat gebeurt enkel op het echte adres.';

/** De opslag. Gewone gegevens: in de testomgeving wordt er in aparte test-opslag geschreven. */
export function opslag(event: any, naam: 'niveaulezer-data' | 'niveaulezer-results' | 'story-images' | 'student-recordings', metSchrijven = false) {
  const prod = isProductie(event);
  // De echte teksten en afbeeldingen worden in de testomgeving nooit beschreven (functies weigeren dat vooraf);
  // lezen mag, daarom blijft de echte opslag hier gewoon bereikbaar.
  const kanTesten = naam === 'niveaulezer-results' || naam === 'student-recordings';
  const echteNaam = !prod && metSchrijven && kanTesten ? `${naam}-test` : naam;
  return getStore({ name: echteNaam, ...OPTS() });
}
export const echteOpslag = (naam: string) => getStore({ name: naam, ...OPTS() });

// ---- bij het MELK-hart nakijken (met een kleine geheugencache) -------------------------------------------
type Cache = { tot: number; waarde: any };
const cache = new Map<string, Cache>();
const CACHE_MS = 5 * 60 * 1000;

async function vraagHart(actie: 'lkWie' | 'llWie', token: string): Promise<any> {
  const sleutel = `${actie}:${token}`;
  const bekend = cache.get(sleutel);
  if (bekend && bekend.tot > Date.now()) return bekend.waarde;
  const stop = new AbortController();
  const klok = setTimeout(() => stop.abort(), 20000);
  try {
    const r = await fetch(DEUR(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actie, token, app: APP }),
      signal: stop.signal
    });
    const data: any = await r.json();
    if (data && data.ok) {
      cache.set(sleutel, { tot: Date.now() + CACHE_MS, waarde: data });
      if (cache.size > 500) cache.clear();
    }
    return data;
  } catch {
    return { ok: false, fout: 'Het MELK-hart is even niet bereikbaar. Probeer het zo meteen opnieuw.', opnieuwProberen: true };
  } finally {
    clearTimeout(klok);
  }
}

export type Leerkracht = { naam: string; mail: string };
export type Leerling = { nr: string; naam: string; voornaam: string; klas: string; klascode: string };

/** Enkel een beheerder van MELK mag teksten, afbeeldingen en alle resultaten beheren. */
export async function eisBeheerder(event: any): Promise<{ lk?: Leerkracht; fout?: ReturnType<typeof json> }> {
  const token = header(event, 'x-melk-lk');
  if (!token) return { fout: json(401, { error: 'Niet aangemeld als leerkracht. Open Niveaulezer via jouw leerkrachtenlink (adres/#leerkracht).' }) };
  const r = await vraagHart('lkWie', token);
  if (!r || !r.ok) return { fout: json(r?.opnieuwInloggen ? 401 : 503, { error: r?.fout || 'Aanmelding niet gelukt.', opnieuwInloggen: !!r?.opnieuwInloggen }) };
  if (!r.beheerder) return { fout: json(403, { error: 'Enkel een beheerder van MELK mag dit.' }) };
  return { lk: { naam: String(r.naam || ''), mail: String(r.mail || '') } };
}

/** Een leerling die via MELK-start is aangemeld. */
export async function eisLeerling(event: any): Promise<{ ll?: Leerling; fout?: ReturnType<typeof json> }> {
  const token = header(event, 'x-melk-ll');
  if (!token) return { fout: json(401, { error: 'Niet aangemeld.', opnieuwInloggen: true }) };
  const r = await vraagHart('llWie', token);
  if (!r || !r.ok) return { fout: json(r?.opnieuwInloggen ? 401 : 503, { error: r?.fout || 'Aanmelding niet gelukt.', opnieuwInloggen: !!r?.opnieuwInloggen }) };
  return { ll: { nr: String(r.nr), naam: String(r.naam || r.voornaam || ''), voornaam: String(r.voornaam || ''), klas: String(r.klasnaam || r.klascode || ''), klascode: String(r.klascode || '') } };
}

/** Leerkracht OF leerling (bv. teksten lezen). */
export async function eisIemand(event: any): Promise<{ lk?: Leerkracht; ll?: Leerling; fout?: ReturnType<typeof json> }> {
  if (header(event, 'x-melk-lk')) {
    const lk = await eisBeheerder(event);
    if (lk.lk) return { lk: lk.lk };
    // geen beheerder? dan nog als leerling proberen (bv. een leerkracht die ook meekijkt in leerlingmodus)
    if (!header(event, 'x-melk-ll')) return { fout: lk.fout };
  }
  return eisLeerling(event);
}

/** Alle resultaten: het oude lijstje (key "results") + elk nieuw resultaat als eigen bestandje (res-<nr>-<id>). */
export async function leesAlleResultaten(event: any): Promise<any[]> {
  const oud = ((await echteOpslag('niveaulezer-data').get('results', { type: 'json' })) as any[] | null) || [];
  const nieuwe: any[] = [];
  for (const naam of ['niveaulezer-results', 'niveaulezer-results-test']) {
    if (naam.endsWith('-test') && isProductie(event)) continue;
    const s = echteOpslag(naam);
    const lijst = await s.list({ prefix: 'res-' });
    const items = await Promise.all(lijst.blobs.map(b => s.get(b.key, { type: 'json' }).catch(() => null)));
    items.forEach(i => { if (i) nieuwe.push(i); });
  }
  const ids = new Set(nieuwe.map(r => r.id));
  return [...nieuwe, ...oud.filter(r => !ids.has(r.id))].sort((a, b) => String(b.id).localeCompare(String(a.id)));
}

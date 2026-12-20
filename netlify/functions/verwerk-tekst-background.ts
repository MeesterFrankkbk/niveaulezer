import type { Handler } from '@netlify/functions';
import { eisBeheerder } from '../lib/shared';
import { schrijfTaak, TAAK_ID } from '../lib/taken';
import { verwerkAangeleverdeTekst } from '../lib/ai-verwerk';

/**
 * ACHTERGRONDFUNCTIE (de naam eindigt op -background): Netlify antwoordt meteen met 202 en laat dit tot 15 minuten doorlopen.
 * Het resultaat wordt bewaard onder het taak-nummer en door de Studio opgehaald via /api/ai-taak.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: '' };
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout; // geen toegang: niets doen en geen AI gebruiken
  let body: any = {};
  try { body = JSON.parse(event.body || '{}'); } catch { return { statusCode: 400, body: '' }; }
  const id = String(body.taakId || '');
  if (!TAAK_ID.test(id)) return { statusCode: 400, body: '' };
  const apiKey = process.env.GEMINI_API_KEY;
  const gestart = new Date().toISOString();
  if (!apiKey) { await schrijfTaak(id, { status: 'fout', gestart, httpStatus: 400, fout: 'GEMINI_API_KEY is niet ingesteld in de Netlify-omgevingsvariabelen.' }); return { statusCode: 202, body: '' }; }
  await schrijfTaak(id, { status: 'bezig', gestart });
  try {
    const r = await verwerkAangeleverdeTekst(apiKey, body.rawText, { totaalMs: 330000, perPogingMs: 150000, pogingen: 12 });
    if (r.status === 200) await schrijfTaak(id, { status: 'klaar', gestart, klaar: new Date().toISOString(), resultaat: r.body });
    else await schrijfTaak(id, { status: 'fout', gestart, klaar: new Date().toISOString(), httpStatus: r.status, fout: r.body?.error || 'De AI gaf geen bruikbaar antwoord.' });
  } catch (e: any) {
    console.error('Achtergrondtaak mislukt:', e);
    await schrijfTaak(id, { status: 'fout', gestart, klaar: new Date().toISOString(), httpStatus: 500, fout: String(e?.message || 'Onbekende fout.').slice(0, 300) }).catch(() => {});
  }
  // In sommige omstandigheden (geen achtergrondfunctie beschikbaar) wordt dit antwoord wel getoond: dan krijgt de Studio het resultaat meteen.
  return { statusCode: 202, body: '' };
};

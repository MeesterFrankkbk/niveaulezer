import type { Handler } from '@netlify/functions';
import { eisBeheerder, json } from '../lib/shared';
import { verwerkAangeleverdeTekst } from '../lib/ai-verwerk';

/** Gewone (synchrone) versie: maximaal 30 seconden. De Studio gebruikt bij voorkeur verwerk-tekst-background. */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json(400, { error: 'GEMINI_API_KEY is niet ingesteld in de Netlify-omgevingsvariabelen.' });
  let body: any = {};
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Ongeldige aanvraag.' }); }
  const r = await verwerkAangeleverdeTekst(apiKey, body.rawText);
  return json(r.status, r.body);
};

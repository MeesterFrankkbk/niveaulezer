import type { Handler } from '@netlify/functions';
import { eisLeerling, json, opslag } from '../lib/shared';

/**
 * Eén resultaat toevoegen als eigen bestandje (res-<leerlingnummer>-<id>).
 * Er wordt nooit een lijst overschreven: gelijktijdige leerlingen kunnen elkaars resultaten dus niet meer wissen.
 * Wie het is, komt van het MELK-hart (niet van wat de browser beweert).
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  const toegang = await eisLeerling(event);
  if (toegang.fout) return toegang.fout;
  const ll = toegang.ll!;

  try {
    if ((event.body || '').length > 200_000) return json(413, { error: 'Resultaat te groot.' });
    const { result } = JSON.parse(event.body || '{}');
    if (!result || typeof result !== 'object' || !result.id || !result.storyId) return json(400, { error: 'Geen geldig resultaat.' });
    const id = String(result.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60);
    if (!id) return json(400, { error: 'Geen geldig resultaat.' });

    const schoon = { ...result, id, studentNr: ll.nr, studentName: ll.naam, studentKlas: ll.klas, studentKlascode: ll.klascode };
    const store = opslag(event, 'niveaulezer-results', true);
    const sleutel = `res-${ll.nr}-${id}`;
    if (await store.get(sleutel, { type: 'json' })) return json(200, { success: true, bestond: true });   // nooit dubbel, nooit overschrijven
    await store.setJSON(sleutel, schoon);
    return json(200, { success: true });
  } catch (error: any) {
    console.error('Error add-result:', error);
    return json(500, { error: error.message || 'Fout bij het bewaren van het resultaat.' });
  }
};

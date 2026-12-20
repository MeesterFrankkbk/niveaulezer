import type { Handler } from '@netlify/functions';
import { echteOpslag, eisBeheerder, isProductie, json, TESTMELDING } from '../lib/shared';

/** Beheerder: een resultaat archiveren of verwijderen. Vóór een verwijdering van een oud resultaat wordt het lijstje veiliggesteld. */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;
  if (!isProductie(event)) return json(403, { error: TESTMELDING, testomgeving: true });

  try {
    const { action, id, archived } = JSON.parse(event.body || '{}');
    if (!id || (action !== 'archive' && action !== 'delete')) return json(400, { error: 'Ongeldig verzoek.' });
    const sid = String(id);

    // 1. Nieuw resultaat (eigen bestandje)?
    const nieuw = echteOpslag('niveaulezer-results');
    const sleutel = (await nieuw.list({ prefix: 'res-' })).blobs.map(b => b.key).find(k => k.endsWith(`-${sid}`));
    if (sleutel) {
      if (action === 'archive') {
        const r = (await nieuw.get(sleutel, { type: 'json' })) as any;
        await nieuw.setJSON(sleutel, { ...r, archived: !!archived });
      } else {
        const r = await nieuw.get(sleutel, { type: 'json' });
        await echteOpslag('niveaulezer-data').setJSON(`verwijderd-${Date.now()}-${sleutel}`, r);   // blijft bewaard als vangnet
        await nieuw.delete(sleutel);
      }
      return json(200, { success: true });
    }

    // 2. Oud resultaat (in het lijstje)
    const data = echteOpslag('niveaulezer-data');
    const oud = ((await data.get('results', { type: 'json' })) as any[] | null) || [];
    if (!oud.some(r => r.id === sid)) return json(404, { error: 'Dit resultaat bestaat niet (meer).' });
    const bestaand = ((await data.get('resultsBackups', { type: 'json' })) as any[] | null) || [];
    bestaand.unshift({ timestamp: new Date().toISOString(), count: oud.length, results: oud });
    await data.setJSON('resultsBackups', bestaand.slice(0, 15));
    const nieuwLijst = action === 'archive'
      ? oud.map(r => (r.id === sid ? { ...r, archived: !!archived } : r))
      : oud.filter(r => r.id !== sid);
    await data.setJSON('results', nieuwLijst);
    return json(200, { success: true });
  } catch (error: any) {
    console.error('Error result-admin:', error);
    return json(500, { error: error.message || 'Fout bij het wijzigen van het resultaat.' });
  }
};

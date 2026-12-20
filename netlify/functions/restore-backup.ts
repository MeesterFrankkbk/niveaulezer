import type { Handler } from '@netlify/functions';
import { echteOpslag, eisBeheerder, isProductie, json, TESTMELDING } from '../lib/shared';

export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!isProductie(event)) return json(403, { error: TESTMELDING, testomgeving: true });
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;

  try {
    const { index, dag } = JSON.parse(event.body || '{}');
    const store = echteOpslag('niveaulezer-data');
    let gekozen: any[] | undefined;
    if (typeof dag === 'string' && /^dag-\d{4}-\d{2}-\d{2}$/.test(dag)) {
      gekozen = ((await store.get(dag, { type: 'json' })) as any)?.stories;
    } else if (typeof index === 'number') {
      const backups = ((await store.get('backups', { type: 'json' })) as any[] | null) || [];
      gekozen = backups[index]?.stories;
    } else {
      return json(400, { error: 'Geen back-up gekozen.' });
    }
    if (!Array.isArray(gekozen)) return json(404, { error: 'Deze back-up bestaat niet (meer).' });

    // Herstellen = ook weer een wijziging: de huidige versie wordt eerst veiliggesteld (je kan dus altijd terug).
    const huidig = ((await store.get('stories', { type: 'json' })) as any[] | null) || [];
    if (huidig.length) {
      const lijst = ((await store.get('backups', { type: 'json' })) as any[] | null) || [];
      lijst.unshift({ timestamp: new Date().toISOString(), count: huidig.length, stories: huidig });
      await store.setJSON('backups', lijst.slice(0, 15));
    }
    await store.setJSON('stories', gekozen);
    return json(200, { success: true, stories: gekozen });
  } catch (error: any) {
    console.error('Error restoring backup:', error);
    return json(500, { error: error.message || 'Fout bij het herstellen van de back-up.' });
  }
};

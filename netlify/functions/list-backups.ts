import type { Handler } from '@netlify/functions';
import { echteOpslag, eisBeheerder, json } from '../lib/shared';

export const handler: Handler = async (event) => {
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;
  try {
    const store = echteOpslag('niveaulezer-data');
    const backups = ((await store.get('backups', { type: 'json' })) as any[] | null) || [];
    // Enkel tijdstip + aantal in de lijst; de volledige momentopname wordt pas bij het herstellen opgehaald.
    const summary = backups.map((b, index) => ({ index, timestamp: b.timestamp, count: b.count }));
    const dagKeys = (await store.list({ prefix: 'dag-' })).blobs.map(b => b.key).sort().reverse();
    const dagen = await Promise.all(dagKeys.map(async k => {
      const d = (await store.get(k, { type: 'json' })) as any;
      return { sleutel: k, dag: d?.dag, timestamp: d?.timestamp, count: d?.count };
    }));
    return json(200, { backups: summary, dagen });
  } catch (error: any) {
    console.error('Error listing backups:', error);
    return json(500, { error: error.message || 'Fout bij het ophalen van de back-ups.' });
  }
};

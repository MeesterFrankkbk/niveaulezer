import type { Handler } from '@netlify/functions';
import { echteOpslag, eisBeheerder, isProductie, json, TESTMELDING } from '../lib/shared';

const MAX_BACKUPS = 15;      // laatste 15 ECHTE wijzigingen
const MAX_DAGEN = 45;        // en één momentopname per dag, 45 dagen lang

/**
 * Enkel de TEKSTEN worden hier nog bewaard, en enkel door een beheerder van MELK.
 * Resultaten gaan nooit meer via deze functie (zie add-result): zo kan niets meer overschreven worden.
 * Een back-up komt er enkel bij een echte wijziging, plus één per dag die langer bewaard blijft.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!isProductie(event)) return json(403, { error: TESTMELDING, testomgeving: true });
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;

  try {
    const { stories } = JSON.parse(event.body || '{}');
    if (!Array.isArray(stories)) return json(400, { error: 'Geen teksten ontvangen.' });
    const store = echteOpslag('niveaulezer-data');

    const huidig = ((await store.get('stories', { type: 'json' })) as any[] | null) || [];
    const nieuwJson = JSON.stringify(stories);
    if (JSON.stringify(huidig) === nieuwJson) {
      return json(200, { success: true, ongewijzigd: true, storiesCount: stories.length });
    }

    // 1. Eerst de VORIGE versie veiligstellen (wat er stond vóór deze wijziging), dan pas overschrijven.
    if (huidig.length) {
      try {
        const bestaand = ((await store.get('backups', { type: 'json' })) as any[] | null) || [];
        const lijst = Array.isArray(bestaand) ? bestaand : [];
        lijst.unshift({ timestamp: new Date().toISOString(), count: huidig.length, stories: huidig });
        await store.setJSON('backups', lijst.slice(0, MAX_BACKUPS));

        // Dagmomentopname: de eerste wijziging van de dag bewaart de toestand van VOOR die dag.
        const dag = new Date().toISOString().slice(0, 10);
        const sleutel = `dag-${dag}`;
        if (!(await store.get(sleutel, { type: 'json' }))) {
          await store.setJSON(sleutel, { dag, timestamp: new Date().toISOString(), count: huidig.length, stories: huidig });
          const alle = (await store.list({ prefix: 'dag-' })).blobs.map(b => b.key).sort();
          for (const oud of alle.slice(0, Math.max(0, alle.length - MAX_DAGEN))) await store.delete(oud);
        }
      } catch (e) {
        // Lukt de back-up niet, dan bewaren we NIET (liever een melding dan een wijziging zonder vangnet).
        console.error('Back-up mislukt, wijziging niet bewaard:', e);
        return json(500, { error: 'De back-up lukte niet, daarom is er niets gewijzigd. Probeer het opnieuw.' });
      }
    }

    await store.setJSON('stories', stories);
    return json(200, { success: true, storiesCount: stories.length });
  } catch (error: any) {
    console.error('Error saving library:', error);
    return json(500, { error: error.message || 'Fout bij het opslaan van de bibliotheek.' });
  }
};

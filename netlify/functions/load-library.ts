import type { Handler } from '@netlify/functions';
import { echteOpslag, eisIemand, isProductie, json, leesAlleResultaten, opslag } from '../lib/shared';

/**
 * Teksten voor iedereen die aangemeld is. Resultaten: een leerling krijgt enkel zijn eigen resultaten,
 * een beheerder krijgt alles. Zonder aanmelding krijg je niets.
 */
export const handler: Handler = async (event) => {
  try {
    const toegang = await eisIemand(event);
    if (toegang.fout) return toegang.fout;

    let stories = await echteOpslag('niveaulezer-data').get('stories', { type: 'json' }) as any[] | null;
    // Concepten zijn enkel voor beheerders: een leerling krijgt ze nooit te zien (ook niet via het netwerk).
    if (Array.isArray(stories) && !toegang.lk) stories = stories.filter((s: any) => s?.status !== 'concept');
    let results: any[] | null = null;
    if (toegang.lk) {
      results = await leesAlleResultaten(event);
    } else if (toegang.ll) {
      const nr = toegang.ll.nr;
      const eigen: any[] = [];
      const namen = isProductie(event) ? ['niveaulezer-results'] : ['niveaulezer-results', 'niveaulezer-results-test'];
      for (const naam of namen) {
        const s = echteOpslag(naam);
        const lijst = await s.list({ prefix: `res-${nr}-` });
        const items = await Promise.all(lijst.blobs.map(b => s.get(b.key, { type: 'json' }).catch(() => null)));
        items.forEach(i => { if (i) eigen.push(i); });
      }
      results = eigen.sort((a, b) => String(b.id).localeCompare(String(a.id)));
    }
    void opslag;
    return json(200, { stories: stories || null, results, productie: isProductie(event) });
  } catch (error: any) {
    console.error('Error loading library:', error);
    return json(500, { error: error.message || 'Fout bij het laden van de bibliotheek.' });
  }
};

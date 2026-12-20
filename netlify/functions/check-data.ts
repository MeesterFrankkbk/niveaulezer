import type { Handler } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { eisBeheerder, isProductie, leesAlleResultaten } from '../lib/shared';

/**
 * ALLEEN LEZEN. Deze functie schrijft, wijzigt of verwijdert niets.
 * Ze controleert of alles wat de teksten en resultaten nodig hebben ook echt in de opslag staat,
 * en hoe de automatische back-ups eruitzien.
 */
export const handler: Handler = async (event) => {
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;
  try {
    const opts = { siteID: process.env.SITE_ID, token: process.env.NETLIFY_BLOBS_TOKEN };
    const data = getStore({ name: 'niveaulezer-data', ...opts });
    const images = getStore({ name: 'story-images', ...opts });
    const recordings = getStore({ name: 'student-recordings', ...opts });

    const stories = ((await data.get('stories', { type: 'json' })) as any[] | null) || [];
    const results = await leesAlleResultaten(event);   // oude lijst + nieuwe losse resultaten
    const storyBackups = ((await data.get('backups', { type: 'json' })) as any[] | null) || [];
    const resultBackups = ((await data.get('resultsBackups', { type: 'json' })) as any[] | null) || [];

    // Afbeeldingen: welke worden gebruikt in de teksten, en bestaan ze?
    const imgRegex = /\/api\/get-image\?id=([A-Za-z0-9_-]+)/g;
    const usedImages = new Set<string>();
    const perStoryMissing: { title: string; id: string }[] = [];
    const storedImageKeys = new Set<string>((await images.list()).blobs.map((b: any) => b.key));
    stories.forEach((s: any) => {
      const tekst = `${s.content || ''}\n${s.image || ''}`;
      let m: RegExpExecArray | null;
      imgRegex.lastIndex = 0;
      while ((m = imgRegex.exec(tekst))) {
        usedImages.add(m[1]);
        if (!storedImageKeys.has(m[1])) perStoryMissing.push({ title: String(s.title), id: m[1] });
      }
    });
    const unusedImages = [...storedImageKeys].filter(k => !usedImages.has(k));

    // Opnames: bestaan de opnames waar resultaten naar verwijzen?
    const storedRecordingKeys = new Set<string>((await recordings.list()).blobs.map((b: any) => b.key));
    // In de testversie staan opnames in aparte test-opslag (het slot): die tellen hier ook mee, zodat een testopname niet als "ontbrekend" verschijnt.
    if (!isProductie(event)) {
      const test = getStore({ name: 'student-recordings-test', ...opts });
      (await test.list()).blobs.forEach((b: any) => storedRecordingKeys.add(b.key));
    }
    const recRegex = /\/api\/get-audio\?id=([A-Za-z0-9_-]+)/;
    let resultsWithRecording = 0;
    const missingRecordings: { student: string; id: string }[] = [];
    results.forEach((r: any) => {
      const m = recRegex.exec(String(r.audioBlobUrl || ''));
      if (!m) return;
      resultsWithRecording++;
      if (!storedRecordingKeys.has(m[1])) missingRecordings.push({ student: String(r.studentName), id: m[1] });
    });

    // Back-ups: hoeveel verschillende versies zitten er echt in?
    const distinct = (list: any[], key: 'stories' | 'results') =>
      new Set(list.map(b => JSON.stringify(b[key] || []))).size;

    return {
      statusCode: 200,
      body: JSON.stringify({
        gelezenOp: new Date().toISOString(),
        teksten: {
          aantal: stories.length,
          vragen: stories.reduce((n, s) => n + (Array.isArray(s.questions) ? s.questions.length : 0), 0),
          zonderVragen: stories.filter(s => !Array.isArray(s.questions) || !s.questions.length).map(s => String(s.title)),
          zonderMoeilijkeWoorden: stories.filter(s => !Array.isArray(s.difficultWords) || !s.difficultWords.length).map(s => String(s.title))
        },
        afbeeldingen: {
          inOpslag: storedImageKeys.size,
          gebruiktInTeksten: usedImages.size,
          ontbreken: perStoryMissing,
          nietGebruikt: unusedImages.length
        },
        opnames: {
          inOpslag: storedRecordingKeys.size,
          resultatenMetOpname: resultsWithRecording,
          ontbreken: missingRecordings
        },
        resultaten: { aantal: results.length },
        backups: {
          teksten: storyBackups.map(b => ({ tijdstip: b.timestamp, aantal: b.count })),
          verschillendeVersiesTeksten: distinct(storyBackups, 'stories'),
          resultaten: resultBackups.map(b => ({ tijdstip: b.timestamp, aantal: b.count })),
          verschillendeVersiesResultaten: distinct(resultBackups, 'results')
        }
      })
    };
  } catch (error: any) {
    console.error('Error in check-data:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message || 'Fout bij de controle.' }) };
  }
};

import type { Handler } from '@netlify/functions';
import { eisBeheerder, json } from '../lib/shared';
import { Type } from '@google/genai';
import { aiFout, nettePunten, vraagAI, VRAAG_SCHEMA, WOORD_SCHEMA } from '../lib/ai';
import { bijsturing, opdrachtNieuweTeksten } from '../lib/opdrachten';
import { calculateAviLevel } from '../../src/utils/aviCalculator';

// Een tekst wordt pas bijgestuurd als ze 3 of meer stappen (op de lijst Start, M3, E3, M4, E4, ...) naast het gewenste niveau ligt:
// de leesindex is onder M5 richtinggevend en elke bijsturing kost een deel van het gratis dagquotum.
const DREMPEL_BIJSTUREN = 3;
const NIVEAUS = ['AVI Start', 'M3', 'E3', 'M4', 'E4', 'M5', 'E5', 'M6', 'E6', 'M7', 'E7', 'Plus'];

/**
 * Maakt 1 tot 3 nieuwe teksten (concepten) in één aanvraag. Het niveau wordt NIET door de AI beoordeeld maar
 * door de leesindex van de app gemeten; ligt een tekst 3 of meer stappen ernaast, dan krijgt de AI één keer
 * de kans om bij te sturen. Wat dan nog afwijkt, komt met een melding terug zodat de leerkracht beslist.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json(400, { error: 'GEMINI_API_KEY is niet ingesteld in de Netlify-omgevingsvariabelen.' });

  try {
    const body = JSON.parse(event.body || '{}');
    const level = NIVEAUS.includes(body.level) ? body.level : 'M4';
    const theme = String(body.theme || 'Avontuur en vriendschap').slice(0, 200);
    const extra = String(body.extraPrompt || '').slice(0, 600);
    const aantal = Math.max(1, Math.min(3, Number(body.count) || 1));

    const schema = {
      type: Type.OBJECT,
      properties: {
        stories: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              content: { type: Type.STRING },
              labels: { type: Type.ARRAY, items: { type: Type.STRING } },
              difficultWords: { type: Type.ARRAY, items: WOORD_SCHEMA(Type) },
              questions: { type: Type.ARRAY, items: VRAAG_SCHEMA(Type) }
            },
            required: ['title', 'content', 'difficultWords', 'questions']
          }
        }
      },
      required: ['stories']
    };

    const maak = async (n: number, extraTekst = '') => {
      const raw = await vraagAI(apiKey, opdrachtNieuweTeksten(level, theme, extra, n) + extraTekst, schema);
      return (Array.isArray(raw?.stories) ? raw.stories : []).filter((s: any) => s && String(s.content || '').trim());
    };
    const afstand = (tekst: string) => {
      const m = calculateAviLevel(tekst);
      return { gemeten: m.level, verschil: Math.abs(NIVEAUS.indexOf(m.level) - NIVEAUS.indexOf(level)), zinslengte: m.avgSentenceLength };
    };

    let stories = (await maak(aantal)).slice(0, aantal);
    const resultaat: any[] = [];
    for (const s of stories) {
      let cur = s;
      let meting = afstand(String(cur.content));
      let bijgestuurd = false;
      if (meting.verschil >= DREMPEL_BIJSTUREN) {
        const nieuw = await maak(1, bijsturing(level, meting.gemeten, meting.zinslengte)).catch(() => []);
        if (nieuw[0]) {
          const m2 = afstand(String(nieuw[0].content));
          if (m2.verschil < meting.verschil) { cur = nieuw[0]; meting = m2; }
          bijgestuurd = true;
        }
      }
      const { woorden, vragen } = nettePunten(cur);
      resultaat.push({
        title: String(cur.title || '').trim().replace(/\.\s*$/, ''),
        content: String(cur.content).trim(),
        labels: (Array.isArray(cur.labels) ? cur.labels : []).map((l: any) => String(l).trim()).filter(Boolean).slice(0, 2),
        difficultWords: woorden,
        questions: vragen,
        gemeten: meting.gemeten,
        niveauVerschil: meting.verschil,
        bijgestuurd
      });
    }
    if (!resultaat.length) return json(502, { error: 'De AI gaf geen bruikbare tekst terug. Probeer het opnieuw.' });
    // 'data' blijft de eerste tekst (oude vorm), 'stories' bevat ze allemaal.
    return json(200, { success: true, data: resultaat[0], stories: resultaat });
  } catch (error: any) {
    console.error('Error generating story:', error);
    const f = aiFout(error, 'Fout bij het genereren van het verhaal.');
    return json(f.status, { error: f.melding });
  }
};

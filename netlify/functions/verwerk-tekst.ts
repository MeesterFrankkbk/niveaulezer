import type { Handler } from '@netlify/functions';
import { eisBeheerder, json } from '../lib/shared';
import { Type } from '@google/genai';
import { aiFout, nettePunten, vraagAI, VRAAG_SCHEMA, WOORD_SCHEMA } from '../lib/ai';
import { opdrachtVerwerkTekst } from '../lib/opdrachten';

const kaal = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');

/**
 * Zet een (mogelijk rommelige) aanlevering om in titel, tekst, woorden en vragen.
 * De leestekst mag NIET veranderen: dat wordt hier gecontroleerd. Alles wat aangevuld of onzeker is, komt in `opmerkingen`.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return json(400, { error: 'GEMINI_API_KEY is niet ingesteld in de Netlify-omgevingsvariabelen.' });

  try {
    const { rawText } = JSON.parse(event.body || '{}');
    const ruw = String(rawText || '').trim();
    if (ruw.length < 40) return json(400, { error: 'Plak eerst de aangeleverde tekst (titel, tekst, woorden en vragen).' });

    const schema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        level: { type: Type.STRING },
        content: { type: Type.STRING },
        difficultWords: { type: Type.ARRAY, items: WOORD_SCHEMA(Type) },
        questions: { type: Type.ARRAY, items: VRAAG_SCHEMA(Type) }
      },
      required: ['title', 'content', 'difficultWords', 'questions']
    };
    const raw = await vraagAI(apiKey, opdrachtVerwerkTekst(ruw), schema);
    const content = String(raw?.content || '').trim();
    if (!content) return json(502, { error: 'De AI vond geen leestekst in wat je plakte. Controleer of de tekst erbij staat.' });

    const { woorden, vragen } = nettePunten(raw);
    const opmerkingen: string[] = [];

    // 1. Is de leestekst echt ongewijzigd overgenomen?
    const tekstOngewijzigd = kaal(ruw).includes(kaal(content));
    if (!tekstOngewijzigd) opmerkingen.push('De AI heeft de leestekst lichtjes aangepast. Vergelijk met je origineel voor je goedkeurt.');

    // 2. Wat is aangevuld of onzeker?
    const aangevuldeWoorden = woorden.filter((w: any) => w.bron === 'aangevuld').map((w: any) => w.word);
    if (aangevuldeWoorden.length) opmerkingen.push(`Moeilijke woorden aangevuld door de AI: ${aangevuldeWoorden.join(', ')}.`);
    const aangevuldeVragen = vragen.map((q: any, i: number) => q.bron === 'aangevuld' ? i + 1 : 0).filter(Boolean);
    if (aangevuldeVragen.length) opmerkingen.push(`Vragen aangevuld door de AI: vraag ${aangevuldeVragen.join(', ')}. Lees ze na.`);
    vragen.forEach((q: any, i: number) => {
      if (q.zeker === false && q.bron !== 'aangevuld') opmerkingen.push(`Vraag ${i + 1}: het juiste antwoord was niet aangeduid. De AI koos "${q.options[q.correctIndex] ?? '?'}". Controleer dat.`);
    });

    return json(200, {
      success: true,
      data: {
        title: String(raw?.title || '').trim().replace(/\.\s*$/, ''),
        level: raw?.level ? String(raw.level) : undefined,
        content,
        difficultWords: woorden.map(({ bron, ...rest }: any) => rest),
        questions: vragen.map(({ bron, zeker, ...rest }: any) => rest),
        tekstOngewijzigd,
        opmerkingen
      }
    });
  } catch (error: any) {
    console.error('Error verwerk-tekst:', error);
    const f = aiFout(error, 'Fout bij het verwerken van de tekst.');
    return json(f.status, { error: f.melding });
  }
};

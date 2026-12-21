import { Type } from '@google/genai';
import { aiFout, nettePunten, vraagAI, VRAAG_SCHEMA, WOORD_SCHEMA, AIOpties } from './ai';
import { opdrachtVerwerkTekst } from './opdrachten';
import type { AIAntwoord } from './ai-werk';

const kaal = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');

/** Zet een (mogelijk rommelige) aanlevering om in titel, tekst, woorden en vragen. De leestekst mag NIET veranderen: dat wordt gecontroleerd. */
export async function verwerkAangeleverdeTekst(apiKey: string, rawText: any, opties: AIOpties = {}): Promise<AIAntwoord> {
  try {
    const ruw = String(rawText || '').trim();
    if (ruw.length < 40) return { status: 400, body: { error: 'Plak eerst de aangeleverde tekst (titel, tekst, woorden en vragen).' } };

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
    const raw = await vraagAI(apiKey, opdrachtVerwerkTekst(ruw), schema, opties);
    const content = String(raw?.content || '').trim();
    if (!content) return { status: 502, body: { error: 'De AI vond geen leestekst in wat je plakte. Controleer of de tekst erbij staat.' } };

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

    return { status: 200, body: {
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
    } };
  } catch (error: any) {
    console.error('Error verwerk-tekst:', error);
    const f = aiFout(error, 'Fout bij het verwerken van de tekst.');
    return { status: f.status, body: { error: f.melding } };
  }
}

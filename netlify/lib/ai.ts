import { GoogleGenAI } from '@google/genai';

export const MODEL = 'gemini-3.6-flash';

export async function vraagAI(apiKey: string, prompt: string, schema: any): Promise<any> {
  const ai = new GoogleGenAI({ apiKey });
  // Weinig 'nadenken' (sneller) en een eigen tijdslimiet: Netlify breekt zelf af na 30 seconden.
  const aanvraag = (denken = true) => ai.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: schema,
      ...(denken ? { thinkingConfig: { thinkingLevel: 'LOW' as any } } : {}),
      httpOptions: { timeout: 22000 }
    }
  });
  let response;
  try {
    response = await aanvraag();
  } catch (e: any) {
    if (status400Denken(e)) {
      response = await aanvraag(false); // het model kent de instelling niet: zonder proberen
    } else if (overbelast(e)) {
      // Tijdelijke drukte bij Google (503): één keer automatisch opnieuw proberen.
      await new Promise(r => setTimeout(r, 1500));
      response = await aanvraag();
    } else throw e;
  }
  return JSON.parse(response.text || '{}');
}

const status400Denken = (e: any) => (e?.status === 400 || e?.code === 400) && /thinking/i.test(e?.message || '');
const teTraag = (e: any) => /abort|timeout|timed out|deadline/i.test(`${e?.name || ''} ${e?.message || ''}`);
const overbelast = (error: any) => error?.status === 503 || error?.code === 503 || /UNAVAILABLE|high demand|overloaded/i.test(error?.message || '');

export function aiFout(error: any, standaard: string): { status: number; melding: string } {
  const quota = error?.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(error?.message || '');
  if (!quota && teTraag(error)) {
    return { status: 504, melding: 'De AI-dienst van Google antwoordde niet op tijd. Dat is meestal tijdelijke drukte. Je tekst is niet verloren. Wacht even en probeer opnieuw, eventueel met een kortere tekst.' };
  }
  if (!quota && overbelast(error)) {
    return { status: 503, melding: 'De AI-dienst van Google is nu even overbelast (dat gebeurt soms). Er is niets mis met je tekst of met de app. Wacht een minuutje en klik opnieuw.' };
  }
  return {
    status: quota ? 429 : 500,
    melding: quota
      ? 'De gratis dagelijkse limiet van de AI-dienst is bereikt. Probeer het morgen opnieuw, of schakel in Google AI Studio over naar het betaalde niveau voor meer ruimte.'
      : (error?.message || standaard)
  };
}

/** Maakt van AI-uitvoer nette woorden en vragen (vaste vorm, nooit crash op ontbrekende velden). */
export function nettePunten(raw: any) {
  const woorden = (Array.isArray(raw?.difficultWords) ? raw.difficultWords : [])
    .filter((w: any) => w && String(w.word || '').trim())
    .map((w: any) => ({
      word: String(w.word).trim(),
      definition: String(w.definition || '').trim(),
      example: w.example ? String(w.example).trim() : undefined,
      emoji: w.emoji ? String(w.emoji).trim() : '📖',
      syllableSplit: w.syllableSplit ? String(w.syllableSplit).trim() : undefined,
      bron: w.bron === 'aangevuld' ? 'aangevuld' : 'aangeleverd'
    }));
  const vragen = (Array.isArray(raw?.questions) ? raw.questions : [])
    .filter((q: any) => q && String(q.question || '').trim())
    .map((q: any, i: number) => ({
      id: `q-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      question: String(q.question).trim(),
      options: (Array.isArray(q.options) ? q.options : []).map((o: any) => String(o).trim()),
      correctIndex: Number.isInteger(q.correctIndex) ? q.correctIndex : -1,
      explanation: String(q.explanation || '').trim(),
      type: q.type === 'vocabulary' ? 'vocabulary' : 'comprehension',
      bron: q.bron === 'aangevuld' ? 'aangevuld' : 'aangeleverd',
      zeker: q.zeker === false ? false : true
    }));
  return { woorden, vragen };
}

export const WOORD_SCHEMA = (Type: any) => ({
  type: Type.OBJECT,
  properties: {
    word: { type: Type.STRING },
    definition: { type: Type.STRING },
    example: { type: Type.STRING },
    emoji: { type: Type.STRING },
    syllableSplit: { type: Type.STRING },
    bron: { type: Type.STRING }
  },
  required: ['word', 'definition']
});

export const VRAAG_SCHEMA = (Type: any) => ({
  type: Type.OBJECT,
  properties: {
    question: { type: Type.STRING },
    options: { type: Type.ARRAY, items: { type: Type.STRING } },
    correctIndex: { type: Type.INTEGER },
    explanation: { type: Type.STRING },
    type: { type: Type.STRING },
    bron: { type: Type.STRING },
    zeker: { type: Type.BOOLEAN }
  },
  required: ['question', 'options', 'correctIndex', 'explanation']
});

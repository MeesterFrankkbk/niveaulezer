import { GoogleGenAI } from '@google/genai';

export const MODEL = 'gemini-3.6-flash';

/** Modellen in volgorde van voorkeur. Bij drukte (503), traagheid of een onbekend model probeert de app het volgende. */
const MODELLEN = [MODEL, 'gemini-flash-latest', 'gemini-3.7-flash'];
const TOTAAL_MS = 28000; // Netlify breekt zelf af na 30 seconden
const PER_POGING_MS = 26000; // een verhaal schrijven duurt makkelijk 15-25 s: één poging mag de hele tijd gebruiken
const MIN_POGING_MS = 10000; // Google weigert een kortere tijdslimiet (fout 400)

export interface AIOpties { totaalMs?: number; perPogingMs?: number; pogingen?: number }

export async function vraagAI(apiKey: string, prompt: string, schema: any, opties: AIOpties = {}): Promise<any> {
  const TOTAAL = opties.totaalMs ?? TOTAAL_MS;
  const PER_POGING = opties.perPogingMs ?? PER_POGING_MS;
  const ai = new GoogleGenAI({ apiKey });
  const start = Date.now();
  let laatsteFout: any = null;
  const MAX = opties.pogingen ?? 4;
  const uitgeput = new Set<string>(); // modellen waarvan het dagquotum op is (elk model heeft een eigen quotum)
  let quotaFout: any = null;
  for (let i = 0; i < MAX; i++) {
    const model = MODELLEN[i % MODELLEN.length];
    if (uitgeput.has(model)) { if (uitgeput.size >= MODELLEN.length) break; continue; }
    // Na een volledige ronde langs alle modellen even wachten (enkel in de achtergrond, waar tijd genoeg is)
    if (i > 0 && i % MODELLEN.length === 0 && MAX > 4) await new Promise(r => setTimeout(r, Math.min(45000, 15000 * (i / MODELLEN.length))));
    const rest = TOTAAL - (Date.now() - start);
    if (rest < MIN_POGING_MS + 2000) break;
    const timeout = Math.max(MIN_POGING_MS, Math.min(PER_POGING, rest - 2000));
    const poging = (denken: boolean) => ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: schema,
        ...(denken ? { thinkingConfig: { thinkingLevel: 'LOW' as any } } : {}),
        httpOptions: { timeout }
      }
    });
    try {
      let response;
      try { response = await poging(true); }
      catch (e: any) {
        // Het model weigert de aanvraag (400)? Eerst zonder 'denken'-instelling proberen.
        if (e?.status === 400 || e?.code === 400) { console.warn(`[AI] ${model}: 400, opnieuw zonder denk-instelling:`, String(e?.message || '').slice(0, 300)); response = await poging(false); }
        else throw e;
      }
      return JSON.parse(response.text || '{}');
    } catch (e: any) {
      laatsteFout = e;
      console.warn(`[AI] ${model} mislukt na ${Date.now() - start} ms:`, e?.status || e?.code || '', String(e?.message || '').slice(0, 300));
      const quota = e?.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(e?.message || '');
      const volgende = overbelast(e) || teTraag(e) || [400, 404, 500].includes(e?.status) || [400, 404, 500].includes(e?.code);
      if (quota) { uitgeput.add(model); quotaFout = e; if (uitgeput.size >= MODELLEN.length) throw quotaFout; continue; }
      if (!volgende) throw e; // andere fouten: meteen melden
    }
  }
  throw (uitgeput.size >= MODELLEN.length ? quotaFout : null) || laatsteFout || new Error('De AI antwoordde niet.');
}

const status400Denken = (e: any) => (e?.status === 400 || e?.code === 400) && /thinking/i.test(e?.message || '');
const teTraag = (e: any) => /abort|timeout|timed out|deadline/i.test(`${e?.name || ''} ${e?.message || ''}`);
const overbelast = (e: any) => e?.status === 503 || e?.code === 503 || /UNAVAILABLE|high demand|overloaded/i.test(e?.message || '');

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

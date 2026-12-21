import type { AviLevel } from '../types';
import { AVI_VOLGORDE } from './aviCalculator';

/**
 * Referentiecijfers van de officiële Cito AVI-teksten (AVI-groeiboek, 2 gevalideerde teksten per niveau, M3 tot Plus).
 * Het zijn enkel GETALLEN (gemiddelden van tekst A en B) - de teksten zelf zitten nergens in de app.
 * Wordt enkel getoond als extra info in de Niveau-hulp; het beïnvloedt geen niveau, label, AI-opdracht of controle.
 * wpm = beheersingsgrens van Cito omgerekend naar woorden per minuut (tekstlengte / tijdslimiet voor beheersing).
 */
export const CITO_REFERENTIE: Partial<Record<AviLevel, { zinslengte: number; lettergrepen: number; woorden: number; wpm: number }>> = {
  M3: { zinslengte: 5.7, lettergrepen: 1.02, woorden: 99, wpm: 45 },
  E3: { zinslengte: 4.3, lettergrepen: 1.09, woorden: 108, wpm: 54 },
  M4: { zinslengte: 5.4, lettergrepen: 1.21, woorden: 121, wpm: 69 },
  E4: { zinslengte: 8.1, lettergrepen: 1.31, woorden: 164, wpm: 75 },
  M5: { zinslengte: 7.1, lettergrepen: 1.41, woorden: 171, wpm: 83 },
  E5: { zinslengte: 10.3, lettergrepen: 1.48, woorden: 165, wpm: 85 },
  M6: { zinslengte: 8.9, lettergrepen: 1.45, woorden: 168, wpm: 96 },
  E6: { zinslengte: 9.1, lettergrepen: 1.5, woorden: 172, wpm: 111 },
  M7: { zinslengte: 10.2, lettergrepen: 1.58, woorden: 213, wpm: 112 },
  E7: { zinslengte: 10.3, lettergrepen: 1.6, woorden: 214, wpm: 112 },
  Plus: { zinslengte: 12.4, lettergrepen: 1.66, woorden: 223, wpm: 118 }
};

/** Vastgelegd op de 22 Cito-teksten (21/12/2026): niveau-index (AVI Start = 0 ... Plus = 11) = a + b x leesindex. Samenhang -0,95; 19 van 22 binnen één stap. */
const CITO_FIT = { a: 20.41, b: -0.1667 };

export interface CitoVergelijking {
  niveau: AviLevel | 'M3 of lager';
  bereik: [AviLevel, AviLevel];
  /** Hoeveel stappen hoger (+) of lager (-) dan het gekozen niveau. */
  verschil: number;
  referentie?: { zinslengte: number; lettergrepen: number; woorden: number; wpm: number };
}

export function citoVergelijking(leesindex: number, gekozen: AviLevel): CitoVergelijking {
  const g = Math.max(0, Math.min(11, CITO_FIT.a + CITO_FIT.b * leesindex));
  const idx = Math.round(g);
  const veilig = Math.max(1, idx); // Cito heeft geen AVI Start-teksten
  const niveau = AVI_VOLGORDE[veilig];
  const bereik: [AviLevel, AviLevel] = [AVI_VOLGORDE[Math.max(1, veilig - 1)], AVI_VOLGORDE[Math.min(11, veilig + 1)]];
  const gi = AVI_VOLGORDE.indexOf(gekozen);
  return { niveau: idx <= 1 ? 'M3 of lager' : niveau, bereik, verschil: idx - gi, referentie: CITO_REFERENTIE[niveau] };
}

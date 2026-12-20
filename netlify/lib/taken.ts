import { echteOpslag } from './shared';

/** Resultaten van AI-opdrachten die op de achtergrond draaien. De Studio haalt ze op met een eigen taak-nummer. */
export const TAAK_ID = /^[a-zA-Z0-9-]{16,64}$/;
const opslag = () => echteOpslag('niveaulezer-ai-taken');

export type Taak = { status: 'bezig' | 'klaar' | 'fout'; gestart: string; klaar?: string; httpStatus?: number; resultaat?: any; fout?: string };

export const schrijfTaak = (id: string, taak: Taak) => opslag().setJSON(`taak-${id}`, taak);
export const leesTaak = async (id: string): Promise<Taak | null> => (await opslag().get(`taak-${id}`, { type: 'json' })) as Taak | null;

import type { Handler } from '@netlify/functions';
import { eisBeheerder, json } from '../lib/shared';
import { leesTaak, TAAK_ID } from '../lib/taken';

/** De Studio vraagt hier telkens of een achtergrondopdracht klaar is. */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  const toegang = await eisBeheerder(event);
  if (toegang.fout) return toegang.fout;
  const id = String(event.queryStringParameters?.id || '');
  if (!TAAK_ID.test(id)) return json(400, { error: 'Ongeldig taak-nummer.' });
  const taak = await leesTaak(id);
  if (!taak) return json(200, { status: 'onbekend' });
  return json(200, taak);
};

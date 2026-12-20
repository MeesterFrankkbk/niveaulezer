/**
 * De opdrachten (prompts) die naar de AI gaan, op één plaats.
 * Didactiek, toon en woordgebruik staan hier vast; wijzigen enkel in overleg met de leerkracht.
 */

export const LENGTE_PER_NIVEAU: Record<string, string> = {
  'AVI Start': 'ongeveer 50 tot 70 woorden',
  'M3': 'ongeveer 80 tot 150 woorden',
  'E3': 'ongeveer 120 tot 220 woorden',
  'M4': 'ongeveer 150 tot 250 woorden',
  'E4': 'ongeveer 150 tot 260 woorden',
  'M5': 'ongeveer 220 tot 320 woorden',
  'E5': 'ongeveer 280 tot 380 woorden',
  'M6': 'ongeveer 350 tot 500 woorden',
  'E6': 'ongeveer 400 tot 550 woorden',
  'M7': 'ongeveer 450 tot 600 woorden',
  'E7': 'ongeveer 450 tot 650 woorden',
  'Plus': 'ongeveer 450 tot 650 woorden',
};

export const NIVEAU_RICHTLIJNEN = `Richtlijnen per AVI-niveau:
- AVI Start en M3: zeer korte zinnen (3 tot 5 woorden), vooral korte, klankzuivere woorden, veel herhaling.
- E3 en M4: zinnen van 6 tot 8 woorden, bekende samengestelde woorden.
- E4 en M5: zinnen van 8 tot 12 woorden, rijkere beschrijvingen, enkele langere woorden.
- E5 en M6: gevarieerde zinsbouw met bijzinnen, levendige dialogen en humor.
- E6, E7 en Plus: uitdagende woordenschat, een diepere verhaallijn, langere zinnen.`;

export const STIJLREGELS = `Je schrijft leesteksten voor kinderen van een Vlaamse basisschool (6 tot 12 jaar). De teksten worden eerst gebruikt om technisch lezen te oefenen (hardop lezen) en daarna voor begrijpend lezen met vragen. Veel kinderen hebben thuis een andere moedertaal dan het Nederlands.

Regels voor de tekst:
- Schrijf standaardnederlands zoals het in Vlaanderen op school gebruikt wordt (juf, meester, boekentas, vieruurtje). Geen dialect en geen typisch Nederlandse uitdrukkingen.
- De tekst moet vlot hardop leesbaar zijn: natuurlijk zinsritme, geen moeilijke eigennamen of vreemde woorden die het technisch lezen storen.
- Gebruik gevarieerde, hedendaagse voornamen (bijvoorbeeld Amir, Fien, Lena, Noah, Yasmine, Milan, Sara). Geen bestaande personen, merken of echte schoolnamen.
- Geen geweld, niets angstaanjagends, geen kwetsende stereotypen en geen reclame. Een positieve of vriendelijk spannende toon, bij voorkeur met een klein onverwacht of grappig element.
- Gebruik geen zeldzame of moeilijke woorden die niet bij het niveau passen. Elk woord dat een kind van dit niveau waarschijnlijk niet kent, moet in de lijst met moeilijke woorden staan.
- Een duidelijke opbouw: een begin, een gebeurtenis of probleem, en een einde.
- Alinea's worden gescheiden door een lege regel. Geen opsommingen en geen titel in de tekst zelf.`;

/** Aantallen per niveau (voorstel 20/12/2026, op basis van de bibliotheek en Franks wensen: meer vragen bij hogere niveaus, woorden beperkt). */
const AANTALLEN: Record<string, { vragen: [number, number]; woorden: [number, number] }> = {
  'AVI Start': { vragen: [5, 6], woorden: [2, 3] },
  'M3': { vragen: [5, 6], woorden: [2, 3] },
  'E3': { vragen: [5, 6], woorden: [3, 4] },
  'M4': { vragen: [6, 8], woorden: [3, 4] },
  'E4': { vragen: [6, 8], woorden: [4, 5] },
  'M5': { vragen: [8, 10], woorden: [4, 5] },
  'E5': { vragen: [8, 10], woorden: [5, 6] },
  'M6': { vragen: [10, 12], woorden: [5, 6] },
  'E6': { vragen: [10, 12], woorden: [6, 7] },
  'M7': { vragen: [10, 12], woorden: [6, 8] },
  'E7': { vragen: [10, 12], woorden: [6, 8] },
  'Plus': { vragen: [10, 12], woorden: [6, 8] }
};
export const aantallenVoor = (level: string) => AANTALLEN[level] || AANTALLEN['M4'];

export const WOORDENREGELS = `Moeilijke woorden:
- Kies woorden die LETTERLIJK in de tekst staan, precies zoals ze er staan.
- Kies ze niet naar lengte, maar naar wat een leerling van 8 tot 10 jaar waarschijnlijk niet kent (bijvoorbeeld zeldzame woorden, uitdrukkingen of klanknabootsingen zoals geritsel of pluizig).
- Geef een kindvriendelijke uitleg van hoogstens 12 woorden, zonder het woord zelf te herhalen.
- Geef een nieuwe voorbeeldzin (niet uit de tekst), een passende emoji, en de lettergrepen met een middenpunt (bijvoorbeeld won·der·baar·lijk).`;

export const VRAGENREGELS = `Meerkeuzevragen:
- Elke vraag gaat over DEZE tekst en is te beantwoorden met wat er in de tekst staat.
- Zorg voor een mix: een letterlijke vraag (staat in de tekst), een begripsvraag (iets verbinden of afleiden), een vraag over een woord of uitdrukking, en een vraag over gevoel of mening.
- Precies 4 antwoordopties met precies één juist antwoord. De foute opties zijn aannemelijk maar volgens de tekst duidelijk fout, en ongeveer even lang als het juiste antwoord.
- Geen opties als "alle bovenstaande" of "geen van deze".
- Verspreid de plaats van het juiste antwoord over de vragen (niet steeds dezelfde plaats).
- De uitleg is één vriendelijke zin die verwijst naar de tekst.`;

export function opdrachtNieuweTeksten(level: string, theme: string, extra: string, aantal: number): string {
  const a = aantallenVoor(level);
  return `${STIJLREGELS}

Schrijf ${aantal} verschillende teksten op AVI-niveau "${level}", elk ${LENGTE_PER_NIVEAU[level] || 'van passende lengte'}.
Thema: "${theme}". ${aantal > 1 ? 'Geef elke tekst een ander verhaal, andere personages en een andere plaats.' : ''}
${extra ? `Extra wensen van de leerkracht: "${extra}"` : ''}

${NIVEAU_RICHTLIJNEN}

Geef voor elke tekst:
1. Een pakkende titel (zonder punt op het einde).
2. De tekst.
3. 1 tot 2 thema-labels (één of twee woorden elk, bijvoorbeeld "Dieren" of "Ruimte").
4. ${a.woorden[0]} tot ${a.woorden[1]} moeilijke woorden (niet meer: te veel moeilijke woorden verpest het leesplezier).
5. ${a.vragen[0]} tot ${a.vragen[1]} meerkeuzevragen.

${WOORDENREGELS}

${VRAGENREGELS}`;
}

export function bijsturing(level: string, gemeten: string, gemZinslengte: number): string {
  return `

BELANGRIJK: een vorige poging werd door een leesindex gemeten op niveau ${gemeten}, terwijl niveau ${level} gewenst is (gemiddelde zinslengte was ${gemZinslengte} woorden). Pas de zinslengte en de woordkeuze duidelijk aan zodat de tekst echt op niveau ${level} past.`;
}

export function opdrachtVerwerkTekst(aangeleverd: string): string {
  return `Een collega leverde onderstaand materiaal aan voor een leestekst met moeilijke woorden en meerkeuzevragen. Het kan onvolledig of rommelig zijn: de onderdelen kunnen door elkaar staan, labels kunnen anders heten, en het sterretje of een ander teken kan het juiste antwoord aanduiden.

Je taken:
1. TITEL EN TEKST: neem de titel en de volledige leestekst over. WIJZIG DE LEESTEKST NIET: geen woord, zin of leesteken veranderen, niets toevoegen en niets schrappen. Je mag alleen de opmaak opkuisen: alinea's gescheiden door een lege regel, en labels zoals "Titel:" of "Tekst:" weglaten.
2. MOEILIJKE WOORDEN: neem de aangeleverde woorden over met hun uitleg (en voorbeeldzin als die er is). Verander hun uitleg niet, behalve duidelijke spelfouten. Zijn er minder dan 3 woorden, vul dan aan tot 4 met woorden die LETTERLIJK in de tekst staan, en zet bij die woorden bron op "aangevuld". Overgenomen woorden krijgen bron "aangeleverd". Ontbrekende emoji, voorbeeldzin of lettergrepen vul je aan.
3. VRAGEN: neem de aangeleverde meerkeuzevragen over, met hun antwoordopties, in dezelfde volgorde. Verander de vragen en antwoorden niet, behalve duidelijke spelfouten. Is bij een vraag niet duidelijk aangeduid wat juist is, kies dan het antwoord dat volgens de tekst klopt en zet zeker op false. Zijn er minder dan 5 vragen in totaal, vul dan aan tot 5 en zet bij die vragen bron op "aangevuld". Overgenomen vragen krijgen bron "aangeleverd".
4. NIVEAU: schat het AVI-niveau (Start, M3, E3, M4, E4, M5, E5, M6, E6, E7, Plus) als het er niet bij staat.

${WOORDENREGELS}

${VRAGENREGELS}
(Deze regels gelden voor wat je zelf aanvult. Wat aangeleverd werd, laat je ongewijzigd.)

Aangeleverd materiaal:
"""
${aangeleverd.slice(0, 30000)}
"""`;
}

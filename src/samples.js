// Built-in categories, for playing, developing and testing without Claude.
// They aren't matched to anybody's age.

const sample = (title, ...rows) => ({
  title,
  questions: rows.map(([question, answer, note], i) => ({
    points: (i + 1) * 100,
    question,
    answer,
    note,
  })),
});

export const SAMPLE_CATEGORIES = [
  sample(
    'Danmark',
    ['Hvad hedder Danmarks hovedstad?', 'København', ''],
    ['I hvilken by ligger det ældste Legoland?', 'Billund', ''],
    ['Hvad hedder Danmarks højeste naturlige punkt?', 'Møllehøj', 'Ejer Bavnehøj og Yding Skovhøj er forkerte.'],
    ['I hvilket år fik Danmark sin første grundlov?', '1849', ''],
    ['Hvilken konge indførte enevælden i Danmark i 1660?', 'Frederik 3.', '"Frederik" uden nummer er ikke nok.'],
  ),
  sample(
    'Dyr',
    ['Hvilket dyr er det højeste i verden?', 'Giraffen', ''],
    ['Hvor mange ben har en edderkop?', '8', ''],
    ['Hvad kalder man dyr, der kun spiser planter?', 'Planteædere', 'Godkend også herbivorer.'],
    ['Hvor mange hjerter har en ottearmet blæksprutte?', '3', ''],
    ['Hvilket pattedyr lægger æg og har et næb som en and?', 'Næbdyret', ''],
  ),
  sample(
    'Rummet',
    ['Hvad hedder den planet, vi bor på?', 'Jorden', 'Godkend også Tellus.'],
    ['Hvad hedder den største planet i solsystemet?', 'Jupiter', ''],
    ['Hvem var det første menneske på Månen?', 'Neil Armstrong', 'Efternavnet er nok.'],
    ['Hvilken planet er tættest på Solen?', 'Merkur', ''],
    ['Hvad hedder Saturns største måne?', 'Titan', ''],
  ),
  sample(
    'H.C. Andersens eventyr',
    ['Hvad bliver den grimme ælling til?', 'En svane', ''],
    ['Hvad kan den rigtige prinsesse mærke gennem alle madrasserne?', 'En ært', ''],
    ['Hvad sælger den lille pige i kulden nytårsaften?', 'Svovlstikker', 'Godkend også tændstikker.'],
    ['I hvilken by blev H.C. Andersen født?', 'Odense', ''],
    ['I "Fyrtøjet" vogter en hund over guldpengene. Hvad er dens øjne så store som?', 'Rundetårn', 'Tekopper og møllehjul er de to andre hunde.'],
  ),
  sample(
    'Mad',
    ['Hvilken grøntsag laver man pommes frites af?', 'Kartofler', ''],
    ['Hvilket land kommer pizza fra?', 'Italien', ''],
    ['Hvad er den vigtigste ingrediens i guacamole?', 'Avocado', ''],
    ['Hvad hedder den japanske ret med kolde ris og ofte rå fisk?', 'Sushi', ''],
    ['Hvilket krydderi er verdens dyreste efter vægt?', 'Safran', ''],
  ),
  sample(
    'Sport',
    ['Hvor mange spillere har et fodboldhold på banen?', '11', ''],
    ['I hvilken sport slår man til en fjerbold?', 'Badminton', ''],
    ['I hvilket år vandt Danmark EM i fodbold for herrer?', '1992', ''],
    ['Hvor mange kilometer er et maraton, i hele kilometer?', '42', 'Godkend også 42,195.'],
    ['Hvilken dansker kom først i mål i Tour de France i 1996?', 'Bjarne Riis', 'Efternavnet er nok.'],
  ),
  sample(
    'Verden',
    ['Hvilket land ligger lige syd for Jylland?', 'Tyskland', ''],
    ['I hvilket land står Eiffeltårnet?', 'Frankrig', ''],
    ['Hvad hedder verdens største hav?', 'Stillehavet', ''],
    ['Hvad hedder hovedstaden i Australien?', 'Canberra', 'Sydney og Melbourne er forkerte.'],
    ['Hvad hedder verdens mindste land?', 'Vatikanstaten', 'Godkend også Vatikanet.'],
  ),
  sample(
    'Kroppen',
    ['Hvor mange fingre har man normalt på to hænder?', '10', ''],
    ['Hvilket organ pumper blodet rundt?', 'Hjertet', ''],
    ['Hvor sidder kroppens længste knogle?', 'I låret', 'Godkend også lårbenet.'],
    ['Hvor mange tænder har en voksen normalt med visdomstænder?', '32', ''],
    ['Hvad er kroppens største organ?', 'Huden', ''],
  ),
];

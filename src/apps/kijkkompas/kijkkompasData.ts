export type MediumKey = 'series' | 'films';
export type PeriodKey = 'mix' | 'recent';
export type RegionKey = 'Europees' | 'Aziatisch' | 'Amerikaans' | 'Wildcard';
export type RatingLevel = 'Briljant' | 'Goed' | 'Vermaak' | 'Mwoah' | 'Niks';
export type SlotKey = 'films_mix' | 'films_recent' | 'series_mix' | 'series_recent';
export type KijkkompasTab = 'selectie' | 'kijklijst' | 'profiel';

export interface SelectionItem {
  id: string;
  region: RegionKey;
  title: string;
  year: string;
  country: string;
  duration: string;
  genre: string;
  imdbScore: string;
  criticBadge: string;
  rationale: string;
}

export interface WatchlistItem {
  id: string;
  title: string;
  type: 'TV-Serie' | 'Film' | 'Documentaire';
  year: string;
  note: string;
}

export interface FollowingItem {
  id: string;
  title: string;
  year: string;
  country: string;
  genre: string;
  duration: string;
  progressNote: string;
}

export interface RatingItem {
  id: string;
  title: string;
  type: 'TV-Serie' | 'Film' | 'Documentaire';
  rating: RatingLevel;
  note: string;
}

export interface KijkkompasState {
  activeTab: KijkkompasTab;
  medium: MediumKey;
  genre: string;
  period: PeriodKey;
  ratingFilter: 'Alles' | RatingLevel;
  selections: Record<SlotKey, SelectionItem[]>;
  lastRefresh: Record<SlotKey, string>;
  currentlyFollowing: FollowingItem | null;
  watchlist: WatchlistItem[];
  ratings: RatingItem[];
  skipped: string[];
}

export const KIJK_STORAGE_KEY = 'kijkkompas_state_v2';
const LEGACY_STORAGE_KEY = 'kijkkompas_state_v1';

export const GENRES = [
  'Alle genres',
  'Politiek & Satire',
  'Spionage & Thriller',
  'Drama & Macht',
  'Docu & Waargebeurd',
  'Animatie & Anime',
  'Sci-Fi & Wildcard',
] as const;

export const RATING_LEVELS: RatingLevel[] = ['Briljant', 'Goed', 'Vermaak', 'Mwoah', 'Niks'];

export const REGION_META: Array<{ key: RegionKey; label: string; subtitle: string }> = [
  { key: 'Europees', label: 'Europees', subtitle: '2 selecties uit Europa' },
  { key: 'Aziatisch', label: 'Aziatisch', subtitle: '2 selecties uit Azië' },
  { key: 'Amerikaans', label: 'Amerikaans', subtitle: '2 selecties uit Noord-Amerika' },
  {
    key: 'Wildcard',
    label: 'Wildcard',
    subtitle: '2 onverwachte keuzes (Zuid-Amerika, Midden-Oosten, animatie, docu of cult)',
  },
];

export const INITIAL_FILMS_MIX: SelectionItem[] = [
  {
    id: 'fm-eu-1',
    region: 'Europees',
    title: 'The Lives of Others (Das Leben der Anderen)',
    year: '2006',
    country: 'Duitsland',
    duration: '137 min',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 8.4',
    criticBadge: 'Volkskrant ★★★★★',
    rationale:
      'IJzingwekkend scherp portret van het Stasi-apparaat in Oost-Berlijn. Pure institutionele controle, hoge spanning en nul overbodig melodrama.',
  },
  {
    id: 'fm-eu-2',
    region: 'Europees',
    title: 'In the Loop',
    year: '2009',
    country: 'Verenigd Koninkrijk',
    duration: '106 min',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 7.4',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'De bioscoopfilm van Veep-maker Armando Iannucci over hoe spin-doctors en diplomaten per ongeluk een oorlog in rommelen. Razendsnelle verbale oorlogsvoering.',
  },
  {
    id: 'fm-as-1',
    region: 'Aziatisch',
    title: 'Memories of Murder',
    year: '2003',
    country: 'Zuid-Korea',
    duration: '131 min',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 8.1',
    criticBadge: 'NRC ★★★★★',
    rationale:
      'Bong Joon-ho combineert een jacht op een seriemoordenaar met bijtende satire op een incompetent politieapparaat. Strak ritme en onvergetelijke ontknoping.',
  },
  {
    id: 'fm-as-2',
    region: 'Aziatisch',
    title: 'High and Low',
    year: '1963',
    country: 'Japan',
    duration: '143 min',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 8.4',
    criticBadge: 'Klassieker ★★★★★',
    rationale:
      'Kurosawa’s strakke ontvoerings- en klasse-thriller: eerst een vlijmscherp moreel schaakspel in een villa, daarna een adembenemende politiejacht door Yokohama.',
  },
  {
    id: 'fm-us-1',
    region: 'Amerikaans',
    title: 'Michael Clayton',
    year: '2007',
    country: 'VS',
    duration: '119 min',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 7.3',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'De beste corporate thriller van deze eeuw: George Clooney als ‘fixer’ van een advocatenkantoor in een gifschandaal. Hoge informatiedichtheid en messcherpe dialogen.',
  },
  {
    id: 'fm-us-2',
    region: 'Amerikaans',
    title: 'Network',
    year: '1976',
    country: 'VS',
    duration: '121 min',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 8.1',
    criticBadge: 'Klassieker ★★★★★',
    rationale:
      'Genadeloze mediasatire die 50 jaar later nog angstaanjagend actueel is. Elke monoloog snijdt dwars door bedrijfsmacht en kijkcijfercynisme heen.',
  },
  {
    id: 'fm-wc-1',
    region: 'Wildcard',
    title: 'Elite Squad (Tropa de Elite)',
    year: '2007',
    country: 'Brazilië',
    duration: '115 min',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 8.0',
    criticBadge: 'Gouden Beer ★★★★★',
    rationale:
      'Agressieve, razendsnelle ontleding van politiecorruptie en de drugsoorlog in Rio. Doet qua systeemkritiek en directheid denken aan het eerste seizoen van The Wire.',
  },
  {
    id: 'fm-wc-2',
    region: 'Wildcard',
    title: 'Wild Tales (Relatos salvajes)',
    year: '2014',
    country: 'Argentinië',
    duration: '122 min',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 8.1',
    criticBadge: 'Volkskrant ★★★★★',
    rationale:
      'Zes losse, razendsnel escalerende verhalen over mensen die knappen onder bureaucratie, corruptie en machtsmisbruik. Pikzwarte humor zonder één traag moment.',
  },
];

export const INITIAL_FILMS_RECENT: SelectionItem[] = [
  {
    id: 'fr-eu-1',
    region: 'Europees',
    title: 'Conclave',
    year: '2024',
    country: 'VK / VS',
    duration: '120 min',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 7.4',
    criticBadge: 'NRC ★★★★★',
    rationale:
      'Politieke thriller achter gesloten Vaticaanse deuren waar een pausverkiezing ontaardt in een meedogenloos machtsspel. Zelfde fluwelen cynisme als Succession S1.',
  },
  {
    id: 'fr-eu-2',
    region: 'Europees',
    title: 'Kneecap',
    year: '2024',
    country: 'Ierland / VK',
    duration: '105 min',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 7.6',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'Explosieve, vuilbekkende satire over een Ierse hiphopgroep in Belfast die taalstrijd en politiek opblaast. Hoog tempo, scherp gemonteerd en vol zwarte humor.',
  },
  {
    id: 'fr-as-1',
    region: 'Aziatisch',
    title: 'Twilight of the Warriors: Walled In',
    year: '2024',
    country: 'Hongkong',
    duration: '126 min',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 7.0',
    criticBadge: 'Empire ★★★★☆',
    rationale:
      'Adrenaline-gedreven misdaadactie in het legendarische Kowloon Walled City van de jaren 80. Uitmuntende choreografie, strakke wereldopbouw en nul verveling.',
  },
  {
    id: 'fr-as-2',
    region: 'Aziatisch',
    title: 'Exhuma',
    year: '2024',
    country: 'Zuid-Korea',
    duration: '134 min',
    genre: 'Sci-Fi & Wildcard',
    imdbScore: 'IMDb 6.9',
    criticBadge: 'RT 93%',
    rationale:
      'Slimme Koreaanse bovennatuurlijke thriller die historische koloniale trauma’s verweeft met een strak opgebouwd onderzoek. Spanning met hersens in plaats van goedkope schrikeffecten.',
  },
  {
    id: 'fr-us-1',
    region: 'Amerikaans',
    title: 'Civil War',
    year: '2024',
    country: 'VS / VK',
    duration: '109 min',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 7.0',
    criticBadge: 'Volkskrant ★★★★★',
    rationale:
      'Alex Garlands klinische, zenuwslopende roadmovie met oorlogsfotografen dwars door een uiteenvallend Amerika. Zonder prekerigheid, met maximale spanning en geluidsontwerp.',
  },
  {
    id: 'fr-us-2',
    region: 'Amerikaans',
    title: 'Challengers',
    year: '2024',
    country: 'VS',
    duration: '131 min',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 7.1',
    criticBadge: 'NRC ★★★★★',
    rationale:
      'Geen klassieke sportfilm maar een vlijmscherpe psychologische machtsstrijd tussen drie ambitieuze rivalen, voortgestuwd door een pulserende montage en soundtrack.',
  },
  {
    id: 'fr-wc-1',
    region: 'Wildcard',
    title: "I'm Still Here (Ainda Estou Aqui)",
    year: '2024',
    country: 'Brazilië',
    duration: '137 min',
    genre: 'Docu & Waargebeurd',
    imdbScore: 'IMDb 8.2',
    criticBadge: 'Volkskrant ★★★★★',
    rationale:
      'Waargebeurd politiek drama over een gezin dat in 1971 frontaal botst met de Braziliaanse militaire dictatuur. Strak geregisseerd, ingetogen woede en grote zeggingskracht.',
  },
  {
    id: 'fr-wc-2',
    region: 'Wildcard',
    title: 'Black Bag',
    year: '2025',
    country: 'VS / VK',
    duration: '93 min',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 7.0',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'Steven Soderberghs vederlichte maar dodelijk scherpe 93-minuten spionagethriller over een getrouwd stel inlichtingenofficieren. Puur kat-en-muisspel zonder één minuut vet.',
  },
];

export const INITIAL_SERIES_MIX: SelectionItem[] = [
  {
    id: 'sm-eu-1',
    region: 'Europees',
    title: 'The Thick of It',
    year: '2005–2012',
    country: 'Verenigd Koninkrijk',
    duration: '4 seizoenen · 29 min/afl.',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 8.7',
    criticBadge: 'The Guardian ★★★★★',
    rationale:
      'De rauwere Britse voorloper van Veep door dezelfde maker (Armando Iannucci). Schelden en politieke paniek verheven tot hogere kunst in compacte afleveringen.',
  },
  {
    id: 'sm-eu-2',
    region: 'Europees',
    title: 'Bodem',
    year: '2024',
    country: 'Nederland',
    duration: '1 seizoen · 6 afl.',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 8.4',
    criticBadge: 'Volkskrant ★★★★★',
    rationale:
      'Zeldzaam scherpe Nederlandse tragikomedie van Eva Crutzen over rouw en zelfdestructie, met een tempo en zwarte humor die direct naast Fleabag staan.',
  },
  {
    id: 'sm-as-1',
    region: 'Aziatisch',
    title: 'Cowboy Bebop',
    year: '1998',
    country: 'Japan',
    duration: '1 seizoen · 26 afl.',
    genre: 'Animatie & Anime',
    imdbScore: 'IMDb 8.9',
    criticBadge: 'Klassieker ★★★★★',
    rationale:
      'Stijlvolle neo-noir ruimtewestern met jazz-soundtrack en compacte, op zichzelf staande afleveringen. Hoog visueel vakmanschap zonder uitgerekte anime-uitleg.',
  },
  {
    id: 'sm-as-2',
    region: 'Aziatisch',
    title: 'Pachinko',
    year: '2022–2024',
    country: 'Zuid-Korea / VS',
    duration: '2 seizoenen · 16 afl.',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 8.3',
    criticBadge: 'Metacritic 88',
    rationale:
      'Haarscherp gemonteerd generatie-epos over Koreaanse immigranten in Japan, waarin economie, koloniale macht en familiebeslissingen strak in elkaar grijpen.',
  },
  {
    id: 'sm-us-1',
    region: 'Amerikaans',
    title: 'The West Wing',
    year: '1999–2006',
    country: 'VS',
    duration: '7 seizoenen · 42 min/afl.',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 8.9',
    criticBadge: 'Klassieker ★★★★★',
    rationale:
      'De grootvader van de ratelende politieke dialoog door Aaron Sorkin. Vooral de eerste vier seizoenen zijn onovertroffen in tempo en informatiedichtheid.',
  },
  {
    id: 'sm-us-2',
    region: 'Amerikaans',
    title: 'Mad Men',
    year: '2007–2015',
    country: 'VS',
    duration: '7 seizoenen · 47 min/afl.',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 8.7',
    criticBadge: 'NRC ★★★★★',
    rationale:
      'Uitmuntend geschreven karakter- en tijdstudie over reclame, macht en zelfbedrog in de jaren 60. Uit dezelfde top-tier schrijversschool als The Sopranos.',
  },
  {
    id: 'sm-wc-1',
    region: 'Wildcard',
    title: 'Industry',
    year: '2020–',
    country: 'VK / VS',
    duration: '3 seizoenen · 8 afl./seizoen',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 7.5',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'Adrenaline-gedreven kantooroorlog op een Londense investeringsbank. Vooral seizoen 3 bereikt het genadeloze, vlijmscherpe niveau van vroege Succession.',
  },
  {
    id: 'sm-wc-2',
    region: 'Wildcard',
    title: 'Fargo',
    year: '2014–',
    country: 'VS',
    duration: '5 losse seizoenen · 10 afl.',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 8.9',
    criticBadge: 'Volkskrant ★★★★★',
    rationale:
      'Anthologieserie waarbij elk seizoen een afgerond verhaal is (start bij S1 of S2). Pikzwarte misdaadkomedie met briljante dialogen en nul risico op uitrekken.',
  },
];

export const INITIAL_SERIES_RECENT: SelectionItem[] = [
  {
    id: 'sr-eu-1',
    region: 'Europees',
    title: 'Slow Horses',
    year: '2024–2025 (S4–S5)',
    country: 'Verenigd Koninkrijk',
    duration: '6 afl./seizoen',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 8.3',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'Cynische, razendsnelle MI5-spionagethriller rond afgedankte geheim agenten en een weergaloze Gary Oldman. Compacte 6-delige seizoenen met ijzersterke intriges.',
  },
  {
    id: 'sr-eu-2',
    region: 'Europees',
    title: 'Say Nothing',
    year: '2024',
    country: 'Ierland / VS',
    duration: 'Miniserie · 9 afl.',
    genre: 'Docu & Waargebeurd',
    imdbScore: 'IMDb 8.1',
    criticBadge: 'Volkskrant ★★★★★',
    rationale:
      'Aangrijpende, strakke miniserie over de Noord-Ierse Troubles en de prijs van ideologie. Zelfde historische ernst en morele gelaagdheid als Chernobyl.',
  },
  {
    id: 'sr-as-1',
    region: 'Aziatisch',
    title: 'Shōgun',
    year: '2024',
    country: 'Japan / VS',
    duration: '1 seizoen · 10 afl.',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 8.6',
    criticBadge: 'NRC ★★★★★',
    rationale:
      'Meedogenloos politiek schaakspel in feodaal Japan met uitzonderlijk hoge informatiedichtheid. Elk gesprek is een machtsstrijd zonder één overtollige scène.',
  },
  {
    id: 'sr-as-2',
    region: 'Aziatisch',
    title: 'Solo Leveling',
    year: '2024–2025',
    country: 'Japan / Zuid-Korea',
    duration: '2 seizoenen · 25 afl.',
    genre: 'Animatie & Anime',
    imdbScore: 'IMDb 8.6',
    criticBadge: 'RT 96%',
    rationale:
      'Puur tempo, messcherpe animatie en constante progressie rond een zwakke jager die het systeem kraakt. Nul opvulling, ideaal voor directe energie.',
  },
  {
    id: 'sr-us-1',
    region: 'Amerikaans',
    title: 'The Studio',
    year: '2025',
    country: 'VS',
    duration: '1 seizoen · 10 afl.',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 8.1',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'Razendsnelle Hollywood-satire van Seth Rogen vol one-shot chaos, ijdelheid en bedrijfspaniek. Direct verwant aan de ongemakkelijke energie van Curb en Veep.',
  },
  {
    id: 'sr-us-2',
    region: 'Amerikaans',
    title: 'The Penguin',
    year: '2024',
    country: 'VS',
    duration: 'Miniserie · 8 afl.',
    genre: 'Drama & Macht',
    imdbScore: 'IMDb 8.6',
    criticBadge: 'Empire ★★★★★',
    rationale:
      'Vergeet superheldenclichés: dit is een grimmig, strak afgerond maffiadrama in de lijn van The Sopranos met een onherkenbare, briljante Colin Farrell.',
  },
  {
    id: 'sr-wc-1',
    region: 'Wildcard',
    title: 'Hacks',
    year: '2024–2025 (S3–S4)',
    country: 'VS',
    duration: '30 min/afl.',
    genre: 'Politiek & Satire',
    imdbScore: 'IMDb 8.2',
    criticBadge: 'Metacritic 90',
    rationale:
      'Messcherpe dialogen en een genadeloze generatiebotsing in de Amerikaanse comedy-industrie. Cynisch, geestig en vrij van goedkoop sentiment.',
  },
  {
    id: 'sr-wc-2',
    region: 'Wildcard',
    title: 'Ripley',
    year: '2024',
    country: 'VS / Italië',
    duration: 'Miniserie · 8 afl.',
    genre: 'Spionage & Thriller',
    imdbScore: 'IMDb 8.1',
    criticBadge: 'NRC ★★★★★',
    rationale:
      'In haarscherp zwart-wit gefilmde psychologische thriller met Andrew Scott als ijskoude oplichter. Elke aflevering is een kille, minutieus opgebouwde spanningsboog.',
  },
];

export const INITIAL_WATCHLIST: WatchlistItem[] = [
  { id: 'wl-1', title: 'Pluribus', type: 'TV-Serie', year: '2025–', note: 'Vince Gilligan (Breaking Bad/Saul) met Rhea Seehorn' },
  { id: 'wl-2', title: 'Repo Man', type: 'Film', year: '1984', note: 'Cult sci-fi/komedie om nog eens te checken' },
  { id: 'wl-3', title: 'You Can See Everything', type: 'Documentaire', year: '2026', note: 'Nathan Fielder & Lance Oppenheim over Elizabeth Holmes' },
  { id: 'wl-4', title: 'I Play Rocky', type: 'Film', year: '2026', note: 'Uit eigen kijklijst' },
  { id: 'wl-5', title: 'The Further Mis-Adventures of Cliff Booth', type: 'Film', year: '2026', note: 'Uit eigen kijklijst' },
];

export const INITIAL_RATINGS: RatingItem[] = [
  { id: 'r-1', title: 'Chernobyl', type: 'TV-Serie', rating: 'Briljant', note: 'Strakke miniserie, institutionele ontmaskering' },
  { id: 'r-2', title: 'Watchmen', type: 'TV-Serie', rating: 'Briljant', note: '1 seizoen, ijzersterke opbouw' },
  { id: 'r-3', title: 'Succession (S1)', type: 'TV-Serie', rating: 'Briljant', note: 'Eerste seizoen briljant, daarna minder' },
  { id: 'r-4', title: 'The Wire (S1)', type: 'TV-Serie', rating: 'Briljant', note: 'Eerste seizoen uitmuntend' },
  { id: 'r-5', title: 'The Sopranos', type: 'TV-Serie', rating: 'Briljant', note: 'Over het geheel ijzersterk' },
  { id: 'r-6', title: 'Veep', type: 'TV-Serie', rating: 'Briljant', note: 'Bij tijden briljant en heel grappig' },
  { id: 'r-7', title: 'Reservation Dogs', type: 'TV-Serie', rating: 'Briljant', note: 'Klassieker' },
  { id: 'r-8', title: 'Spider-Man: Into the Spider-Verse', type: 'Film', rating: 'Briljant', note: 'Visueel en ritmisch topniveau' },
  { id: 'r-9', title: 'Breaking Bad', type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-10', title: 'Better Call Saul', type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-11', title: 'BoJack Horseman', type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-12', title: 'Friends', type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-13', title: 'Fleabag', type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-14', title: 'The Leftovers', type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-15', title: 'Curb Your Enthusiasm', type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-16', title: "The Queen's Gambit", type: 'TV-Serie', rating: 'Goed', note: '' },
  { id: 'r-17', title: 'The Bureau (Le Bureau des Légendes)', type: 'TV-Serie', rating: 'Goed', note: 'Al gezien' },
  { id: 'r-18', title: 'Attack on Titan', type: 'TV-Serie', rating: 'Vermaak', note: 'Grappig' },
  { id: 'r-19', title: 'My Life as a Zucchini', type: 'Film', rating: 'Vermaak', note: 'Grappig' },
  { id: 'r-20', title: 'Ted Lasso', type: 'TV-Serie', rating: 'Vermaak', note: 'Grappig vermaak' },
  { id: 'r-21', title: 'Only Murders in the Building', type: 'TV-Serie', rating: 'Mwoah', note: '' },
  { id: 'r-22', title: 'Succession (latere seizoenen)', type: 'TV-Serie', rating: 'Mwoah', note: 'Herhaling na S1' },
  { id: 'r-23', title: 'Come See Me in the Good Light', type: 'Documentaire', rating: 'Niks', note: '' },
];

export function normalizeTitle(title: string): string {
  return String(title ?? '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function titlesMatch(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return false;
  return na === nb;
}

export function getSlotKey(medium: MediumKey, period: PeriodKey): SlotKey {
  return `${medium}_${period}` as SlotKey;
}

export function getDefaultKijkkompasState(): KijkkompasState {
  return {
    activeTab: 'selectie',
    medium: 'series',
    genre: 'Alle genres',
    period: 'mix',
    ratingFilter: 'Alles',
    selections: {
      films_mix: structuredClone(INITIAL_FILMS_MIX),
      films_recent: structuredClone(INITIAL_FILMS_RECENT),
      series_mix: structuredClone(INITIAL_SERIES_MIX),
      series_recent: structuredClone(INITIAL_SERIES_RECENT),
    },
    lastRefresh: {
      films_mix: 'Standaardselectie',
      films_recent: 'Standaardselectie (2024–2026)',
      series_mix: 'Standaardselectie',
      series_recent: 'Standaardselectie (2024–2026)',
    },
    currentlyFollowing: null,
    watchlist: structuredClone(INITIAL_WATCHLIST),
    ratings: structuredClone(INITIAL_RATINGS),
    skipped: [],
  };
}

export function syncStateLists(targetState: KijkkompasState): KijkkompasState {
  const excludedTitles = [
    ...targetState.ratings.map((r) => r.title),
    ...targetState.skipped,
  ];
  const isExcluded = (title: string) => excludedTitles.some((ex) => titlesMatch(ex, title));

  const nextFollowing =
    targetState.currentlyFollowing && isExcluded(targetState.currentlyFollowing.title)
      ? null
      : targetState.currentlyFollowing;

  const nextWatchlist = targetState.watchlist.filter((item) => !isExcluded(item.title));
  const nextSelections: Record<SlotKey, SelectionItem[]> = {
    films_mix: targetState.selections.films_mix.filter((i) => !isExcluded(i.title)),
    films_recent: targetState.selections.films_recent.filter((i) => !isExcluded(i.title)),
    series_mix: targetState.selections.series_mix.filter((i) => !isExcluded(i.title)),
    series_recent: targetState.selections.series_recent.filter((i) => !isExcluded(i.title)),
  };

  return {
    ...targetState,
    currentlyFollowing: nextFollowing,
    watchlist: nextWatchlist,
    selections: nextSelections,
  };
}

export function loadKijkkompasState(): KijkkompasState {
  try {
    const defaults = getDefaultKijkkompasState();
    const rawV2 = localStorage.getItem(KIJK_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      const merged: KijkkompasState = {
        ...defaults,
        ...parsed,
        selections: { ...defaults.selections, ...(parsed.selections || {}) },
        lastRefresh: { ...defaults.lastRefresh, ...(parsed.lastRefresh || {}) },
      };
      if (!(GENRES as readonly string[]).includes(merged.genre)) merged.genre = 'Alle genres';
      return syncStateLists(merged);
    }
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const legacy = JSON.parse(rawV1);
      const migrated: KijkkompasState = {
        ...defaults,
        activeTab: legacy.activeTab || 'selectie',
        medium: legacy.medium || 'series',
        period: legacy.period || 'mix',
        currentlyFollowing: legacy.currentlyFollowing || null,
        watchlist: Array.isArray(legacy.watchlist) ? legacy.watchlist : defaults.watchlist,
        ratings: Array.isArray(legacy.ratings) ? legacy.ratings : defaults.ratings,
        skipped: Array.isArray(legacy.skipped) ? legacy.skipped : [],
      };
      return syncStateLists(migrated);
    }
    return syncStateLists(defaults);
  } catch {
    return syncStateLists(getDefaultKijkkompasState());
  }
}

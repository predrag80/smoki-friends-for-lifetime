import type { StatsRange } from "../domain/stats.js";

/**
 * Admin statistics (phase 8): one report for the admin page, the Excel file and the PDF. Only aggregated numbers.
 * The admin tool is internal (our team), so its copy is Serbian only and lives here, shared by page and exports.
 */

export const adminTotalKeys = [
  "registered",
  "verified",
  "deleted",
  "photosUploaded",
  "photosRejected",
  "storiesCreated",
  "storiesDeleted",
  "photosGenerated",
  "photosFailed",
  "photosRegenerated",
  "secondCandidates",
  "sharedCreated",
  "invitesSent",
  "invitesAccepted",
  "sharedPhotosGenerated",
  "sharedPhotosFailed",
  "filmsRendered",
  "filmsFailed",
  "verticalFilms",
  "masterFilms",
  "shareLinks",
  "shareViews",
  "filmEmails",
  "remindersSent",
  "unsubscribes",
  "limitsReached",
  "costMicroUsd"
] as const;
export type AdminTotalKey = (typeof adminTotalKeys)[number];

/** Steps of the funnel: users of the cohort (registered in the range, account still there) who got that far. */
export const adminFunnelSteps = ["REGISTERED", "VERIFIED", "PHOTO", "STORY", "GENERATED", "COMPLETE", "FILM", "SHARED", "LINK"] as const;
export type AdminFunnelStep = (typeof adminFunnelSteps)[number];

export const adminRateKeys = ["photoSuccess", "sharedPhotoSuccess", "filmSuccess", "qaFirstPass", "inviteAcceptance"] as const;
export type AdminRateKey = (typeof adminRateKeys)[number];

export const adminBreakdownKeys = [
  "markets",
  "locales",
  "ageGroups",
  "moments",
  "periods",
  "regenerations",
  "photoFailures",
  "qaProblems",
  "sharedQaProblems",
  "rejections",
  "limits",
  "filmKinds",
  "reminders"
] as const;
export type AdminBreakdownKey = (typeof adminBreakdownKeys)[number];

export type StatsCount = { key: string; value: number };

export type AdminDay = {
  day: string;
  registered: number;
  stories: number;
  photos: number;
  photosFailed: number;
  films: number;
  costMicroUsd: number;
};

export type AdminReport = {
  range: StatsRange;
  timeZone: string;
  generatedAt: string;
  /** Daily counters summed over the range (they keep deleted accounts). */
  totals: Record<AdminTotalKey, number>;
  /** 0..1, null when there is nothing to compare. */
  rates: Record<AdminRateKey, number | null>;
  costs: {
    totalMicroUsd: number;
    byType: StatsCount[];
    /** Photo jobs' cost per generated photo (includes retries and second candidates). */
    perPhotoMicroUsd: number | null;
    /** Users with at least one photo job in the range (accounts still there). */
    activeUsers: number;
    perActiveUserMicroUsd: number | null;
  };
  /** Average processing time of a generated photo. */
  photoDurationMs: number | null;
  daily: AdminDay[];
  funnel: { step: AdminFunnelStep; users: number }[];
  breakdowns: Record<AdminBreakdownKey, StatsCount[]>;
  /** The queue right now, and the average wait of photo jobs started in the range. */
  queue: { queued: number; inProgress: number; oldestQueuedMinutes: number | null; failedLast24h: number; avgWaitSeconds: number | null };
};

export const adminErrorCodes = ["INVALID_RANGE", "RANGE_TOO_LONG"] as const;

export const adminLabels = {
  title: "Smoki Friend for a Lifetime — statistika",
  totals: {
    registered: "Registracije",
    verified: "Potvrđeni emailovi",
    deleted: "Obrisani nalozi",
    photosUploaded: "Otpremljene fotografije lica",
    photosRejected: "Odbijene fotografije lica",
    storiesCreated: "Napravljene priče",
    storiesDeleted: "Obrisane priče",
    photosGenerated: "AI fotografije (solo)",
    photosFailed: "Neuspele AI fotografije",
    photosRegenerated: "Ponovo pravljeni kadrovi",
    secondCandidates: "Drugi kandidat posle provere",
    sharedCreated: "Zajednički trenuci",
    invitesSent: "Poslate pozivnice",
    invitesAccepted: "Prihvaćene pozivnice",
    sharedPhotosGenerated: "Zajedničke AI fotografije",
    sharedPhotosFailed: "Neuspele zajedničke fotografije",
    filmsRendered: "Napravljeni filmovi",
    filmsFailed: "Neuspeli filmovi",
    verticalFilms: "Verzije 9:16",
    masterFilms: "Master filmovi",
    shareLinks: "Javni linkovi",
    shareViews: "Pregledi javnih linkova",
    filmEmails: "Emailovi „Tvoj film je spreman”",
    remindersSent: "Podsetnici",
    unsubscribes: "Odjave od podsetnika",
    limitsReached: "Dostignuti limiti",
    costMicroUsd: "AI trošak"
  } satisfies Record<AdminTotalKey, string>,
  rates: {
    photoSuccess: "Uspešnost AI fotografija",
    sharedPhotoSuccess: "Uspešnost zajedničkih fotografija",
    filmSuccess: "Uspešnost filmova",
    qaFirstPass: "Prošlo proveru iz prvog pokušaja",
    inviteAcceptance: "Prihvaćene pozivnice"
  } satisfies Record<AdminRateKey, string>,
  funnel: {
    REGISTERED: "Registrovani",
    VERIFIED: "Potvrdili email",
    PHOTO: "Otpremili fotografiju",
    STORY: "Započeli priču",
    GENERATED: "Dobili AI fotografiju",
    COMPLETE: "Priča sa sva tri kadra",
    FILM: "Gotov film",
    SHARED: "Na zajedničkoj fotografiji",
    LINK: "Napravili javni link"
  } satisfies Record<AdminFunnelStep, string>,
  breakdowns: {
    markets: "Registracije po tržištu",
    locales: "Jezik (kohorta)",
    ageGroups: "Uzrast (kohorta)",
    moments: "Priče po Smoki momentu",
    periods: "AI fotografije po periodu",
    regenerations: "Ponovo pravljeni kadrovi",
    photoFailures: "Greške AI fotografija",
    qaProblems: "Problemi na proveri (solo)",
    sharedQaProblems: "Problemi na proveri (zajedničke)",
    rejections: "Razlozi odbijanja fotografije lica",
    limits: "Dostignuti limiti",
    filmKinds: "Filmovi po vrsti",
    reminders: "Podsetnici po vrsti"
  } satisfies Record<AdminBreakdownKey, string>,
  daily: {
    day: "Dan",
    registered: "Registracije",
    stories: "Priče",
    photos: "AI fotografije",
    photosFailed: "Neuspele",
    films: "Filmovi",
    costMicroUsd: "AI trošak (USD)"
  } satisfies Record<keyof AdminDay, string>,
  costs: {
    title: "AI troškovi",
    total: "Ukupno",
    perPhoto: "Po AI fotografiji (sa ponavljanjima i drugim kandidatima)",
    activeUsers: "Aktivni korisnici (bar jedna AI fotografija)",
    perActiveUser: "Po aktivnom korisniku",
    byType: "Po vrsti posla"
  },
  queue: {
    title: "Red poslova (sada)",
    queued: "Čeka",
    inProgress: "U obradi",
    oldestQueuedMinutes: "Najstariji posao koji čeka (min)",
    failedLast24h: "Neuspeli poslovi u poslednja 24 h",
    avgWaitSeconds: "Prosečno čekanje AI fotografije (s)"
  },
  photoDuration: "Prosečno trajanje AI fotografije (s)",
  /** Names of dimension values (codes stay as they are when not listed). */
  values: {
    SRB: "Srbija",
    BIH: "Bosna i Hercegovina",
    HRV: "Hrvatska",
    MKD: "Severna Makedonija",
    AUT: "Austrija",
    sr: "srpski",
    bs: "bosanski",
    hr: "hrvatski",
    mk: "makedonski",
    de: "nemački",
    MOVIE: "Filmsko veče",
    MUSIC: "Muzika",
    GAMING: "Gejming",
    CHEERING: "Navijanje",
    SURPRISE: "Iznenadi me",
    YESTERDAY: "Juče",
    TODAY: "Danas",
    SOMEDAY: "Jednog dana",
    STORY: "Priča",
    SHARED: "Grupni",
    MASTER: "Master",
    VERTICAL: "Verzija 9:16",
    PHOTO: "AI fotografija",
    SHARED_PHOTO: "Zajednička fotografija",
    FILM: "Film",
    FILM_VERTICAL: "Film 9:16",
    UPLOAD: "Provera fotografije lica",
    SAME: "Isti kadar ponovo",
    SCENE: "Zameni kadar",
    OTHER_AGE: "Druge godine",
    FIRST_STORY: "Napravi priču",
    NEW_MOMENT: "Novi momenat",
    INVITE_FRIEND: "Pozovi prijatelja",
    LIKENESS: "Sličnost",
    AGE: "Godine",
    HANDS: "Ruke",
    PACKAGE_MISSING: "Nema pakovanja",
    DUPLICATE_PACKAGE: "Više pakovanja",
    PACKAGE_DESIGN: "Pogrešno pakovanje",
    PEOPLE_COUNT: "Broj ljudi",
    DUPLICATE_FACES: "Ista lica",
    NO_FACE: "Nema lica",
    MULTIPLE_FACES: "Više lica",
    FACE_NOT_CLEAR: "Lice nije jasno",
    FACE_OBSTRUCTED: "Lice zaklonjeno",
    NOT_A_PHOTO: "Nije fotografija",
    FACE_CHECK_REFUSED: "Model odbio proveru",
    PHOTO_TOO_SMALL: "Premala fotografija",
    PHOTO_DIMENSIONS_TOO_LARGE: "Prevelike dimenzije fotografije",
    PHOTO_UNREADABLE: "Fotografija se ne može pročitati",
    PHOTO_UNSUPPORTED_FORMAT: "Nepodržan format",
    BLOCKED: "Model odbio (bezbednosna pravila)",
    TIMEOUT: "Isteklo vreme",
    NO_IMAGE: "Model nije vratio sliku",
    RATE_LIMITED: "Kvota provajdera",
    PROVIDER_UNAVAILABLE: "Provajder nedostupan",
    PROVIDER_REJECTED: "Provajder odbio zahtev",
    INTERNAL_ERROR: "Interna greška",
    NO_SOURCE_PHOTO: "Nema fotografije lica",
    NO_FRIEND_PHOTOS: "Prijatelji bez fotografije",
    STORY_LIMIT_REACHED: "Limit priča u 24 h",
    UPLOAD_LIMIT_REACHED: "Limit fotografija lica u 24 h",
    DAILY_LIMIT_REACHED: "Limit ponavljanja kadra u 24 h",
    MASTER_FILM_LIMIT_REACHED: "Limit master filmova u 24 h",
    INVITE_LIMIT_REACHED: "Limit pozivnica u 24 h",
    INVITE_NOT_POSSIBLE: "Poziv nije moguć (uzrast)",
    FRIEND_LIMIT_REACHED: "Najviše 4 prijatelja",
    AI_DAILY_CAP_REACHED: "Dnevni limit servera",
    EMAIL: "Email",
    USERNAME: "Korisničko ime",
    LINK: "Link (Viber, WhatsApp, SMS…)"
  } as Record<string, string>,
  notes: {
    aggregate: "Brojevi su zbirni; podaci pojedinačnih korisnika nisu u izveštaju.",
    counters: "Dnevni brojači (ukupno, po danima, po vrsti) beleže se od uvođenja statistike i ostaju i posle brisanja naloga.",
    cohort: "Funnel, jezik i uzrast prate korisnike registrovane u periodu čiji nalog još postoji.",
    funnelShare: "Funnel: procenat je u odnosu na prethodni korak.",
    cost: "AI trošak je procena iz broja tokena i cenovnika (AI_PRICE_*); tačan iznos je na računu provajdera."
  }
} as const;

/** Name of a dimension value for reports (the code itself when there is no name). */
export function adminValueLabel(key: string): string {
  return adminLabels.values[key] ?? (key === "" ? "—" : key);
}

const REPORT_LOCALE = "sr-Latn-RS";

/** Whole numbers with Serbian grouping (1.234). */
export function formatCount(value: number): string {
  return Math.round(value).toLocaleString(REPORT_LOCALE);
}

/** Micro-USD as dollars: cents for amounts of a dollar and more, four decimals below (single photos cost cents). */
export function formatUsd(microUsd: number | null): string {
  if (microUsd === null) return "—";
  const usd = microUsd / 1_000_000;
  const digits = Math.abs(usd) >= 1 || usd === 0 ? 2 : 4;
  return `${usd.toLocaleString(REPORT_LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits })} USD`;
}

/** A 0..1 rate as a percentage with one decimal. */
export function formatShare(value: number | null): string {
  if (value === null) return "—";
  return `${(value * 100).toLocaleString(REPORT_LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

/** Day as 02.12.2026. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-");
  return `${date}.${month}.${year}.`;
}

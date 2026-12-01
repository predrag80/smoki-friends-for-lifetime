import type { LifePeriod } from "./life-periods.js";

/**
 * Scene catalog. v2 (V2 step 2b, 2026-12-01): 36 scenes, four Smoki moments × three periods × three scenes. The first
 * scene of a moment and period is the proposal, the other two are the "Zameni kadar" options. Every scene follows the
 * client's visual direction: one concrete action, ONE visual gag, candid not posed, the snack package at its real
 * size. The three periods of a moment repeat the same ritual (`momentRituals`) so the story feels continuous.
 * Draft written by the agency; the client reviews the copy and the scenes. Serbian copy is the default until
 * translations are delivered; other locales fall back to it.
 */
export const territories = ["RELAXING", "SOCIALIZING", "SPORT_CHEERING"] as const;
export type Territory = (typeof territories)[number];

/** Moments that have their own scenes ("Iznenadi me" picks one of them at random). */
export const catalogMoments = ["MOVIE", "MUSIC", "GAMING", "CHEERING"] as const;
export type CatalogMoment = (typeof catalogMoments)[number];

type BaseScene = {
  id: string;
  /** Mood family, used for the prompt mood of v1 scenes and for the cheering expression rule. */
  territory: Territory;
  sortOrder: number;
  minAge: number;
  maxAge: number;
  title: string;
  description: string;
  /** Internal English description of the setting and the action for the image model (never shown to users). Brand-free. */
  prompt: string;
  /** Where the snack package sits and how big it is; used only when a real packshot reference is configured. */
  productPlacement: string;
};

export type SceneDefinition = BaseScene & {
  moment: CatalogMoment;
  period: LifePeriod;
  /** The one visual gag of the frame (English, brand-free). */
  gag: string;
};

/** v1 scene (territories, 2026-09-25): inactive since V2 step 2b, kept so older photos keep their scene. */
export type LegacySceneDefinition = BaseScene;

/** The ritual that connects the three periods of a moment (continuity rule of the visual direction). */
export const momentRituals: Record<CatalogMoment, string> = {
  MOVIE: "film night: one shared bowl of peanut puffs in front of a screen, with someone close",
  MUSIC: "music: a snack break with peanut puffs while the next song is chosen or played",
  GAMING: "games: peanut puffs between two rounds, side by side with a friend",
  CHEERING: "cheering for the team: the peanut puffs are passed around at the big moment"
};

export const sceneCatalog: readonly SceneDefinition[] = [
  // ---------------------------------------------------------------------------------------------------------------
  // MOVIE — Filmsko veče
  // ---------------------------------------------------------------------------------------------------------------
  { id: "movie-past-blanket-fort", moment: "MOVIE", period: "YESTERDAY", territory: "RELAXING", sortOrder: 1, minAge: 6, maxAge: 12,
    title: "Bioskop od ćebadi",
    description: "Tvrđava od ćebadi ispred televizora i omiljeni crtani. Jedan zid tvrđave popusti baš kad film počne, a činija Smokija ostaje u krilu.",
    prompt: "a family living room in the evening, the child and a friend of the same age sitting inside a fort built from blankets and chairs in front of the TV, the film just starting",
    gag: "one wall of the blanket fort is collapsing onto them at that very moment and they burst out laughing, while the bowl of puffs stays safe in the child's lap",
    productPlacement: "an open bag at its real size on the carpet inside the fort, next to the bowl of puffs" },
  { id: "movie-past-sleepover", moment: "MOVIE", period: "YESTERDAY", territory: "RELAXING", sortOrder: 2, minAge: 6, maxAge: 12,
    title: "Noćenje kod druga",
    description: "Vreće za spavanje ispred televizora, film posle ponoći. Mama se pojavi na vratima, a svi se prave da spavaju sa Smokijem u ruci.",
    prompt: "a sleepover in a child's room or living room late at night, the child and two friends of the same age in sleeping bags on the floor, lit only by the glow of the TV",
    gag: "a parent's silhouette appears in the doorway and the children squeeze their eyes shut pretending to sleep, each still holding a puff halfway to the mouth",
    productPlacement: "an open bag at its real size between the sleeping bags, next to a bowl of puffs" },
  { id: "movie-past-scary-scene", moment: "MOVIE", period: "YESTERDAY", territory: "RELAXING", sortOrder: 3, minAge: 8, maxAge: 12,
    title: "Strašan film, hrabra ruka",
    description: "Napeta scena na televizoru. Oči su pokrivene, ali ruka i dalje nepogrešivo pronalazi Smoki.",
    prompt: "a living room in the evening, the child and a friend of the same age on the sofa watching a mildly scary family film, a cushion held up for cover",
    gag: "the child peeks through spread fingers with one hand over the eyes while the other hand blindly and perfectly finds the bowl of puffs",
    productPlacement: "a bowl of puffs on the sofa between the children and an open bag at its real size on the armrest" },

  { id: "movie-today-living-room-premiere", moment: "MOVIE", period: "TODAY", territory: "RELAXING", sortOrder: 1, minAge: 12, maxAge: 90,
    title: "Premijera u dnevnoj sobi",
    description: "Filmsko veče kao prava premijera: projektor, prijatelji na kauču i činija Smokija na malom stalku kao gost sa crvenog tepiha.",
    prompt: "a stylish living room turned into a home cinema with a projector beam and a big image on the wall, the person on the sofa with a close friend of the same age, warm cinematic light",
    gag: "the bowl of puffs sits on a small velvet stool on a strip of red fabric like a guest of honour on the red carpet",
    productPlacement: "an open bag at its real size on the low table next to the stool with the bowl of puffs" },
  { id: "movie-today-open-air", moment: "MOVIE", period: "TODAY", territory: "RELAXING", sortOrder: 2, minAge: 12, maxAge: 90,
    title: "Letnji bioskop",
    description: "Bioskop pod vedrim nebom sa društvom. Ceo red se naginje ka jednoj činiji Smokija u sredini.",
    prompt: "an open-air summer cinema on a rooftop or in a park at dusk, deck chairs and string lights, the person in a row with friends of the same age, the screen glowing in the background",
    gag: "the whole row leans towards the one bowl of puffs in the middle so everyone sits comically tilted",
    productPlacement: "a bowl of puffs passed along the row and an open bag at its real size in the person's lap" },
  { id: "movie-today-pause-debate", moment: "MOVIE", period: "TODAY", territory: "RELAXING", sortOrder: 3, minAge: 12, maxAge: 90,
    title: "Pauza za raspravu",
    description: "Film je pauziran usred scene jer se ne slažete oko kraja. Daljinski služi kao mikrofon, a prijatelj u tišini krade Smoki.",
    prompt: "a cosy living room at night, the film paused on the TV, the person passionately explaining a theory about the plot to a friend of the same age",
    gag: "the person holds the remote like a microphone while the friend quietly sneaks puffs from the person's bowl",
    productPlacement: "a bowl of puffs in the person's hands and an open bag at its real size on the sofa" },

  { id: "movie-future-sky-cinema", moment: "MOVIE", period: "SOMEDAY", territory: "RELAXING", sortOrder: 1, minAge: 22, maxAge: 90,
    title: "Bioskop pod zvezdama",
    description: "Krovna terasa budućnosti, providni ekran lebdi iznad grada. Mali dron učtivo donosi novu činiju Smokija.",
    prompt: "a warm rooftop terrace of the future with plants and soft lights, a transparent floating screen showing a film above a green city skyline at dusk, the person on a deep sofa with a long-time friend or partner of the same age",
    gag: "a small friendly delivery drone hovers politely next to them, bringing a refill bowl of puffs",
    productPlacement: "an open bag at its real size on the side table, next to the bowl of puffs" },
  { id: "movie-future-smart-sofa", moment: "MOVIE", period: "SOMEDAY", territory: "RELAXING", sortOrder: 2, minAge: 22, maxAge: 90,
    title: "Pametni kauč",
    description: "Kauč sam prati film i nagnuo se previše. Skoro vodoravno, ali Smoki i dalje stiže tačno u ruku.",
    prompt: "a calm living room of the future with warm wood, plants and a wall-sized screen, the person watching a film with a close friend of the same age on a high-tech sofa",
    gag: "the smart sofa has reclined far too much so the person lies almost flat, still catching a puff perfectly",
    productPlacement: "a bowl of puffs on the sofa armrest tray and an open bag at its real size on the floor beside it" },
  { id: "movie-future-film-club", moment: "MOVIE", period: "SOMEDAY", territory: "RELAXING", sortOrder: 3, minAge: 40, maxAge: 90,
    title: "Filmski klub starih drugara",
    description: "Stari drugari i dalje imaju svoje filmsko veče, sada u komšijskom klubu budućnosti. Svi nose iste stare 3D naočare iz mladosti.",
    prompt: "a cosy neighbourhood film club of the future with warm wood, plants and a soft glowing screen, the person in the front row with old friends of the same age",
    gag: "everyone wears the same old-fashioned cardboard 3D glasses from their youth, as a tradition",
    productPlacement: "a large shared bowl of puffs on the small table in the row and an open bag at its real size next to it" },

  // ---------------------------------------------------------------------------------------------------------------
  // MUSIC — Muzika
  // ---------------------------------------------------------------------------------------------------------------
  { id: "music-past-hairbrush-concert", moment: "MUSIC", period: "YESTERDAY", territory: "SOCIALIZING", sortOrder: 1, minAge: 6, maxAge: 12,
    title: "Koncert sa četkom za kosu",
    description: "Koncert u dečjoj sobi, četka za kosu je mikrofon. Ulaznica za jedinu publiku je jedan Smoki.",
    prompt: "a child's bedroom with posters and the era's music player, the child performing a song into a hairbrush as a microphone for a friend of the same age sitting on the bed",
    gag: "the friend in the audience solemnly hands over a single puff as the ticket for the show",
    productPlacement: "an open bag at its real size on the bed next to the friend" },
  { id: "music-past-radio-recording", moment: "MUSIC", period: "YESTERDAY", territory: "SOCIALIZING", sortOrder: 2, minAge: 8, maxAge: 12,
    title: "Snimanje omiljene pesme",
    description: "Čekate da pesma krene da biste je snimili. Oboje se ukočite i ućutkujete jedno drugo, Smoki zastane na pola puta.",
    prompt: "a child's room, the child and a friend of the same age crouched next to the era's radio or music player, fingers ready on the record button",
    gag: "both freeze and shush each other as the song is about to start, a puff stopped halfway to the mouth",
    productPlacement: "an open bag at its real size on the floor next to the music player" },
  { id: "music-past-school-band", moment: "MUSIC", period: "YESTERDAY", territory: "SOCIALIZING", sortOrder: 3, minAge: 6, maxAge: 12,
    title: "Proba školskog benda",
    description: "Proba sa frulom i ksilofonom posle škole. Frulaš duva iz sve snage, a drugar zapušava uši jednom rukom i jede Smoki drugom.",
    prompt: "a school music room after classes, the child and classmates of the same age rehearsing with a recorder, a xylophone and a small drum",
    gag: "one child plays the recorder with puffed-out cheeks while a friend covers one ear and eats a puff with the other hand",
    productPlacement: "an open bag at its real size on a school chair next to the music stand" },

  { id: "music-today-whose-song", moment: "MUSIC", period: "TODAY", territory: "SOCIALIZING", sortOrder: 1, minAge: 12, maxAge: 90,
    title: "Ko bira sledeću pesmu",
    description: "Druženje kod kuće, svako ima svoju pesmu. Odluku donosi onaj ko drži Smoki.",
    prompt: "a lively living room evening with friends of the same age around a record player or speaker, warm practical lights, records and a phone with a playlist on the table",
    gag: "everyone points at a different record while the person settles it by holding up a single puff like a judge's gavel",
    productPlacement: "a bowl of puffs on the table and an open bag at its real size next to the records" },
  { id: "music-today-karaoke", moment: "MUSIC", period: "TODAY", territory: "SOCIALIZING", sortOrder: 2, minAge: 12, maxAge: 90,
    title: "Karaoke veče",
    description: "Karaoke kod kuće i refren iz sveg glasa. Prijatelj diže činiju Smokija kao upaljač na koncertu.",
    prompt: "a home karaoke night in a living room with coloured lights, the person singing a chorus passionately with eyes half closed, friends of the same age around",
    gag: "a friend raises the bowl of puffs high and sways it like a lighter at a stadium concert",
    productPlacement: "the bowl of puffs in the friend's raised hand and an open bag at its real size on the sofa" },
  { id: "music-today-backstage", moment: "MUSIC", period: "TODAY", territory: "SOCIALIZING", sortOrder: 3, minAge: 16, maxAge: 90,
    title: "Iza bine",
    description: "Minut pre nastupa u malom klubu. Futrola za gitaru je otvorena, ali u njoj je Smoki, a gitara stoji uz zid.",
    prompt: "a small club backstage with a mirror framed by light bulbs, the person relaxed minutes before a gig with a bandmate of the same age",
    gag: "the open guitar case holds the bag of puffs instead of the guitar, which leans against the wall",
    productPlacement: "an open bag at its real size lying in the open guitar case" },

  { id: "music-future-jam", moment: "MUSIC", period: "SOMEDAY", territory: "SOCIALIZING", sortOrder: 1, minAge: 22, maxAge: 90,
    title: "Svirka sa starom ekipom",
    description: "Ista ekipa, isti ritual, novi instrumenti. Bubnjar drži ritam lupkajući po kesi Smokija.",
    prompt: "a warm home music studio of the future with wood panels, plants and instruments with soft light-up details, the person jamming with old bandmates of the same age",
    gag: "the drummer friend keeps the beat by gently tapping drumsticks on the bag of puffs",
    productPlacement: "an open bag at its real size on a small table next to the drum kit, with a bowl of puffs beside it" },
  { id: "music-future-kitchen-dance", moment: "MUSIC", period: "SOMEDAY", territory: "SOCIALIZING", sortOrder: 2, minAge: 22, maxAge: 90,
    title: "Ples u kuhinji",
    description: "Muzika iz nevidljivih zvučnika i ples u kuhinji budućnosti. Kuhinjski robot pleše sa vama i nosi činiju Smokija.",
    prompt: "a bright kitchen of the future with plants and calm smart appliances, music filling the room, the person dancing with a partner or close friend of the same age",
    gag: "a small kitchen robot sways along to the music while carrying the bowl of puffs",
    productPlacement: "the bowl of puffs carried by the robot and an open bag at its real size on the counter" },
  { id: "music-future-encore", moment: "MUSIC", period: "SOMEDAY", territory: "SOCIALIZING", sortOrder: 3, minAge: 40, maxAge: 90,
    title: "Još jedan bis",
    description: "Sa srebrnim pramenovima i istim osmehom, još jedan bis na maloj sceni. U prvom redu vršnjaci mašu svetlima, a Smoki čeka iza bine.",
    prompt: "a small stage of the future with soft holographic light effects, the person performing an encore, a front row of fans of the same age waving glowing lights",
    gag: "the front row waves glowing lights like at a rock concert, every fan with silver hair",
    productPlacement: "an open bag at its real size on a stool at the side of the stage next to a bottle of water" },

  // ---------------------------------------------------------------------------------------------------------------
  // GAMING — Gejming
  // ---------------------------------------------------------------------------------------------------------------
  { id: "gaming-past-console-duel", moment: "GAMING", period: "YESTERDAY", territory: "RELAXING", sortOrder: 1, minAge: 8, maxAge: 12,
    title: "Dvoboj na konzoli",
    description: "Dvoje dece na tepihu ispred televizora i konzola tog vremena. Pobednik uzima Smoki ne skidajući pogled sa ekrana.",
    prompt: "a family living room, the child and a friend of the same age sitting on the carpet in front of the TV playing the era's game console, controllers in hand",
    gag: "the friend concentrates with the tongue sticking out while the child reaches into the bowl of puffs without looking away from the screen",
    productPlacement: "a bowl of puffs on the carpet between them and an open bag at its real size beside it" },
  { id: "gaming-past-board-game", moment: "GAMING", period: "YESTERDAY", territory: "RELAXING", sortOrder: 2, minAge: 6, maxAge: 12,
    title: "Smoki kao figura",
    description: "Društvena igra za kuhinjskim stolom. Jedna figura se izgubila, pa je zamenjuje Smoki.",
    prompt: "a kitchen table with a colourful board game, the child playing with a friend or sibling of the same age",
    gag: "a single puff stands on the board as a replacement for a lost game piece, and the child moves it with great seriousness",
    productPlacement: "an open bag at its real size on the table next to the board" },
  { id: "gaming-past-under-the-blanket", moment: "GAMING", period: "YESTERDAY", territory: "RELAXING", sortOrder: 3, minAge: 8, maxAge: 12,
    title: "Igra ispod ćebeta",
    description: "Kasno je, svetla su ugašena. Ispod ćebeta se igra na ručnoj konzoli, a na jastuku su ostale mrvice Smokija.",
    prompt: "a child's bedroom at night, the child under a blanket tent playing the era's handheld game, the face lit by the small screen",
    gag: "a trail of puff crumbs on the pillow gives the secret away",
    productPlacement: "an open bag at its real size under the blanket next to the child" },

  { id: "gaming-today-couch-coop", moment: "GAMING", period: "TODAY", territory: "RELAXING", sortOrder: 1, minAge: 12, maxAge: 90,
    title: "Partija u dvoje",
    description: "Dvoje prijatelja na kauču, ista igra. U krivini se oboje nagnu na istu stranu, a činija Smokija klizi.",
    prompt: "a modern living room with a big TV showing a racing game, the person and a friend of the same age on the sofa with controllers",
    gag: "both lean hard into the same turn as the car on screen, and the bowl of puffs slides along the sofa with them",
    productPlacement: "the bowl of puffs sliding on the sofa and an open bag at its real size on the coffee table" },
  { id: "gaming-today-home-tournament", moment: "GAMING", period: "TODAY", territory: "RELAXING", sortOrder: 2, minAge: 12, maxAge: 70,
    title: "Turnir kod kuće",
    description: "Laptopovi na stolu, slušalice na ušima, svi viču. Samo pobednik mirno jede Smoki.",
    prompt: "a home gaming tournament at a big table with laptops and headsets, friends of the same age shouting at their screens",
    gag: "everyone is shouting except the person, who calmly eats a puff like an unbeatable champion",
    productPlacement: "an open bag at its real size in the middle of the table among the laptops" },
  { id: "gaming-today-old-console", moment: "GAMING", period: "TODAY", territory: "RELAXING", sortOrder: 3, minAge: 18, maxAge: 90,
    title: "Stara konzola iz kutije",
    description: "Konzola iz detinjstva izvađena iz kutije posle mnogo godina. Ozbiljno je duvaš da proradi, a prijatelj drži Smoki u pripravnosti.",
    prompt: "a living room with an open cardboard box of childhood things, the person and a friend of the same age reviving an old game console from their childhood",
    gag: "the person blows into the old game cartridge with total seriousness while the friend holds the bowl of puffs ready like a nurse in surgery",
    productPlacement: "the bowl of puffs in the friend's hands and an open bag at its real size on the box" },

  { id: "gaming-future-holo-table", moment: "GAMING", period: "SOMEDAY", territory: "RELAXING", sortOrder: 1, minAge: 22, maxAge: 90,
    title: "Holografski turnir",
    description: "Isti prijatelj, ista ljubav prema igrama. Igra se sada vodi na holografskom stolu, a prijatelj pomalo vara uz pametne naočare.",
    prompt: "a warm living room of the future with plants and soft lights, a small holographic strategy game glowing above the coffee table, the person playing with a friend of the same age",
    gag: "the friend secretly peeks at the person's moves through small smart glasses while reaching for a puff",
    productPlacement: "a bowl of puffs and an open bag at its real size at the edge of the holographic table" },
  { id: "gaming-future-vr-lounge", moment: "GAMING", period: "SOMEDAY", territory: "RELAXING", sortOrder: 2, minAge: 22, maxAge: 90,
    title: "VR salon",
    description: "Lagane VR naočare i virtuelni teniski meč. Zamah je tako jak da skoro odnese činiju Smokija.",
    prompt: "a cosy virtual reality lounge of the future with soft lighting and plants, the person and a friend of the same age wearing light VR glasses that leave the eyes visible",
    gag: "the person swings at a virtual ball and almost knocks over the bowl of puffs, which the friend catches just in time",
    productPlacement: "the bowl of puffs in the friend's hands and an open bag at its real size on a side table" },
  { id: "gaming-future-high-score", moment: "GAMING", period: "SOMEDAY", territory: "RELAXING", sortOrder: 3, minAge: 40, maxAge: 90,
    title: "Rekord iz mladosti",
    description: "Kafić sa starim automatima za igru. Na tabeli rekorda i dalje stoje vaši inicijali iz mladosti.",
    prompt: "a retro arcade cafe of the future with lovingly restored arcade machines, the person and old friends of the same age playing the games of their youth",
    gag: "the high-score screen still shows the person's initials at the top, decades later, and the friends applaud",
    productPlacement: "an open bag at its real size on top of the arcade machine, next to a bowl of puffs" },

  // ---------------------------------------------------------------------------------------------------------------
  // CHEERING — Navijanje
  // ---------------------------------------------------------------------------------------------------------------
  { id: "cheering-past-living-room-goal", moment: "CHEERING", period: "YESTERDAY", territory: "SPORT_CHEERING", sortOrder: 1, minAge: 6, maxAge: 12,
    title: "Gol u dnevnoj sobi",
    description: "Velika utakmica na televizoru i šal oko vrata. Na gol skočiš tako visoko da Smoki poleti kao konfete.",
    prompt: "a family living room during a big televised football match, the child in a plain team-coloured scarf cheering with a friend of the same age",
    gag: "the child jumps up at the goal and a handful of puffs flies up from the bowl like confetti",
    productPlacement: "the bowl of puffs in the child's hands and an open bag at its real size on the sofa" },
  { id: "cheering-past-pitch-fence", moment: "CHEERING", period: "YESTERDAY", territory: "SPORT_CHEERING", sortOrder: 2, minAge: 6, maxAge: 12,
    title: "Navijanje uz ogradu",
    description: "Lokalni teren i utakmica starije dece. Navijaš sa tablom od kartona i Smokijem u ruci.",
    prompt: "a local neighbourhood pitch on a sunny afternoon, the child and a friend of the same age sitting on a low wall by the fence watching older kids play",
    gag: "the child waves a homemade cardboard sign with the word BRAVO and a hand-drawn ball",
    productPlacement: "an open bag at its real size on the wall between the children" },
  { id: "cheering-past-sticker-swap", moment: "CHEERING", period: "YESTERDAY", territory: "SPORT_CHEERING", sortOrder: 3, minAge: 8, maxAge: 12,
    title: "Razmena sličica",
    description: "Razmena fudbalskih sličica na školskim stepenicama. Najređa sličica menja vlasnika za jedan Smoki.",
    prompt: "school steps during a break, the child and classmates of the same age trading football stickers from an album",
    gag: "the rarest sticker is being traded for a single puff, and both children shake hands on the deal",
    productPlacement: "an open bag at its real size on the step next to the sticker album" },

  { id: "cheering-today-stands", moment: "CHEERING", period: "TODAY", territory: "SPORT_CHEERING", sortOrder: 1, minAge: 12, maxAge: 90,
    title: "Na tribini",
    description: "Odlučujući trenutak utakmice. Svi su u skoku, samo kesa Smokija u tvojoj ruci stoji mirno.",
    prompt: "the stands of a football stadium on match day, the person with friends of the same age in plain team-coloured scarves, the pitch in the background",
    gag: "everyone is frozen mid-jump at the decisive moment, but the bag of puffs in the person's hand stays perfectly still and upright",
    productPlacement: "the open bag at its real size held in the person's hand" },
  { id: "cheering-today-penalty-cafe", moment: "CHEERING", period: "TODAY", territory: "SPORT_CHEERING", sortOrder: 2, minAge: 18, maxAge: 90,
    title: "Penal u kafiću",
    description: "Penal na velikom ekranu u kafiću. Prijatelj pokriva oči, a ti mirno dodaješ Smoki.",
    prompt: "a lively cafe with a big screen showing a penalty kick, the person at a table with friends of the same age",
    gag: "the friend covers both eyes in panic while the person calmly passes the bowl of puffs over",
    productPlacement: "the bowl of puffs being passed and an open bag at its real size on the table" },
  { id: "cheering-today-face-paint", moment: "CHEERING", period: "TODAY", territory: "SPORT_CHEERING", sortOrder: 3, minAge: 12, maxAge: 80,
    title: "Spremanje za utakmicu",
    description: "Pre utakmice farbate lica u boje tima. Prijatelj jede Smoki baš dok mu crtaš liniju, pa linija ispadne kriva.",
    prompt: "a living room or hallway before a match, the person painting team-colour stripes on a friend's cheek, both of the same age, scarves ready",
    gag: "the friend bites into a puff at the wrong moment and the painted stripe goes comically crooked",
    productPlacement: "an open bag at its real size in the friend's hand" },

  { id: "cheering-future-sky-lounge", moment: "CHEERING", period: "SOMEDAY", territory: "SPORT_CHEERING", sortOrder: 1, minAge: 22, maxAge: 90,
    title: "Loža budućnosti",
    description: "Stadion budućnosti sa pogledom na grad. Godine su prošle, ali na gol skačeš isto kao nekad, a prijatelj hvata činiju Smokija.",
    prompt: "a warm stadium lounge of the future with plants and a glass front overlooking the pitch and a green city skyline, the person with friends of the same age",
    gag: "the person jumps for the goal exactly like as a child while a friend catches the flying bowl of puffs in mid-air",
    productPlacement: "the bowl of puffs in the friend's hands and an open bag at its real size on the lounge table" },
  { id: "cheering-future-holo-match", moment: "CHEERING", period: "SOMEDAY", territory: "SPORT_CHEERING", sortOrder: 2, minAge: 22, maxAge: 90,
    title: "Utakmica na stolu",
    description: "Utakmica se igra kao hologram na stolu u dnevnoj sobi. Mali golman se baca tačno pored činije Smokija.",
    prompt: "a living room of the future, a live football match projected as a small hologram on the coffee table, the person cheering with friends of the same age around it",
    gag: "a tiny holographic goalkeeper dives right next to the bowl of puffs as if saving it",
    productPlacement: "the bowl of puffs on the edge of the holographic pitch and an open bag at its real size beside it" },
  { id: "cheering-future-loudest-fan", moment: "CHEERING", period: "SOMEDAY", territory: "SPORT_CHEERING", sortOrder: 3, minAge: 45, maxAge: 90,
    title: "Najglasniji navijač",
    description: "Utakmica unukove ekipe na lokalnom terenu. Najglasniji na tribini si ti, sa megafonom i Smokijem.",
    prompt: "the small stands of a local pitch of the future on a sunny day, the person cheering for a grandchild's youth team with friends of the same age",
    gag: "the person is the loudest fan in the stands, cheering through a small megaphone",
    productPlacement: "an open bag at its real size in the person's other hand" }
];

/** v1 catalog (15 scenes in three territories, age ranges agreed 2026-10-07); inactive since V2 step 2b. */
export const legacySceneCatalog: readonly LegacySceneDefinition[] = [
  // RELAXING — Trenutak za sebe
  { id: "movie-night-couch", territory: "RELAXING", sortOrder: 1, minAge: 6, maxAge: 90,
    title: "Filmsko veče na kauču",
    description: "Topla dnevna soba, omiljeni film i činija Smokija nadohvat ruke.",
    prompt: "a cosy living room in the evening, the person relaxing on a sofa under a soft blanket, the glow of a TV with a film playing",
    productPlacement: "on the sofa within reach, next to a bowl of peanut snacks" },
  { id: "music-afternoon", territory: "RELAXING", sortOrder: 2, minAge: 10, maxAge: 90,
    title: "Popodne uz muziku",
    description: "Soba ili dnevna soba, omiljene pesme i poznata opuštena atmosfera.",
    prompt: "a bright bedroom or living room in the afternoon, the person relaxing and listening to music with headphones or a speaker",
    productPlacement: "open next to the person" },
  { id: "break-from-duties", territory: "RELAXING", sortOrder: 3, minAge: 10, maxAge: 70,
    title: "Pauza od obaveza",
    description: "Učenje, fakultet ili posao; knjiga ili laptop je spušten, Smoki je na stolu.",
    prompt: "a desk with books or a laptop pushed aside, the person taking a relaxed break from studying or work",
    productPlacement: "on the desk" },
  { id: "weekend-terrace", territory: "RELAXING", sortOrder: 4, minAge: 6, maxAge: 90,
    title: "Vikend na terasi",
    description: "Sunčano popodne, fotelja ili stolice u dvorištu i otvorena kesa Smokija.",
    prompt: "a sunny weekend afternoon on a terrace or in a small garden, the person sitting in a comfortable chair",
    productPlacement: "open on the small table" },
  { id: "home-gaming", territory: "RELAXING", sortOrder: 5, minAge: 8, maxAge: 70,
    title: "Gejming kod kuće",
    description: "Predah između dve partije, kontroleri sa strane, Smoki u blizini.",
    prompt: "a living room with a TV and game controllers, the person taking a short break between two games, smiling",
    productPlacement: "on the coffee table nearby" },

  // SOCIALIZING — Sa mojim ljudima
  { id: "crew-in-front-of-school", territory: "SOCIALIZING", sortOrder: 1, minAge: 10, maxAge: 19,
    title: "Ekipa ispred škole",
    description: "Društvo na klupi ili stepenicama tokom odmora; Smoki kruži kroz ekipu.",
    prompt: "outside a school during a break, the person sitting on a bench or steps with a few friends of the same age",
    productPlacement: "being shared among the friends" },
  { id: "neighborhood-bench", territory: "SOCIALIZING", sortOrder: 2, minAge: 12, maxAge: 90,
    title: "Klupa u kraju",
    description: "Dvoje ili troje bliskih prijatelja, opušten razgovor i zajednička kesa.",
    prompt: "a bench in a familiar neighbourhood park, the person with two close friends of a similar age having a relaxed conversation",
    productPlacement: "being shared on the bench" },
  { id: "card-games-at-home", territory: "SOCIALIZING", sortOrder: 3, minAge: 10, maxAge: 90,
    title: "Kartanje kod kuće",
    description: "Karte ili društvena igra na stolu, spontan smeh i činija Smokija u sredini.",
    prompt: "a kitchen or living room table with cards or a board game, the person laughing with friends or family",
    productPlacement: "in the middle of the table next to a bowl of peanut snacks" },
  { id: "house-birthday", territory: "SOCIALIZING", sortOrder: 4, minAge: 6, maxAge: 90,
    title: "Kućni rođendan",
    description: "Neformalno slavlje, prijatelji oko stola i poznato Smoki posluženje.",
    prompt: "an informal birthday celebration at home, friends around a table with a small cake, the person in the centre",
    productPlacement: "on the table next to a bowl of peanut snacks" },
  { id: "evening-for-two", territory: "SOCIALIZING", sortOrder: 5, minAge: 18, maxAge: 90,
    title: "Veče udvoje",
    description: "Partner ili dugogodišnji prijatelj, film i zajednička činija Smokija.",
    prompt: "a calm evening at home on a sofa, the person with a partner or long-time friend watching a film",
    productPlacement: "on the coffee table next to a shared bowl of peanut snacks" },

  // SPORT_CHEERING — Zajedno navijamo
  { id: "match-in-living-room", territory: "SPORT_CHEERING", sortOrder: 1, minAge: 6, maxAge: 90,
    title: "Utakmica u dnevnoj sobi",
    description: "Društvo ispred televizora, važan trenutak i velika činija Smokija.",
    prompt: "a living room during an important televised football or basketball match, the person cheering with friends in front of the TV",
    productPlacement: "on the table next to a large bowl of peanut snacks" },
  { id: "match-in-cafe", territory: "SPORT_CHEERING", sortOrder: 2, minAge: 18, maxAge: 90,
    title: "Utakmica u kafiću",
    description: "Ekipa za stolom, pogled u ekran, zajedničko iščekivanje.",
    prompt: "a casual cafe with a big screen showing a match, the person at a table with friends, watching intently",
    productPlacement: "on the table" },
  { id: "local-stands", territory: "SPORT_CHEERING", sortOrder: 3, minAge: 8, maxAge: 80,
    title: "Tribine lokalnog terena",
    description: "Poznati teren u kraju, podrška prijateljima i Smoki posle meča.",
    prompt: "the small stands of a local neighbourhood sports field, the person cheering for friends playing",
    productPlacement: "in the person's hands while eating" },
  { id: "neighborhood-court", territory: "SPORT_CHEERING", sortOrder: 4, minAge: 8, maxAge: 60,
    title: "Basket ili fudbal u kraju",
    description: "Ekipa posle igre na klupi; pauza, priča i otvorena kesa Smokija.",
    prompt: "a neighbourhood basketball or football court after a game, the person sitting on a bench with teammates, resting and talking",
    productPlacement: "open on the bench" },
  { id: "post-match-celebration", territory: "SPORT_CHEERING", sortOrder: 5, minAge: 10, maxAge: 90,
    title: "Slavlje posle utakmice",
    description: "Spontana radost u poznatom društvu nakon važne pobede.",
    prompt: "a joyful spontaneous celebration with familiar friends right after an important win, the person in the middle of the group",
    productPlacement: "in the person's hand" }
];

export type SceneAgeRule = Pick<SceneDefinition, "minAge" | "maxAge">;

export function isSceneAvailableAtAge(scene: SceneAgeRule, age: number): boolean {
  return age >= scene.minAge && age <= scene.maxAge;
}

export function filterScenesByAge<T extends SceneAgeRule>(scenes: readonly T[], age: number): T[] {
  return scenes.filter((scene) => isSceneAvailableAtAge(scene, age));
}

/** v2 scene by id (undefined for v1 scenes and unknown ids). */
export function findScene(id: string): SceneDefinition | undefined {
  return sceneCatalog.find((scene) => scene.id === id);
}

/** Any scene by id, v2 or v1, for prompts of older photos. */
export function findAnyScene(id: string): SceneDefinition | LegacySceneDefinition | undefined {
  return findScene(id) ?? legacySceneCatalog.find((scene) => scene.id === id);
}

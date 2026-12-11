/**
 * The public price pages (/kostos/): what a job usually costs, from the quotes
 * of price-examples.json.
 *
 * A row of the dataset is the lowest quote one customer got from the garages
 * for one job on their own car, net of VAT (scripts/build-price-examples.ts).
 * The pages do not list those quotes (product rule: the site does not publish
 * every price ever given). They show one figure per job, brand or model, the
 * «συνήθως από»: the lower end of what was usually quoted (`typicalFrom`), not
 * the single cheapest quote, which is one old car and nobody's usual price.
 *
 * A figure is only shown where there are enough quotes to call it usual
 * (`MIN_QUOTES_FOR_PRICE`); a car below that has no figure and no page.
 *
 * Only jobs worth a customer's search and ours get pages (product rule: the
 * jobs under about 100€ — oil, a/c, sensors — are not worth it).
 *
 * Model names come from the allowlist in src/data/price-catalog-cars.ts, never
 * from the dataset's hand-typed labels.
 */
import dataset from '@/data/price-examples.json'
import { CATALOG_BRANDS } from '@/data/price-catalog-cars'
import { EXAMPLES } from '@/lib/price-lookup'

export interface GuideSection {
  title: string
  paragraphs: string[]
  /** A bulleted list after the paragraphs. */
  points?: string[]
}

export interface CatalogFaq {
  question: string
  answer: string
}

/** A job with a page of its own. */
export interface CatalogJob {
  /** The request-form category whose quotes these are. */
  category: string
  /** URL segment. */
  slug: string
  /** The job as people search for it. */
  name: string
  /** The same, inside a sentence. */
  phrase: string
  /** What else people call it, for the lead and the description. */
  alias?: string
  icon: string
  /**
   * Whether the figure is also given per brand and model. It is where the car
   * decides the price (a clutch, a timing belt); for paintwork the damage and
   * the size of the job decide it, and a figure per model would mean nothing.
   */
  byCar: boolean
  /** Why the price is not the same on every car. */
  priceFactors: string
  /** What people ask about the job before they ask what it costs. */
  guide: GuideSection[]
  /** The guide's short answers, for the page's questions. */
  faqs: CatalogFaq[]
}

export const CATALOG_JOBS: CatalogJob[] = [
  {
    category: 'symplektis',
    slug: 'allagi-symplekti',
    name: 'Αλλαγή συμπλέκτη',
    phrase: 'αλλαγή συμπλέκτη',
    alias: 'σετ δίσκο πλατό',
    icon: 'settings',
    byCar: true,
    priceFactors:
      'Το σετ δεν κοστίζει το ίδιο σε κάθε αυτοκίνητο και η δουλειά δεν είναι η ίδια: στα τετρακίνητα χρειάζεται περισσότερη, και όπου πρέπει να αλλαχτεί και το βολάν διπλής μάζας ανεβαίνει το κόστος των ανταλλακτικών. Γι’ αυτό το κόστος δίνεται ανά μάρκα και μοντέλο και όχι ως ένα ποσό για όλα.',
    guide: [
      {
        title: 'Τι περιλαμβάνει το σετ συμπλέκτη',
        paragraphs: [
          'Το σετ είναι τρία κομμάτια που αλλάζονται μαζί: ο δίσκος, το πλατό και το ρουλεμάν. Η περισσότερη δουλειά είναι να κατέβει το κιβώτιο, γι’ αυτό δεν αξίζει να αλλαχτεί μόνο το ένα από τα τρία.',
          'Σε ορισμένα αυτοκίνητα το ρουλεμάν είναι υδραυλικό και αλλάζεται μαζί με το σετ. Αν το αυτοκίνητο έχει βολάν διπλής μάζας και έχει φθαρεί, αλλάζεται κι αυτό και χρεώνεται επιπλέον. Το συνεργείο γράφει στην προσφορά του τι ακριβώς περιλαμβάνει.',
        ],
      },
      {
        title: 'Πότε θέλει αλλαγή ο συμπλέκτης',
        paragraphs: ['Τα πιο συνηθισμένα σημάδια ότι ο συμπλέκτης έχει φθαρεί:'],
        points: [
          'Πατινάρει: οι στροφές ανεβαίνουν χωρίς το αυτοκίνητο να επιταχύνει ανάλογα, κυρίως σε ανηφόρα ή με φορτίο.',
          'Το πεντάλ «πιάνει» πολύ ψηλά, σχεδόν στο τέλος της διαδρομής του.',
          'Οι ταχύτητες μπαίνουν δύσκολα ή «γρατζουνάνε».',
          'Το αυτοκίνητο τρέμει όταν ξεκινά από στάση.',
          'Ακούγεται θόρυβος όταν πατάς ή αφήνεις το πεντάλ.',
          'Μυρίζει καμένο μετά από ζόρισμα.',
        ],
      },
      {
        title: 'Κάθε πότε αλλάζει',
        paragraphs: [
          'Ο συμπλέκτης δεν αλλάζει σε συγκεκριμένα χιλιόμετρα, όπως ο ιμάντας χρονισμού: αλλάζει όταν φθαρεί. Πόσο θα κρατήσει εξαρτάται κυρίως από την οδήγηση. Η κίνηση στην πόλη, τα ξεκινήματα σε ανηφόρα και το πόδι που ξεκουράζεται στο πεντάλ τον φθείρουν πιο γρήγορα.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Τι περιλαμβάνει η αλλαγή συμπλέκτη;',
        answer:
          'Συνήθως ολόκληρο το σετ: δίσκο, πλατό και ρουλεμάν. Αν χρειάζεται αλλαγή και το βολάν διπλής μάζας, χρεώνεται επιπλέον. Το συνεργείο γράφει στην προσφορά του τι περιλαμβάνει.',
      },
      {
        question: 'Πώς καταλαβαίνω ότι θέλει αλλαγή ο συμπλέκτης;',
        answer:
          'Όταν πατινάρει (ανεβαίνουν οι στροφές χωρίς να επιταχύνει το αυτοκίνητο), όταν το πεντάλ πιάνει πολύ ψηλά, όταν οι ταχύτητες μπαίνουν δύσκολα, όταν το αυτοκίνητο τρέμει στο ξεκίνημα ή όταν μυρίζει καμένο μετά από ζόρισμα.',
      },
    ],
  },
  {
    category: 'imantas',
    slug: 'allagi-imanta-xronismou',
    name: 'Αλλαγή ιμάντα χρονισμού',
    phrase: 'αλλαγή ιμάντα χρονισμού',
    icon: 'conveyor_belt',
    byCar: true,
    priceFactors:
      'Ο κινητήρας καθορίζει πόση δουλειά χρειάζεται. Όπου ο ιμάντας δουλεύει μέσα στο λάδι, όπως στον 1.0 EcoBoost της Ford και στον 1.2 PureTech των Peugeot και Citroën, η αλλαγή είναι πολύ ακριβότερη από έναν ιμάντα που δουλεύει στεγνός. Γι’ αυτό το κόστος δίνεται ανά μάρκα και μοντέλο.',
    guide: [
      {
        title: 'Τι αλλάζεται μαζί με τον ιμάντα',
        paragraphs: [
          'Μαζί με τον ιμάντα αλλάζονται οι τεντωτήρες και τα ρουλεμάν του, που πωλούνται ως σετ. Όπου η αντλία νερού παίρνει κίνηση από τον ίδιο ιμάντα, συνήθως αλλάζεται κι αυτή: η δουλειά για να φτάσει κανείς εκεί είναι η ίδια, και μια αντλία που θα χαλάσει αργότερα σημαίνει να ξαναγίνει από την αρχή.',
        ],
      },
      {
        title: 'Κάθε πότε αλλάζει ο ιμάντας χρονισμού',
        paragraphs: [
          'Το διάστημα το ορίζει ο κατασκευαστής για κάθε κινητήρα, σε χιλιόμετρα ή σε χρόνια, όποιο έρθει πρώτο, και είναι γραμμένο στο βιβλίο service του αυτοκινήτου. Ένα αυτοκίνητο που κάνει λίγα χιλιόμετρα θέλει αλλαγή λόγω ηλικίας: το λάστιχο του ιμάντα γερνά ακόμη κι όταν δεν δουλεύει.',
          'Δεν έχουν όλοι οι κινητήρες ιμάντα. Όσοι έχουν καδένα (αλυσίδα) χρονισμού δεν τη χρειάζονται αλλαγμένη σε τακτό διάστημα.',
        ],
      },
      {
        title: 'Γιατί δεν αξίζει να καθυστερήσει',
        paragraphs: [
          'Ο ιμάντας συνήθως δεν προειδοποιεί πριν σπάσει. Στους περισσότερους κινητήρες, αν σπάσει εν κινήσει, οι βαλβίδες χτυπούν στα πιστόνια και η επισκευή κοστίζει πολλαπλάσια από την αλλαγή του. Αν αγόρασες μεταχειρισμένο και δεν ξέρεις πότε άλλαξε τελευταία φορά, είναι από τα πρώτα που αξίζει να γίνουν.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Κάθε πότε αλλάζει ο ιμάντας χρονισμού;',
        answer:
          'Στα χιλιόμετρα ή στα χρόνια που ορίζει ο κατασκευαστής για τον κινητήρα, όποιο έρθει πρώτο· είναι γραμμένα στο βιβλίο service. Ένα αυτοκίνητο με λίγα χιλιόμετρα θέλει αλλαγή λόγω ηλικίας.',
      },
      {
        question: 'Αλλάζεται και η αντλία νερού;',
        answer:
          'Όπου η αντλία νερού παίρνει κίνηση από τον ιμάντα χρονισμού, συνήθως ναι, μαζί με τους τεντωτήρες. Το συνεργείο γράφει στην προσφορά του τι περιλαμβάνει.',
      },
    ],
  },
  {
    category: 'oliki-vafi',
    slug: 'oliki-vafi-aftokinitou',
    name: 'Ολική βαφή αυτοκινήτου',
    phrase: 'ολική βαφή αυτοκινήτου',
    icon: 'format_paint',
    byCar: false,
    priceFactors:
      'Το κόστος το καθορίζουν το μέγεθος του αμαξώματος, η κατάστασή του και το αν αλλάζει το χρώμα. Ένα βαν ή ένα μεγάλο αυτοκίνητο έχει περισσότερη επιφάνεια. Βαθουλώματα και σκουριές πρέπει να φτιαχτούν πριν από τη βαφή, και αυτή η δουλειά του φανοποιού συνήθως χρεώνεται χωριστά.',
    guide: [
      {
        title: 'Ίδιο χρώμα ή αλλαγή χρώματος',
        paragraphs: [
          'Όταν το αυτοκίνητο ξαναβάφεται στο χρώμα που έχει, βάφεται το εξωτερικό του. Όταν αλλάζει χρώμα, για να μη φαίνεται το παλιό πρέπει να βαφτούν και όσα φαίνονται όταν ανοίγουν οι πόρτες, το καπό και το πορτμπαγκάζ. Αυτό σημαίνει περισσότερο λύσιμο και περισσότερη δουλειά, άρα υψηλότερη τιμή.',
        ],
      },
      {
        title: 'Τι να ρωτήσεις πριν συμφωνήσεις',
        paragraphs: ['Δύο προσφορές για ολική βαφή συγκρίνονται μόνο όταν ξέρεις τι περιλαμβάνει η καθεμία:'],
        points: [
          'Αν είναι μέσα στην τιμή η προετοιμασία: τρίψιμο, στοκάρισμα, αστάρι.',
          'Αν λύνονται προφυλακτήρες, φανάρια, χερούλια και λάστιχα ή απλώς καλύπτονται.',
          'Αν περιλαμβάνεται η επισκευή σε βαθουλώματα και σκουριές ή χρεώνεται χωριστά.',
          'Τι υλικά χρησιμοποιούνται και αν το χρώμα είναι απλό, μεταλλικό ή περλέ.',
          'Πόσες ημέρες θα μείνει το αυτοκίνητο στο συνεργείο.',
        ],
      },
      {
        title: 'Στείλε φωτογραφίες',
        paragraphs: [
          'Η τιμή μιας βαφής βγαίνει από την κατάσταση του αμαξώματος, και αυτή φαίνεται μόνο σε φωτογραφία. Στο αίτημα για βαφή ανεβάζεις φωτογραφίες του αυτοκινήτου, ώστε τα συνεργεία να σου απαντήσουν για αυτό που έχεις και όχι στα τυφλά.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Κοστίζει περισσότερο η αλλαγή χρώματος;',
        answer:
          'Ναι. Για να μη φαίνεται το παλιό χρώμα βάφονται και όσα φαίνονται όταν ανοίγουν οι πόρτες, το καπό και το πορτμπαγκάζ, που σημαίνει περισσότερο λύσιμο και περισσότερη δουλειά.',
      },
      {
        question: 'Περιλαμβάνεται η φανοποιία στην τιμή της βαφής;',
        answer:
          'Όχι απαραίτητα. Βαθουλώματα και σκουριές πρέπει να φτιαχτούν πριν από τη βαφή και συνήθως χρεώνονται χωριστά. Ρώτα το συνεργείο τι περιλαμβάνει η προσφορά του πριν την αποδεχτείς.',
      },
    ],
  },
  {
    category: 'meriki-vafi',
    slug: 'meriki-vafi-aftokinitou',
    name: 'Μερική βαφή αυτοκινήτου',
    phrase: 'μερική βαφή αυτοκινήτου',
    icon: 'brush',
    byCar: false,
    priceFactors:
      'Το κόστος το καθορίζουν το πόσα κομμάτια βάφονται (πόρτα, φτερό, καπό, προφυλακτήρας, οροφή) και το τι υπάρχει από κάτω. Μια γρατζουνιά θέλει μόνο βαφή· ένα βαθούλωμα θέλει πρώτα φανοποιό. Στα μεταλλικά και στα περλέ χρώματα το βαμμένο κομμάτι συχνά «σβήνεται» και στα διπλανά του για να μη φαίνεται διαφορά, που είναι επιπλέον δουλειά.',
    guide: [
      {
        title: 'Τι είναι η μερική βαφή',
        paragraphs: [
          'Μερική είναι η βαφή ενός ή περισσότερων κομματιών του αμαξώματος, όχι ολόκληρου του αυτοκινήτου: μια πόρτα μετά από γρατζουνιά, ένας προφυλακτήρας, ένα φτερό, το καπό ή η οροφή που έχει ξεθωριάσει από τον ήλιο. Η τιμή δίνεται για τη συγκεκριμένη ζημιά, γι’ αυτό από δουλειά σε δουλειά διαφέρει πολύ.',
        ],
      },
      {
        title: 'Πώς ταιριάζει το χρώμα',
        paragraphs: [
          'Το χρώμα φτιάχνεται με τον κωδικό του αυτοκινήτου, αλλά η βαφή που έχει πάνω του έχει αλλάξει με τα χρόνια και τον ήλιο. Γι’ αυτό ο βαφέας δοκιμάζει την απόχρωση πριν βάψει και, όπου χρειάζεται, «σβήνει» το χρώμα στα διπλανά κομμάτια.',
        ],
      },
      {
        title: 'Στείλε φωτογραφίες της ζημιάς',
        paragraphs: [
          'Στο αίτημα για βαφή ανεβάζεις φωτογραφίες της ζημιάς και του σημείου γύρω της. Με αυτές το συνεργείο βλέπει πόσα κομμάτια πιάνει και αν θέλει φανοποιό, και σου δίνει τιμή για τη δική σου περίπτωση.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Θα φαίνεται διαφορά στο χρώμα;',
        answer:
          'Ο βαφέας φτιάχνει το χρώμα με τον κωδικό του αυτοκινήτου και δοκιμάζει την απόχρωση πριν βάψει. Στα μεταλλικά και στα περλέ, για να μη φαίνεται διαφορά, συχνά «σβήνει» το χρώμα και στα διπλανά κομμάτια.',
      },
      {
        question: 'Γιατί διαφέρουν τόσο οι τιμές στη μερική βαφή;',
        answer:
          'Γιατί κάθε δουλειά είναι άλλη: μετρά πόσα κομμάτια βάφονται, αν από κάτω υπάρχει βαθούλωμα που θέλει φανοποιό και τι χρώμα έχει το αυτοκίνητο. Γι’ αυτό το συνεργείο δίνει τιμή αφού δει φωτογραφίες της ζημιάς.',
      },
    ],
  },
]

/** A job, a brand or a model gets a figure from this many quotes: fewer is not a «συνήθως». */
export const MIN_QUOTES_FOR_PRICE = 5

/**
 * The «συνήθως από»: the lower quartile of the quotes, as one of the quotes
 * themselves (nearest rank). At least three quotes in four were this much or
 * more, which is how the pages explain it. The lowest quote of all is not
 * used: it is one car, usually an old one, and nobody's usual price.
 */
export function typicalFrom(prices: number[]): number {
  const sorted = [...prices].sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length / 4) - 1]
}

export interface CatalogModelEntry {
  name: string
  /** URL segment under the job: brand and model together, "toyota-yaris". */
  slug: string
  brandName: string
  /** The dataset's brand key. */
  brandKey: string
  quoteCount: number
  /** The «συνήθως από», € net of VAT. */
  from: number
  /** Model years the quotes were for, when the sheet had them. */
  yearFrom: number | null
  yearTo: number | null
}

export interface CatalogBrandEntry {
  /** The dataset's brand key. */
  key: string
  name: string
  slug: string
  quoteCount: number
  from: number
  /** Its models that have a figure, most quotes first. */
  models: CatalogModelEntry[]
}

export interface CatalogJobEntry {
  job: CatalogJob
  quoteCount: number
  from: number
  /** Brands with a figure, most quotes first; empty when the job is not given by car. */
  brands: CatalogBrandEntry[]
}

const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

function buildJob(job: CatalogJob): CatalogJobEntry {
  const quotes = EXAMPLES.filter((e) => e.c === job.category)
  const brands: CatalogBrandEntry[] = []

  for (const [key, brand] of job.byCar ? Object.entries(CATALOG_BRANDS) : []) {
    // The brand's figure counts every quote under the brand, whatever the sheet
    // wrote as the model: no model name is printed for it.
    const ofBrand = quotes.filter((e) => e.b === key)
    if (ofBrand.length < MIN_QUOTES_FOR_PRICE) continue

    const models: CatalogModelEntry[] = []
    for (const model of brand.models) {
      const ofModel = ofBrand.filter((e) => model.keys.includes(e.m))
      if (ofModel.length < MIN_QUOTES_FOR_PRICE) continue
      const years = ofModel.map((e) => e.y).filter((y): y is number => y !== null)
      models.push({
        name: model.name,
        slug: `${brand.slug}-${model.slug ?? slugOf(model.name)}`,
        brandName: brand.name,
        brandKey: key,
        quoteCount: ofModel.length,
        from: typicalFrom(ofModel.map((e) => e.p)),
        yearFrom: years.length ? Math.min(...years) : null,
        yearTo: years.length ? Math.max(...years) : null,
      })
    }
    models.sort((a, b) => b.quoteCount - a.quoteCount || a.name.localeCompare(b.name))

    brands.push({
      key,
      name: brand.name,
      slug: brand.slug,
      quoteCount: ofBrand.length,
      from: typicalFrom(ofBrand.map((e) => e.p)),
      models,
    })
  }

  brands.sort((a, b) => b.quoteCount - a.quoteCount || a.name.localeCompare(b.name))
  return { job, quoteCount: quotes.length, from: typicalFrom(quotes.map((e) => e.p)), brands }
}

// The dataset is a file of the build, so the catalogue is built once per server.
const CATALOG: CatalogJobEntry[] = CATALOG_JOBS.map(buildJob).filter(
  (entry) => entry.quoteCount >= MIN_QUOTES_FOR_PRICE
)

export const getCatalog = (): CatalogJobEntry[] => CATALOG

export const getCatalogJob = (jobSlug: string): CatalogJobEntry | undefined =>
  CATALOG.find((entry) => entry.job.slug === jobSlug)

/** The job's models with a page, most quotes first. */
export const modelsOf = (entry: CatalogJobEntry): CatalogModelEntry[] =>
  entry.brands.flatMap((brand) => brand.models).sort((a, b) => b.quoteCount - a.quoteCount || a.from - b.from)

export function getCatalogModel(jobSlug: string, carSlug: string) {
  const entry = getCatalogJob(jobSlug)
  const brand = entry?.brands.find((b) => b.models.some((m) => m.slug === carSlug))
  const model = brand?.models.find((m) => m.slug === carSlug)
  return entry && brand && model ? { entry, brand, model } : undefined
}

/** The same model's page under the other jobs, for the links between them. */
export function sameModelElsewhere(jobSlug: string, carSlug: string) {
  return CATALOG.filter((entry) => entry.job.slug !== jobSlug).flatMap((entry) => {
    const found = getCatalogModel(entry.job.slug, carSlug)
    return found ? [{ job: entry.job, model: found.model }] : []
  })
}

/** Every price page's path, with its trailing slash. */
export function catalogPaths(): string[] {
  const paths = ['/kostos/']
  for (const entry of CATALOG) {
    paths.push(`/kostos/${entry.job.slug}/`)
    for (const model of modelsOf(entry)) paths.push(`/kostos/${entry.job.slug}/${model.slug}/`)
  }
  return paths
}

// ─────────────────────────────────────────────────────────── what the pages say about the data

/** The day the dataset was built from the sheets. */
export const QUOTES_DATE = dataset.generatedAt

/** The years the quotes were given in: the build keeps `yearsWindow` years back from that day. */
export const QUOTES_PERIOD = (() => {
  const year = new Date(QUOTES_DATE).getUTCFullYear()
  return `${year - dataset.yearsWindow}–${year}`
})()

export const quotesLabel = (n: number) => (n === 1 ? '1 προσφορά' : `${n} προσφορές`)

/** "1999–2014", "2008", or nothing when no quote of the model carried a year. */
export function modelYears(model: CatalogModelEntry): string {
  if (model.yearFrom === null || model.yearTo === null) return ''
  return model.yearFrom === model.yearTo ? `${model.yearFrom}` : `${model.yearFrom}–${model.yearTo}`
}

/**
 * The request form's own brand keys (CarBrandModelSelector's `carBrands`). A
 * brand it lists is handed over by key and opens in its picker; any other goes
 * as text and lands in the form's «Άλλο» field.
 */
const FORM_BRAND_KEYS = new Set([
  'toyota', 'volkswagen', 'bmw', 'mercedes', 'audi', 'ford', 'opel', 'peugeot', 'renault', 'nissan',
  'hyundai', 'kia', 'honda', 'mazda', 'suzuki', 'seat', 'skoda', 'fiat', 'alfaromeo', 'citroen',
  'mitsubishi', 'volvo', 'dacia', 'chevrolet',
])

export function formBrand(brandKey: string, brandName: string): string {
  const key = brandKey === 'alfa' ? 'alfaromeo' : brandKey
  return FORM_BRAND_KEYS.has(key) ? key : brandName
}

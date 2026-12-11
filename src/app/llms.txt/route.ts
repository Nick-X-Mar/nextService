import { getAllOffers, type Offer } from '@/lib/offers'
import { SITE_URL } from '@/lib/site-url'
import { QUOTES_PERIOD, getCatalog, modelsLabel, modelsWithPages, quotesLabel } from '@/lib/price-catalog'
import { withPlusVat } from '@/utils/vat'

/**
 * /llms.txt — the site described for AI assistants and their crawlers, which
 * the root layout links to.
 *
 * It was a file in public/, with the jobs and their prices typed in. The admin
 * adds and reprices jobs, so the file told an assistant about five jobs while the
 * site showed six. The jobs now come from where the pages read them; the rest
 * is copy, and changes here.
 *
 * Regenerated like the pages that list the jobs, and by `revalidateOfferPages()`
 * on every admin write.
 */
export const dynamic = 'force-static'
export const revalidate = 60

/** How many of a job's most-quoted models are listed by name. */
const LISTED_MODELS = 10

/** The price pages (/kostos/), from the same catalogue the pages are built from. */
const priceLines = () =>
  getCatalog()
    .map((entry) => {
      const base = `${SITE_URL}/kostos/${entry.job.slug}/`
      const models = modelsWithPages(entry)
        .slice(0, LISTED_MODELS)
        .map((model) => `  - [${entry.job.name} ${model.brandName} ${model.name} — ${quotesLabel(model.quotes.length)}, από ${withPlusVat(`${model.from}€`)}](${base}${model.brandSlug}/${model.slug}/)`)
      return [
        `- [${entry.job.name} — ${quotesLabel(entry.quoteCount)} σε ${modelsLabel(entry.modelCount)}, από ${withPlusVat(`${entry.from}€`)}](${base})`,
        ...models,
      ].join('\n')
    })
    .join('\n')

const text = (jobs: Offer[]) => `# NextService

> Πλατφόρμα συνεργείων αυτοκινήτου στην Αττική. NextService is a Greek car service platform connecting vehicle owners with vetted garages: customers submit service requests with vehicle details and photos, receive offers from local garages, chat in real-time, and book online. Completed jobs are published with the real price a garage charged for that specific car, as a reference point — they are not a fixed price list.

## Τι προσφέρουμε / What we offer

- **Δωρεάν αιτήματα service** — Στέλνετε στοιχεία οχήματος και εργασία, και λαμβάνετε προσφορές από συνεργεία που εξυπηρετούν την περιοχή σας.
- **Ολοκληρωμένες εργασίες** — Πραγματικές τιμές από εργασίες που έγιναν μέσω της πλατφόρμας, σε συγκεκριμένα αυτοκίνητα: ${jobs.map((o) => `${o.title} ${o.price} (${o.subtitle})`).join(', ')}, όλες χωρίς ΦΠΑ. Περιλάμβαναν εργασία και επώνυμα ανταλλακτικά. Δεν είναι τιμοκατάλογος ούτε τυποποιημένα πακέτα — για άλλο όχημα η τιμή διαφέρει.
- **Real-time chat** με τα συνεργεία για διευκρινίσεις πριν την κράτηση.
- **Δωρεάν για τους πελάτες** — εγγραφή, αιτήματα, συνομιλία και κράτηση δεν χρεώνονται. Το NextService δεν εισπράττει χρήματα από τον πελάτη· η εργασία πληρώνεται απευθείας στο συνεργείο. Για τα συνεργεία δεν υπάρχει μηνιαία συνδρομή ούτε κόστος ανά click.
- **Κάλυψη** — Συνεργεία στην Αττική. Αιτήματα γίνονται δεκτά από οποιαδήποτε περιοχή, και απαντούν όσα συνεργεία μπορούν να εξυπηρετήσουν.

## Για ποιους / For whom

- **Ιδιοκτήτες αυτοκινήτων** που θέλουν να συγκρίνουν τιμές από πολλά συνεργεία πριν δώσουν εργασία.
- **Επαγγελματικά συνεργεία** που θέλουν νέους πελάτες χωρίς διαφημιστικό κόστος ανά click.

## Κύριες σελίδες / Key pages

- [Αρχική / Home](${SITE_URL}/) — Ολοκληρωμένες εργασίες με πραγματικές τιμές, και αποστολή αιτήματος service.
- [Σχετικά / About](${SITE_URL}/about/) — Τι είναι το NextService, πώς λειτουργεί, πώς ελέγχονται τα συνεργεία.
- [Κόστος εργασιών / Prices by car model](${SITE_URL}/kostos/) — Οι προσφορές που έδωσαν συνεργεία, ανά εργασία, μοντέλο, έτος και κινητήρα.
- [Συχνές ερωτήσεις / FAQ](${SITE_URL}/faq/) — Τιμές, χρόνοι απάντησης, ανταλλακτικά, εγγύηση, ακυρώσεις.
- [Περιοχές / Locations](${SITE_URL}/locations/) — Συνεργεία ανά περιοχή.
- [Εγγραφή συνεργείου / Register as garage](${SITE_URL}/register-professional/) — Onboarding για επαγγελματίες.
- [Επικοινωνία / Contact](${SITE_URL}/contact/)
- [Σύνδεση / Login](${SITE_URL}/login/)
- [Πολιτική απορρήτου / Privacy](${SITE_URL}/privacy/)
- [Όροι χρήσης / Terms](${SITE_URL}/terms/)

## Ολοκληρωμένες εργασίες / Completed jobs

Πραγματικές εργασίες που έγιναν μέσω NextService, με την τιμή που δόθηκε για το συγκεκριμένο αυτοκίνητο. Ενδεικτικές — δεν αποτελούν τιμοκατάλογο.

${jobs.map((o) => `- [${o.title} — ${withPlusVat(o.price)}, ${o.subtitle}](${SITE_URL}/offer/${o.slug}/)`).join('\n')}

## Κόστος εργασιών ανά μοντέλο / Prices by car model

Οι προσφορές που έδωσαν συνεργεία σε πελάτες του NextService την περίοδο ${QUOTES_PERIOD}: για κάθε αίτημα η χαμηλότερη προσφορά που πήρε ο πελάτης, με το μοντέλο, το έτος και τον κινητήρα του αυτοκινήτου του. Όλες χωρίς ΦΠΑ. Καμία τιμή δεν είναι υπολογισμένη ή μέσος όρος, και δεν αποτελούν τιμοκατάλογο: «από» σημαίνει τη χαμηλότερη προσφορά που δόθηκε για το μοντέλο.

${priceLines()}

## Περιοχές / Areas covered

- [Κέντρο Αθήνας](${SITE_URL}/location/athens-center/) — Παγκράτι, Αμπελόκηποι, Κυψέλη, Εξάρχεια, Κουκάκι, Πετράλωνα, Ζωγράφου.
- [Βόρεια Προάστια](${SITE_URL}/location/north-athens/) — Μαρούσι, Κηφισιά, Χαλάνδρι, Αγία Παρασκευή, Νέα Ιωνία, Χολαργός.
- [Νότια Προάστια](${SITE_URL}/location/notia-proastia/) — Ηλιούπολη, Δάφνη, Νέα Σμύρνη, Καλλιθέα, Άλιμος, Γλυφάδα.
- [Δυτικά Προάστια](${SITE_URL}/location/dititka-proastia/) — Περιστέρι, Αιγάλεω, Ίλιον, Πετρούπολη, Χαϊδάρι.
- [Πειραιάς](${SITE_URL}/location/peiraias/) — Πειραιάς, Νίκαια, Κορυδαλλός, Δραπετσώνα, Πέραμα.

## Πώς λειτουργεί / How it works

1. Ο πελάτης συμπληρώνει στοιχεία οχήματος (μάρκα, μοντέλο, έτος, καύσιμο) και περιγράφει την εργασία ή τη βλάβη, με προαιρετικές φωτογραφίες.
2. Συνεργεία της περιοχής λαμβάνουν το αίτημα και απαντούν με προσφορά: τιμή, τύπος ανταλλακτικών, διαθέσιμη ημερομηνία.
3. Ο πελάτης συνομιλεί με τα συνεργεία μέσα από την πλατφόρμα και επιλέγει προσφορά.
4. Κλείνεται ραντεβού. Η πληρωμή της εργασίας γίνεται απευθείας στο συνεργείο.

## Συχνές ερωτήσεις / Common questions

- **Είναι δωρεάν;** Ναι, για τους ιδιοκτήτες οχημάτων. Η εγγραφή, τα αιτήματα, η συνομιλία και η κράτηση δεν χρεώνονται. Η εργασία πληρώνεται απευθείας στο συνεργείο.
- **Είναι σταθερές οι τιμές που βλέπω στις ολοκληρωμένες εργασίες;** Όχι. Είναι η τιμή που δόθηκε τότε για εκείνο το συγκεκριμένο αυτοκίνητο και δημοσιεύεται για να πάρει ο πελάτης μια ιδέα του κόστους. Για άλλο όχημα η τιμή μπορεί να διαφέρει· δεσμευτική είναι μόνο η προσφορά που λαμβάνει ο πελάτης στο δικό του αίτημα.
- **Πόσο γρήγορα έρχονται προσφορές;** Το αίτημα φτάνει στα συνεργεία αμέσως και ειδοποιούνται με email· ο χρόνος απάντησης εξαρτάται από το κάθε συνεργείο.
- **Χάνω την εργοστασιακή εγγύηση σε ανεξάρτητο συνεργείο;** Όχι, εφόσον τηρηθούν οι προδιαγραφές του κατασκευαστή και χρησιμοποιηθούν ανταλλακτικά αντίστοιχης ποιότητας (ευρωπαϊκός κανονισμός για τον ανταγωνισμό στον κλάδο αυτοκινήτου).
- **Πώς ελέγχονται τα συνεργεία;** Εγγραφή με ΑΦΜ, αρμόδια ΔΟΥ και στοιχεία επιχείρησης, τα οποία ελέγχονται πριν την ενεργοποίηση του λογαριασμού.

## Γλώσσες / Languages

Ελληνικά (el-GR). UI και επικοινωνία στα Ελληνικά.

## Επικοινωνία / Contact

info@nextservice.gr
`

export async function GET() {
  return new Response(text(await getAllOffers()), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

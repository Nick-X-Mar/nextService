/**
 * The cars the public price pages (/kostos/) may name.
 *
 * price-examples.json is built from spreadsheets filled by hand, so a model is
 * written every way it can be ("modeo", "Megan", "gets", "Qusuai") and some
 * cells carry more than the car: "Clio Viber Charitou", "Matize Γιώργος",
 * "2400 Ed1 Δημοσθένης". The price lookup only matches keys and never prints
 * them; these pages print names, so they print only what is listed here.
 *
 * Each brand is keyed by the dataset's canonical brand (`b`); each model lists
 * the canonical model keys (`m`) that are that model. A quote whose key is not
 * listed stays out of the pages — a dropped quote costs one row, a wrong name
 * or somebody's surname in a page title costs far more. After rebuilding the
 * dataset, `npx tsx scripts/price-catalog-report.ts` prints the keys that are
 * not listed yet.
 */
export interface CatalogModel {
  /** The model as the page writes it. */
  name: string
  /** Dataset model keys (`m`) that are this model. */
  keys: string[]
  /** URL segment, when the name does not make one by itself. */
  slug?: string
}

export interface CatalogBrand {
  name: string
  slug: string
  models: CatalogModel[]
}

const m = (name: string, keys: string[], slug?: string): CatalogModel => ({ name, keys, slug })

export const CATALOG_BRANDS: Record<string, CatalogBrand> = {
  alfa: {
    name: 'Alfa Romeo', slug: 'alfa-romeo',
    models: [m('146', ['146']), m('147', ['147']), m('156', ['156']), m('MiTo', ['mito'])],
  },
  audi: {
    name: 'Audi', slug: 'audi',
    models: [m('A1', ['a1']), m('A4', ['a4', 'a4b6', 'a4quatro'])],
  },
  bmw: {
    name: 'BMW', slug: 'bmw',
    models: [
      m('Σειρά 3', ['316e36', '320i', 'e36', 'e36coupem44', 'e46', 'e92coupe'], 'seira-3'),
      m('Σειρά 5', ['e34'], 'seira-5'),
      m('X3', ['x3']),
    ],
  },
  chevrolet: {
    name: 'Chevrolet', slug: 'chevrolet',
    models: [m('Aveo', ['aveo']), m('Cruze', ['cruize']), m('Lacetti', ['lacey']), m('Matiz', ['matz']), m('Spark', ['spark'])],
  },
  chrysler: {
    name: 'Chrysler', slug: 'chrysler',
    models: [m('PT Cruiser', ['ptcruiser'])],
  },
  citroen: {
    name: 'Citroën', slug: 'citroen',
    models: [
      m('C1', ['c1']), m('C2', ['c2']), m('C3', ['c3']), m('C4', ['c4']), m('C4 Cactus', ['cactus']),
      m('C5', ['c5']), m('Jumpy', ['jumpy']), m('Saxo', ['saxo']), m('Xsara', ['xara']),
      m('Xsara Picasso', ['xarapicasso']),
    ],
  },
  dacia: {
    name: 'Dacia', slug: 'dacia',
    models: [m('Dokker', ['dokker']), m('Duster', ['duster'])],
  },
  daewoo: {
    name: 'Daewoo', slug: 'daewoo',
    models: [m('Lanos', ['lanos']), m('Matiz', ['matiz', 'matize', 'matizegiorgo'])],
  },
  daihatsu: {
    name: 'Daihatsu', slug: 'daihatsu',
    models: [m('Cuore', ['cuore', 'core'])],
  },
  fiat: {
    name: 'Fiat', slug: 'fiat',
    models: [
      m('500', ['500', '500twinair']), m('500X', ['500x']), m('Brava', ['brava']), m('Doblo', ['doblo']),
      m('Grande Punto', ['grandepunto', 'grande']), m('Panda', ['panda']),
      m('Punto', ['punto', 'puntogt3', 'puntomultijet']), m('Sedici', ['sedici']),
      m('Seicento', ['seicento']), m('Stilo', ['stilo']),
    ],
  },
  ford: {
    name: 'Ford', slug: 'ford',
    models: [
      m('C-Max', ['cmax', 'focuscmax']), m('Escort', ['escort']), m('Fiesta', ['fiesta']),
      m('Focus', ['focus', 'focus2']), m('Fusion', ['fusion']), m('Ka', ['ka']), m('Kuga', ['kuga']),
      m('Maverick', ['maverick']), m('Mondeo', ['mondeo', 'modeo']), m('Transit', ['transit']),
    ],
  },
  honda: {
    name: 'Honda', slug: 'honda',
    models: [m('Civic', ['civic']), m('CR-V', ['crv']), m('CRX', ['crx']), m('HR-V', ['hrv']), m('Jazz', ['jazz'])],
  },
  hyundai: {
    name: 'Hyundai', slug: 'hyundai',
    models: [
      m('Accent', ['accent']), m('Atos', ['atos', 'atosprime']), m('Coupe', ['coupe']),
      m('Getz', ['getz', 'gets']), m('i10', ['i10']), m('i30', ['i30']), m('Matrix', ['matrix']),
    ],
  },
  iveco: {
    name: 'Iveco', slug: 'iveco',
    models: [m('Daily', ['dayly'])],
  },
  jeep: {
    name: 'Jeep', slug: 'jeep',
    models: [m('Compass', ['compass']), m('Renegade', ['renegade'])],
  },
  kia: {
    name: 'Kia', slug: 'kia',
    models: [
      m('Carens', ['carens']), m('Picanto', ['picanto', 'piccanto']), m('Pride', ['pride']),
      m('ProCeed', ['proceed']), m('Rio', ['rio']), m('Shuma', ['suma']), m('Sportage', ['sportage']),
    ],
  },
  lancia: {
    name: 'Lancia', slug: 'lancia',
    models: [m('Lybra', ['libre']), m('Ypsilon', ['y'])],
  },
  mazda: {
    name: 'Mazda', slug: 'mazda',
    models: [m('2', ['2'])],
  },
  mercedes: {
    name: 'Mercedes', slug: 'mercedes',
    models: [
      m('A-Class', ['a', 'a140', 'a150', 'a190']), m('B-Class', ['b170']), m('Citan', ['citan']),
      m('CLK', ['clkw208']),
    ],
  },
  mini: {
    name: 'Mini', slug: 'mini',
    models: [m('Cooper', ['cooper', 'cooperr50', 'coopers']), m('One', ['one'])],
  },
  mitsubishi: {
    name: 'Mitsubishi', slug: 'mitsubishi',
    models: [
      m('ASX', ['asx']), m('Carisma', ['charisma']), m('Colt', ['colt']), m('Lancer', ['lancer']),
      m('Outlander', ['outlander']), m('Pajero', ['patzero']),
      m('Space Star', ['spacestar', 'spacestarhatchback']), m('Space Wagon', ['spacewagon']),
    ],
  },
  nissan: {
    name: 'Nissan', slug: 'nissan',
    models: [
      m('Almera', ['almera', 'almere', 'almeran16']), m('Juke', ['juke']), m('Micra', ['micra', 'micro']),
      m('Note', ['note']), m('Pixo', ['pixo']), m('Primera', ['primera']),
      m('Qashqai', ['qashqaij10', 'qusuai', 'quskai']), m('Tiida', ['tida']),
    ],
  },
  opel: {
    name: 'Opel', slug: 'opel',
    models: [
      m('Astra', ['astra', 'astrag', 'astrah', 'astraj', 'astrak']), m('Combo', ['combo']),
      m('Corsa', ['corsa']), m('Meriva', ['meriva']), m('Vectra', ['vectra', 'vectrac']),
      m('Zafira', ['zafira']),
    ],
  },
  peugeot: {
    name: 'Peugeot', slug: 'peugeot',
    models: [
      m('1007', ['1007']), m('106', ['106']), m('107', ['107']), m('108', ['108']), m('2008', ['2008']),
      m('206', ['206']), m('207', ['207', '207cc']), m('208', ['208', '20816bluehdi', '20882']),
      m('3008', ['3008']), m('306', ['306']), m('307', ['307', '307cc', '307auto']), m('308', ['308']),
      m('405', ['405']),
    ],
  },
  renault: {
    name: 'Renault', slug: 'renault',
    models: [
      m('Captur', ['capture']), m('Clio', ['clio']), m('Kadjar', ['kadjar']),
      m('Megane', ['megane', 'megan', 'megane2', 'megancabrio']), m('Modus', ['modus']),
      m('Scenic', ['scenic', 'senic', 'meganscenic', 'senic2k4m']), m('Twingo', ['twingo']),
    ],
  },
  saab: {
    name: 'Saab', slug: 'saab',
    models: [m('9-3', ['93']), m('9-5', ['95'])],
  },
  seat: {
    name: 'Seat', slug: 'seat',
    // The build script strips a leading "to" from model keys, so Toledo is "ledo".
    models: [m('Cordoba', ['cordoba']), m('Ibiza', ['ibiza']), m('Leon', ['leon', 'leonmk1']), m('Toledo', ['ledo'])],
  },
  skoda: {
    name: 'Skoda', slug: 'skoda',
    models: [m('Fabia', ['fabia']), m('Octavia', ['octavia', 'octavia5']), m('Superb', ['superd'])],
  },
  smart: {
    name: 'Smart', slug: 'smart',
    models: [m('Forfour', ['four']), m('Fortwo', ['450'])],
  },
  subaru: {
    name: 'Subaru', slug: 'subaru',
    models: [m('Forester', ['forester'])],
  },
  suzuki: {
    name: 'Suzuki', slug: 'suzuki',
    models: [
      m('Alto', ['alto', 'altomarout']), m('Baleno', ['baleno']), m('Celerio', ['celerio']),
      m('Grand Vitara', ['grantvitaramonima', 'grand']), m('Jimny', ['jimmy']), m('Liana', ['ilianasedan']),
      m('Swift', ['swift', 'swiftsport']), m('SX4', ['sx4']), m('Vitara', ['vitara']),
    ],
  },
  toyota: {
    name: 'Toyota', slug: 'toyota',
    models: [
      m('Auris', ['auris']), m('Avensis', ['avensis']), m('Aygo', ['aygo', 'ayco']), m('Carina', ['carina']),
      m('Corolla', ['corolla', 'corola']), m('Hilux', ['hilux']), m('iQ', ['iq']), m('RAV4', ['rav4', 'rav']),
      m('Starlet', ['starlet']), m('Yaris', ['yaris']),
    ],
  },
  volkswagen: {
    name: 'Volkswagen', slug: 'volkswagen',
    models: [
      m('Beetle', ['beetle']), m('Bora', ['bora']), m('Caddy', ['caddy']), m('Eos', ['eos']),
      m('Golf', ['golf', 'golf4', 'golf5']), m('Passat', ['passat']), m('Polo', ['polo', 'pologti']),
      m('Sharan', ['sharan']), m('Tiguan', ['tiguan']),
    ],
  },
  volvo: {
    name: 'Volvo', slug: 'volvo',
    models: [m('S40', ['s40']), m('S60', ['s60']), m('V40', ['v40', 'v4od2', 'v40crosscountry'])],
  },
}

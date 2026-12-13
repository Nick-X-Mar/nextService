import CarSpecificationsPage from './components/CarSpecificationsPage'

export default function Page() {
  return <CarSpecificationsPage />
}

export const metadata = {
  title: 'Στοιχεία Αυτοκινήτου',
  description: 'Συμπλήρωσε τα τεχνικά στοιχεία του αυτοκινήτου σου',
  robots: { index: false, follow: false },
}

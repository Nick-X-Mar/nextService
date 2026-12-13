import ClientChatsPage from './components/ClientChatsPage'

interface PageProps {
  params: Promise<{
    clientId: string
  }>
}

export default async function Page({ params }: PageProps) {
  const { clientId } = await params
  return <ClientChatsPage clientId={clientId} />
}

export const metadata = {
  title: 'Συνομιλίες',
  description: 'Δες όλες τις συνομιλίες σου με τα συνεργεία',
}

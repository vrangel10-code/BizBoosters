import { redirect } from 'next/navigation';
import { requireSignedIn } from '@/server/auth/current';
import { listCards } from '@/server/services/cards';
import CardCatalog from '@/components/card-catalog';
import PageHeader from '@/components/page-header';

export const dynamic = 'force-dynamic';

export default async function CardsPage() {
  const session = await requireSignedIn();
  if (session.user.role === 'student') redirect('/home');
  if (!session.user.schoolId) redirect('/dashboard');

  const cards = await listCards(session.user.schoolId);

  return (
    <>
      <PageHeader
        eyebrow="Your school"
        title="Card catalog"
        description="Cards belong to your school and can be used in any room's deck. Rename a card or change its art here."
      />
      <CardCatalog cards={cards} />
    </>
  );
}

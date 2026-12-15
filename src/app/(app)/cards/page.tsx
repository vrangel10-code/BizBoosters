import { redirect } from 'next/navigation';
import { requireSignedIn } from '@/server/auth/current';
import { isAdminRole } from '@/lib/ui-prefs';
import { listCards } from '@/server/services/cards';
import CardCatalog from '@/components/card-catalog';
import PageHeader from '@/components/page-header';

export const dynamic = 'force-dynamic';

export default async function CardsPage() {
  const session = await requireSignedIn();
  if (session.user.role === 'student') redirect('/home');
  // The catalogue is the administrator's. Lecturers pick from it on their deck page.
  if (!isAdminRole(session.user.role)) redirect('/dashboard');
  if (!session.user.schoolId) redirect('/dashboard');

  const cards = await listCards(session.user.schoolId);

  return (
    <>
      <PageHeader
        eyebrow="Your school"
        title="Card catalog"
        description="Cards belong to your school and can be used in any room's deck. Press Edit on a card to change its name, art, rarity or what it does, or to delete it."
      />
      <CardCatalog cards={cards} />
    </>
  );
}

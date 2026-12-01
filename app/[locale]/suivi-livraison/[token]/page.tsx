import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PublicDeliveryTracking from '@/components/delivery/public-delivery-tracking';
import { isDeliveryToken } from '@/lib/delivery-tracking';

export const metadata: Metadata = {
  title: 'Suivi de livraison | Boukir Diamond',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  alternates: { canonical: null },
};
export const dynamic = 'force-dynamic';

/** Customer delivery tracking, opened from the link the back office sends (no account needed). */
export default async function DeliveryTrackingPage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { token } = await params;
  if (!isDeliveryToken(token)) notFound();
  return <PublicDeliveryTracking token={token} />;
}

'use client';

import { JobSwipe } from '@/components/discover/JobSwipe';
import { TalentSwipe } from '@/components/discover/TalentSwipe';
import { Skeleton } from '@/components/ui/Feedback';
import { useAuth } from '@/hooks/useAuth';

export default function DiscoverPage() {
  const { user, loading } = useAuth();
  if (loading) return <Skeleton className="h-96" />;
  if (user?.role === 'COMPANY') return <TalentSwipe />;
  return <JobSwipe />;
}

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Spinner } from '@/components/ui/Feedback';

export function RoleGate({
  role,
  fallback,
  children,
}: {
  role: 'JOBSEEKER' | 'COMPANY';
  fallback: string;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user && user.role !== role) router.replace(fallback);
  }, [loading, user, role, fallback, router]);

  if (loading || !user || user.role !== role) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return <>{children}</>;
}

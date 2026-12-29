'use client';

import { ApplicantBoard } from '@/components/jobs/ApplicantBoard';
import { RoleGate } from '@/components/layout/RoleGate';

export default function ApplicantsPage({ params }: { params: { id: string } }) {
  return (
    <RoleGate role="COMPANY" fallback="/jobs">
      <ApplicantBoard jobId={params.id} />
    </RoleGate>
  );
}

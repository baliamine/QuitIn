import { ApplicantBoard } from '@/components/jobs/ApplicantBoard';

export default function ApplicantsPage({ params }: { params: { id: string } }) {
  return <ApplicantBoard jobId={params.id} />;
}

import { ApplicationDetail } from '@/components/jobs/ApplicationDetail';

export default function ApplicationPage({ params }: { params: { id: string } }) {
  return <ApplicationDetail applicationId={params.id} />;
}

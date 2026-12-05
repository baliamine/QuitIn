import { ApplyWizard } from '@/components/jobs/ApplyWizard';

export default function ApplyPage({ params }: { params: { id: string } }) {
  return <ApplyWizard jobId={params.id} />;
}

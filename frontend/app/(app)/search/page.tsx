import { Suspense } from 'react';
import { SearchClient, type SearchTab } from '@/components/search/SearchClient';
import { Spinner } from '@/components/ui/Feedback';

export const metadata = { title: 'Search – QUITIN' };

const SEARCH_TABS: SearchTab[] = ['all', 'people', 'companies', 'jobs', 'posts'];

export default function SearchPage({
  searchParams,
}: {
  searchParams: { q?: string; tab?: string };
}) {
  const requestedTab = searchParams.tab as SearchTab | undefined;
  const initialTab =
    requestedTab && SEARCH_TABS.includes(requestedTab) ? requestedTab : 'all';

  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      }
    >
      <SearchClient initialQuery={searchParams.q ?? ''} initialTab={initialTab} />
    </Suspense>
  );
}

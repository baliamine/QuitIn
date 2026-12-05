'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { jobsService } from '@/lib/services';
import type { Job } from '@/types';

export function OpenRoles({ username, enabled }: { username: string; enabled: boolean }) {
  const [jobs, setJobs] = useState<Job[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    jobsService
      .list({ company: username, take: 5 })
      .then((res) => {
        if (active) setJobs(res.jobs);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [enabled, username]);

  if (!enabled || jobs.length === 0) return null;

  return (
    <section className="mt-6">
      <h2 className="text-sm font-semibold text-foreground">Open roles</h2>
      <ul className="mt-2 space-y-2">
        {jobs.map((job) => (
          <li key={job.id}>
            <Link href={`/jobs/${job.id}`} className="text-sm text-foreground hover:underline">
              {job.title}
            </Link>
            <span className="ml-2 text-xs text-subtle">{job.location}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

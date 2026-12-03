'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CreatePost } from '@/components/feed/CreatePost';
import { PostCard } from '@/components/feed/PostCard';
import { UserCard } from '@/components/users/UserCard';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { postsService, usersService } from '@/lib/services';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import type { Post, User } from '@/types';

const PAGE_SIZE = 10;

export default function FeedPage() {
  const { user, setUser } = useAuth();
  const [tab, setTab] = useState<'all' | 'mine'>('all');
  const [posts, setPosts] = useState<Post[]>([]);
  const [suggestions, setSuggestions] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [greeting, setGreeting] = useState('Welcome back');

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
  }, []);

  const load = useCallback(
    async (nextTab: 'all' | 'mine' = 'all') => {
      setLoading(true);
      setError(null);
      try {
        const [feed, suggested] = await Promise.all([
          postsService.feed({
            take: PAGE_SIZE,
            username: nextTab === 'mine' ? user?.username : undefined,
          }),
          usersService.suggestions(),
        ]);
        setPosts(feed.posts);
        setHasMore(feed.posts.length === PAGE_SIZE);
        setSuggestions(suggested.users);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load your feed');
      } finally {
        setLoading(false);
      }
    },
    [user?.username],
  );

  useEffect(() => {
    void load(tab);
  }, [load, tab]);

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const feed = await postsService.feed({
        take: PAGE_SIZE,
        skip: posts.length,
        username: tab === 'mine' ? user?.username : undefined,
      });
      setPosts((current) => [...current, ...feed.posts]);
      setHasMore(feed.posts.length === PAGE_SIZE);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        <section className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-accent/10 via-surface to-surface p-4 shadow-sm sm:p-5">
          <div className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-accent/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 left-10 h-32 w-32 rounded-full bg-emerald-500/10 blur-3xl" />

          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-lg text-white shadow-lg shadow-accent/20">
                ✦
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                  Home feed
                </p>
                <h1 className="truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {greeting}
                  {user?.username ? `, @${user.username}` : ''}
                </h1>
                <p className="mt-0.5 text-sm text-muted">
                  Catch up with your network and discover what is new today.
                </p>
              </div>
            </div>

            {user && (
              <div className="grid grid-cols-3 gap-2 sm:min-w-[260px]">
                {[
                  { label: 'Posts', value: user._count?.posts ?? 0 },
                  { label: 'Followers', value: user._count?.followers ?? 0 },
                  { label: 'Following', value: user._count?.following ?? 0 },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    aria-label={`${stat.value} ${stat.label.toLowerCase()}`}
                    className="rounded-xl border border-border bg-surface/80 px-2 py-2 text-center backdrop-blur"
                  >
                    <p className="text-base font-semibold leading-tight text-foreground">
                      {stat.value}
                    </p>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-subtle">
                      {stat.label}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="relative mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
            <p className="text-xs text-subtle">Choose what you want to see</p>
            <div className="flex rounded-lg border border-border bg-surface p-1">
              {(
                [
                  ['all', 'For you'],
                  ['mine', 'Your posts'],
                ] as ['all' | 'mine', string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTab(value)}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    tab === value
                      ? 'bg-accent text-white shadow-sm'
                      : 'text-muted hover:bg-elevated hover:text-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <CreatePost
          onCreated={(post) => {
            setPosts((prev) => [post, ...prev]);
            if (tab === 'mine') setTab('mine');
          }}
        />

        {loading ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : error ? (
          <EmptyState
            title="Could not load your feed"
            description={error}
            icon={<span className="text-2xl">⚠️</span>}
          />
        ) : posts.length === 0 ? (
          <EmptyState
            title={tab === 'mine' ? 'You have not posted yet' : 'Your feed is empty'}
            description={
              tab === 'mine'
                ? 'Share your first update using the box above.'
                : 'Follow other people or write your first post to get started.'
            }
            icon={<span className="text-2xl">📰</span>}
          />
        ) : (
          <>
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
                onUpdated={(updated) =>
                  setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                }
              />
            ))}
            {hasMore && (
              <div className="flex justify-center pt-1">
                <Button variant="secondary" onClick={loadMore} loading={loadingMore}>
                  Load more posts
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-20 space-y-4">
          {user && (
            <Card className="p-4">
              <Link href={`/profile/${user.username}`} className="flex items-center gap-3">
                <Avatar src={user.profile?.avatarUrl} name={user.username} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    @{user.username}
                  </p>
                  <p className="truncate text-xs text-subtle">
                    {user.profile?.headline || 'Add a headline'}
                  </p>
                </div>
              </Link>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
                <div>
                  <p className="text-sm font-semibold text-foreground">{user._count?.posts ?? 0}</p>
                  <p className="text-[11px] text-subtle">Posts</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {user._count?.followers ?? 0}
                  </p>
                  <p className="text-[11px] text-subtle">Followers</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {user._count?.following ?? 0}
                  </p>
                  <p className="text-[11px] text-subtle">Following</p>
                </div>
              </div>
            </Card>
          )}

          <Card className="p-4">
            <CardHeader title="People to follow" />
            <div className="space-y-2">
              {suggestions.length === 0 ? (
                <p className="text-sm text-subtle">No suggestions right now.</p>
              ) : (
                suggestions.map((suggestion) => (
                  <UserCard
                    key={suggestion.id}
                    user={suggestion}
                    currentUsername={user?.username}
                    onFollowChange={(username, state) => {
                      let delta = 0;
                      setSuggestions((prev) =>
                        prev.map((s) => {
                          if (s.username !== username) return s;
                          delta = Number(state.following) - Number(!!s.isFollowing);
                          return { ...s, isFollowing: state.following, isRequested: state.requested };
                        }),
                      );
                      if (delta !== 0) {
                        setUser((current) =>
                          current?._count
                            ? {
                                ...current,
                                _count: {
                                  ...current._count,
                                  following: Math.max(0, (current._count.following ?? 0) + delta),
                                },
                              }
                            : current,
                        );
                      }
                    }}
                  />
                ))
              )}
            </div>
          </Card>

          <Card className="p-4">
            <CardHeader title="Shortcuts" />
            <div className="space-y-1 text-sm">
              <Link
                href="/assistant"
                className="flex items-center gap-2 rounded-lg px-2 py-2 text-muted transition-colors hover:bg-elevated hover:text-foreground"
              >
                ✨ Ask the QUITIN assistant
              </Link>
              <Link
                href="/messages"
                className="flex items-center gap-2 rounded-lg px-2 py-2 text-muted transition-colors hover:bg-elevated hover:text-foreground"
              >
                💬 Open messages
              </Link>
              <Link
                href="/settings?tab=privacy"
                className="flex items-center gap-2 rounded-lg px-2 py-2 text-muted transition-colors hover:bg-elevated hover:text-foreground"
              >
                🔒 Privacy controls
              </Link>
            </div>
          </Card>
        </div>
      </aside>
    </div>
  );
}

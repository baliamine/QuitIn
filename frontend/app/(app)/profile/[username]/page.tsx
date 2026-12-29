'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState, Skeleton, Spinner } from '@/components/ui/Feedback';
import { Card, CardHeader } from '@/components/ui/Card';
import { Textarea } from '@/components/ui/Input';
import { UserActionsMenu } from '@/components/users/UserActionsMenu';
import { useToast } from '@/components/ui/Toast';
import { PostCard } from '@/components/feed/PostCard';
import { FollowButton } from '@/components/users/FollowButton';
import { UserCard } from '@/components/users/UserCard';
import { postsService, recruitmentService, usersService } from '@/lib/services';
import { OpenRoles } from '@/components/jobs/OpenRoles';
import { useAuth } from '@/hooks/useAuth';
import { displayNameForUser, headlineForUser } from '@/lib/profileDisplay';
import { cn, formatMonthYear } from '@/lib/utils';
import type { Post, User } from '@/types';

export default function ProfilePage() {
  const params = useParams<{ username: string }>();
  const username = params.username;
  const router = useRouter();
  const toast = useToast();
  const { user: me, setUser } = useAuth();

  const [profile, setProfile] = useState<User | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [connections, setConnections] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'posts' | 'about' | 'followers' | 'following'>('posts');
  const [followRequestBusy, setFollowRequestBusy] = useState(false);


  const isSelf = me?.username?.toLowerCase() === username.toLowerCase();

  useEffect(() => {
    if (!isSelf && (tab === 'followers' || tab === 'following')) setTab('posts');
  }, [isSelf, tab]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [profileRes, postsRes] = await Promise.all([
        usersService.getProfile(username),
        postsService.feed({ username, take: 30 }),
      ]);
      setProfile(profileRes);
      setPosts(postsRes.posts);
      setNotFound(false);
    } catch (err) {
      const status = err && typeof err === 'object' && 'status' in err ? Number((err as { status: number }).status) : 0;
      if (status === 404) setNotFound(true);
      else setLoadError(err instanceof Error ? err.message : 'Could not load this profile');
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!isSelf || (tab !== 'followers' && tab !== 'following')) return;
    let active = true;
    setConnectionsLoading(true);
    const request = tab === 'followers' ? usersService.followers : usersService.following;
    request(username)
      .then((res) => {
        if (active) {
          setConnections(
            tab === 'following'
              ? res.users.map((connection) => ({ ...connection, isFollowing: true }))
              : res.users,
          );
        }
      })
      .catch(() => {
        if (active) setConnections([]);
      })
      .finally(() => {
        if (active) setConnectionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSelf, tab, username]);

  function setBlocked(block: boolean) {
    setProfile((current) =>
      current
        ? {
            ...current,
            isBlockedByMe: block,
            isFollowing: false,
            canMessage: !block,
          }
        : current,
    );
  }

  async function handleIncomingFollowRequest(action: 'accept' | 'reject') {
    if (!profile?.incomingFollowRequestId || followRequestBusy) return;
    setFollowRequestBusy(true);
    try {
      if (action === 'accept') {
        await usersService.acceptFollowRequest(profile.incomingFollowRequestId);
        setUser((current) =>
          current?._count
            ? { ...current, _count: { ...current._count, followers: (current._count.followers ?? 0) + 1 } }
            : current,
        );
      } else {
        await usersService.rejectFollowRequest(profile.incomingFollowRequestId);
      }
      setProfile((current) => (current ? { ...current, incomingFollowRequestId: null } : current));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update follow request');
    } finally {
      setFollowRequestBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading profile">
        <div className="flex items-center gap-4 rounded-xl border border-border bg-surface p-5">
          <Skeleton className="h-20 w-20 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-56" />
          </div>
        </div>
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (loadError) {
    return (
      <EmptyState
        title="Could not load this profile"
        description={loadError}
        action={
          <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => void load()}>
            Try again
          </button>
        }
      />
    );
  }

  if (notFound || !profile) {
    return (
      <EmptyState
        title="User not found"
        description="This profile does not exist or may have been removed."
      />
    );
  }

  const isCompany = profile.role === 'COMPANY';
  const displayName = displayNameForUser(profile);
  const headline = headlineForUser(profile);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-br from-accent/10 via-surface to-surface px-5 py-5 sm:px-6">
              <Avatar
                src={profile.profile?.avatarUrl}
                name={displayName}
                size="xl"
                className="shrink-0 ring-4 ring-surface"
              />
              {isSelf ? (
                <Button variant="secondary" size="sm" onClick={() => router.push('/settings')}>
                  Edit profile
                </Button>
              ) : profile.hasBlockedMe ? (
                <Button variant="secondary" size="md" disabled>
                  Profile unavailable
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  {!profile.isBlockedByMe && (
                    <>
                      <Button
                        variant="secondary"
                        size="md"
                        disabled={profile.canMessage === false}
                        onClick={() =>
                          router.push(`/messages?to=${encodeURIComponent(profile.username)}`)
                        }
                      >
                        Message
                      </Button>
                      {profile.incomingFollowRequestId && (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            loading={followRequestBusy}
                            onClick={() => void handleIncomingFollowRequest('accept')}
                          >
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={followRequestBusy}
                            onClick={() => void handleIncomingFollowRequest('reject')}
                          >
                            Decline
                          </Button>
                        </div>
                      )}
                      <FollowButton
                        username={profile.username}
                        initialFollowing={!!profile.isFollowing}
                        initialRequested={!!profile.isRequested}
                        size="md"
                        onChange={(state) =>
                          {
                            const wasFollowing = !!profile.isFollowing;
                            const followerDelta = Number(state.following) - Number(wasFollowing);
                            setProfile((current) => {
                              if (!current) return current;
                              return {
                                ...current,
                                isFollowing: state.following,
                                isRequested: state.requested,
                                _count: current._count
                                  ? {
                                      ...current._count,
                                      followers: Math.max(
                                        0,
                                        current._count.followers + followerDelta,
                                      ),
                                    }
                                  : current._count,
                              };
                            });
                            if (followerDelta !== 0) {
                              setUser((current) =>
                                current?._count
                                  ? {
                                      ...current,
                                      _count: {
                                        ...current._count,
                                        following: Math.max(
                                          0,
                                          (current._count.following ?? 0) + followerDelta,
                                        ),
                                      },
                                    }
                                  : current,
                              );
                            }
                          }
                        }
                      />
                    </>
                  )}
                  <UserActionsMenu
                    username={profile.username}
                    blocked={!!profile.isBlockedByMe}
                    onBlockChanged={setBlocked}
                  />
                </div>
              )}
          </div>
          <div className="px-5 pb-5 sm:px-6">
            <span
              className={cn(
                'inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em]',
                isCompany
                  ? 'bg-role-company text-role-company-foreground'
                  : 'bg-role-jobseeker text-role-jobseeker-foreground',
              )}
            >
              {isCompany ? 'Company' : 'Job seeker'}
            </span>
            <div className="mt-3 min-w-0">
              <h1 className="wrap-anywhere text-[22px] font-bold leading-tight tracking-tight text-foreground sm:text-2xl">
                {displayName}
              </h1>
              <p className="mt-1 text-sm font-medium text-accent">@{profile.username}</p>
              {headline && (
                <p className="wrap-anywhere mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-[15px]">
                  {headline}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                {profile.profile?.location && (
                  <span className="wrap-anywhere max-w-full rounded-full bg-elevated px-2.5 py-1 text-muted">{profile.profile.location}</span>
                )}
                {!isCompany && profile.profile?.company && (
                  <span className="wrap-anywhere max-w-full rounded-full bg-role-jobseeker px-2.5 py-1 text-role-jobseeker-foreground">
                    {profile.profile.company}
                  </span>
                )}
                {isCompany && profile.profile?.industry && (
                  <span className="wrap-anywhere max-w-full rounded-full bg-role-company px-2.5 py-1 text-role-company-foreground">
                    {profile.profile.industry}
                  </span>
                )}
                {profile.profile?.website && (
                  <a
                    href={profile.profile.website}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="wrap-anywhere max-w-full rounded-full bg-accent/10 px-2.5 py-1 text-accent hover:underline"
                  >
                    {profile.profile.website.replace(/^https?:\/\//, '')}
                  </a>
                )}
              </div>

              <OpenRoles username={profile.username} enabled={profile.role === 'COMPANY'} />
              {me?.role === 'COMPANY' && profile.role === 'JOBSEEKER' && !isSelf && (
                <Button
                  className="mt-3"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void recruitmentService.saveCandidate(profile.id).then(
                      () => toast.success('Candidate saved'),
                      (err: unknown) => toast.error(err instanceof Error ? err.message : 'Could not save this candidate'),
                    )
                  }
                >
                  Save candidate
                </Button>
              )}

              <div className="mt-4 flex flex-wrap gap-2 text-sm">
                {isSelf ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setTab('followers')}
                      className="rounded-xl border border-border bg-elevated px-3 py-2 text-left text-muted hover:border-accent/40 hover:text-foreground"
                    >
                      <strong className="block text-base text-foreground">{profile._count?.followers ?? 0}</strong>
                      followers
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('following')}
                      className="rounded-xl border border-border bg-elevated px-3 py-2 text-left text-muted hover:border-accent/40 hover:text-foreground"
                    >
                      <strong className="block text-base text-foreground">{profile._count?.following ?? 0}</strong>
                      following
                    </button>
                  </>
                ) : (
                  <>
                    <span className="rounded-xl border border-border bg-elevated px-3 py-2 text-muted">
                      <strong className="block text-base text-foreground">{profile._count?.followers ?? 0}</strong>
                      followers
                    </span>
                    <span className="rounded-xl border border-border bg-elevated px-3 py-2 text-muted">
                      <strong className="block text-base text-foreground">{profile._count?.following ?? 0}</strong>
                      following
                    </span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setTab('posts')}
                  className="rounded-xl border border-border bg-elevated px-3 py-2 text-left text-muted hover:border-accent/40 hover:text-foreground"
                >
                  <strong className="block text-base text-foreground">{profile._count?.posts ?? 0}</strong>
                  {(profile._count?.posts ?? 0) === 1 ? 'post' : 'posts'}
                </button>
              </div>

              {!isSelf && !profile.isFollowing && profile.profile?.visibility === 'PRIVATE' && (
                <div className="mt-4 rounded-xl border border-border bg-elevated px-4 py-3 text-sm text-muted">
                  This profile is private. Only approved followers can see their posts.
                </div>
              )}
            </div>
          </div>
        </Card>

        {(profile.profile?.bio || isSelf) && (
          <Card>
            <CardHeader title="About" />
            {profile.profile?.bio ? (
              <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {profile.profile.bio}
              </p>
            ) : (
              <p className="text-sm text-subtle">
                Add a short bio so people know who you are.{' '}
                <button
                  type="button"
                  className="font-medium text-accent hover:underline"
                  onClick={() => setTab('about')}
                >
                  Write about yourself
                </button>
              </p>
            )}
          </Card>
        )}

        <div className="flex gap-1 rounded-xl border border-border bg-surface p-1">
          {(isSelf
            ? (['posts', 'about', 'followers', 'following'] as const)
            : (['posts', 'about'] as const)
          ).map((value) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={cn(
                'rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors',
                tab === value
                  ? isCompany
                    ? 'bg-role-company text-role-company-foreground'
                    : 'bg-role-jobseeker text-role-jobseeker-foreground'
                  : 'text-subtle hover:bg-elevated hover:text-foreground',
              )}
            >
              {value}
            </button>
          ))}
        </div>

        {tab === 'posts' ? (
          posts.length === 0 ? (
            <EmptyState title="No posts yet" description={`@${profile.username} hasn't posted anything.`} />
          ) : (
            posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
              />
            ))
          )
        ) : tab === 'about' ? (
          <AboutSection
            profile={profile}
            isSelf={isSelf}
            onBioSaved={(bio) =>
              setProfile((current) =>
                current?.profile ? { ...current, profile: { ...current.profile, bio } } : current,
              )
            }
          />
        ) : connectionsLoading ? (
          <div className="flex justify-center py-12">
            <Spinner />
          </div>
        ) : connections.length === 0 ? (
          <EmptyState
            title={tab === 'followers' ? 'No followers yet' : 'Not following anyone'}
            description={`@${profile.username} has no ${tab} yet.`}
          />
        ) : (
          <Card>
            <CardHeader title={tab === 'followers' ? 'Followers' : 'Following'} />
            <div className="space-y-2">
              {connections.map((connection) => (
                <UserCard
                  key={connection.id}
                  user={connection}
                  currentUsername={me?.username}
                  followLabel={tab === 'followers' ? 'Follow back' : undefined}
                  followingLabel="Unfollow"
                  onFollowChange={(targetUsername, state) => {
                    let delta = 0;
                    setConnections((prev) =>
                      prev.map((c) => {
                        if (c.username !== targetUsername) return c;
                        delta = Number(state.following) - Number(!!c.isFollowing);
                        return { ...c, isFollowing: state.following, isRequested: state.requested };
                      }),
                    );
                    if (isSelf && tab === 'following' && delta !== 0) {
                      setProfile((current) =>
                        current?._count
                          ? {
                              ...current,
                              _count: {
                                ...current._count,
                                following: Math.max(0, current._count.following + delta),
                              },
                            }
                          : current,
                      );
                    }
                  }}
                />
              ))}
            </div>
          </Card>
        )}
      </div>

      <aside className="hidden min-w-0 lg:block">
        <div className="sticky top-20 min-w-0 space-y-4">
          {profile.role === 'COMPANY' ? (
            <CompanyFacts profile={profile} />
          ) : (
          <>
          <Card className="border-role-jobseeker-border bg-gradient-to-br from-role-jobseeker/50 to-surface">
            <CardHeader title="Skills" />
            {profile.profile?.skills && profile.profile.skills.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {profile.profile.skills.map((skill) => (
                  <Badge key={skill.id} className="border-role-jobseeker-border bg-role-jobseeker text-role-jobseeker-foreground">
                    {skill.name}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-subtle">No skills added yet.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Experience" />
            {profile.profile?.experiences && profile.profile.experiences.length > 0 ? (
              <ul className="space-y-4">
                {profile.profile.experiences.map((exp) => (
                  <li key={exp.id}>
                    <p className="wrap-anywhere text-sm font-medium text-foreground">{exp.title}</p>
                    <p className="wrap-anywhere text-xs text-subtle">{exp.company}</p>
                    <p className="text-xs text-subtle">
                      {formatMonthYear(exp.startDate)} –{' '}
                      {exp.current ? 'Present' : formatMonthYear(exp.endDate)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-subtle">No experience added yet.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="Education" />
            {profile.profile?.educations && profile.profile.educations.length > 0 ? (
              <ul className="space-y-4">
                {profile.profile.educations.map((edu) => (
                  <li key={edu.id}>
                    <p className="wrap-anywhere text-sm font-medium text-foreground">{edu.school}</p>
                    <p className="wrap-anywhere text-xs text-subtle">
                      {[edu.degree, edu.fieldOfStudy].filter(Boolean).join(', ')}
                    </p>
                    <p className="text-xs text-subtle">
                      {formatMonthYear(edu.startDate)} – {formatMonthYear(edu.endDate)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-subtle">No education added yet.</p>
            )}
          </Card>
          </>
          )}
        </div>
      </aside>
    </div>
  );
}

function AboutSection({
  profile,
  isSelf,
  onBioSaved,
}: {
  profile: User;
  isSelf: boolean;
  onBioSaved: (bio: string) => void;
}) {
  const toast = useToast();
  const [bio, setBio] = useState(profile.profile?.bio ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBio(profile.profile?.bio ?? '');
  }, [profile.profile?.bio]);

  async function saveBio() {
    setSaving(true);
    try {
      await usersService.updateProfile({ bio: bio.trim() });
      onBioSaved(bio.trim());
      toast.success('About updated');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the about');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Bio" />
        {isSelf ? (
          <div className="space-y-3">
            <Textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              rows={5}
              maxLength={2000}
              placeholder="Tell your network about yourself…"
            />
            <div className="flex justify-end">
              <Button
                size="sm"
                onClick={() => void saveBio()}
                loading={saving}
                disabled={bio.trim() === (profile.profile?.bio ?? '').trim()}
              >
                Save changes
              </Button>
            </div>
          </div>
        ) : (
          <p className="wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {profile.profile?.bio || 'No bio added yet.'}
          </p>
        )}
      </Card>

      <div className="space-y-4 lg:hidden">
      {profile.role === 'COMPANY' ? (
        <CompanyFacts profile={profile} />
      ) : (
      <>
      <Card>
        <CardHeader title="Skills" />
        {profile.profile?.skills && profile.profile.skills.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {profile.profile.skills.map((skill) => (
              <Badge key={skill.id}>{skill.name}</Badge>
            ))}
          </div>
        ) : (
          <p className="text-sm text-subtle">No skills added yet.</p>
        )}
      </Card>

      <Card>
        <CardHeader title="Experience" />
        {profile.profile?.experiences && profile.profile.experiences.length > 0 ? (
          <ul className="space-y-4">
            {profile.profile.experiences.map((exp) => (
              <li key={exp.id} className="border-l-2 border-border pl-4">
                <p className="wrap-anywhere text-sm font-medium text-foreground">{exp.title}</p>
                <p className="wrap-anywhere text-xs text-subtle">
                  {exp.company}
                  {exp.location ? ` · ${exp.location}` : ''}
                </p>
                <p className="text-xs text-subtle">
                  {formatMonthYear(exp.startDate)} –{' '}
                  {exp.current ? 'Present' : formatMonthYear(exp.endDate)}
                </p>
                {exp.description && (
                  <p className="wrap-anywhere mt-1 text-sm text-muted">{exp.description}</p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-subtle">No experience added yet.</p>
        )}
      </Card>

      <Card>
        <CardHeader title="Education" />
        {profile.profile?.educations && profile.profile.educations.length > 0 ? (
          <ul className="space-y-4">
            {profile.profile.educations.map((edu) => (
              <li key={edu.id} className="border-l-2 border-border pl-4">
                <p className="wrap-anywhere text-sm font-medium text-foreground">{edu.school}</p>
                <p className="wrap-anywhere text-xs text-subtle">
                  {[edu.degree, edu.fieldOfStudy].filter(Boolean).join(', ')}
                </p>
                <p className="text-xs text-subtle">
                  {formatMonthYear(edu.startDate)} – {formatMonthYear(edu.endDate)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-subtle">No education added yet.</p>
        )}
      </Card>
      </>
      )}
      </div>
    </div>
  );
}

function CompanyFacts({ profile }: { profile: User }) {
  const facts = [
    ['Industry', profile.profile?.industry],
    ['Headquarters', profile.profile?.location],
    ['Team size', profile.profile?.companySize],
    ['Founded', profile.profile?.foundedYear],
    ['Website', profile.profile?.website],
    ['Contact', profile.profile?.contactEmail],
  ].filter((item) => item[1]);
  return (
    <>
      <Card className="min-w-0 overflow-hidden border-role-company-border bg-gradient-to-br from-role-company/60 to-surface">
        <CardHeader title="Company" />
        {facts.length === 0 ? (
          <p className="text-sm text-subtle">Add industry, headquarters and team size in Settings.</p>
        ) : (
          <dl className="space-y-2 text-sm">
            {facts.map(([label, value]) => (
              <div key={String(label)} className="flex min-w-0 items-start justify-between gap-3 rounded-lg bg-surface/70 px-3 py-2">
                <dt className="shrink-0 text-subtle">{label}</dt>
                <dd className="wrap-anywhere min-w-0 text-right font-medium text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>
      {profile.profile?.culture && (
        <Card className="min-w-0 overflow-hidden">
          <CardHeader title="Culture" />
          <p className="wrap-anywhere whitespace-pre-wrap text-sm text-foreground">{profile.profile.culture}</p>
        </Card>
      )}
      {profile.profile?.benefits && (
        <Card className="min-w-0 overflow-hidden">
          <CardHeader title="Benefits" />
          <p className="wrap-anywhere whitespace-pre-wrap text-sm text-foreground">{profile.profile.benefits}</p>
        </Card>
      )}
    </>
  );
}

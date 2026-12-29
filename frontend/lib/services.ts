import { api } from '@/lib/api';
import type {
  AiConversation,
  Attachment,
  Call,
  CallType,
  Comment,
  Conversation,
  Education,
  Experience,
  ApplicationStatus,
  FollowRequest,
  Job,
  JobApplication,
  JobType,
  Meeting,
  Message,
  Notification,
  Post,
  PostVisibility,
  Profile,
  ReactionType,
  SharedAiConversation,
  User,
} from '@/types';

export const authService = {
  async register(input: {
    name: string;
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
    role?: 'JOBSEEKER' | 'COMPANY';
  }) {
    return api.post<{ user: User; emailVerificationSent: boolean }>('/auth/register', input);
  },
  async login(input: { email: string; password: string; rememberMe?: boolean }) {
    return api.post<{ user: User }>('/auth/login', input);
  },
  async logout() {
    return api.post<{ success: boolean }>('/auth/logout');
  },
  async me() {
    return api.get<{ user: User | null }>('/auth/me');
  },
  forgotPassword: (email: string) =>
    api.post<{ success: boolean; message: string; sent?: boolean; devResetToken?: string }>(
      '/auth/forgot-password',
      { email },
    ),
  resetPassword: (token: string, password: string, confirmPassword: string) =>
    api.post<{ success: boolean }>('/auth/reset-password', {
      token,
      password,
      confirmPassword,
    }),
  verifyEmail: (token: string) =>
    api.post<{ success: boolean }>('/auth/verify-email', { token }),
  resendVerification: () =>
    api.post<{ success: boolean; sent: boolean; autoVerified?: boolean }>(
      '/auth/resend-verification',
    ),
  changePassword: (newPassword: string, confirmPassword: string, currentPassword?: string) =>
    api.post<{ success: boolean }>('/auth/change-password', {
      currentPassword,
      newPassword,
      confirmPassword,
    }),
  changeEmail: (email: string, currentPassword?: string) =>
    api.post<{
      success: boolean;
      sent: boolean;
      autoApplied?: boolean;
      pendingEmail?: string;
      email?: string;
      devToken?: string;
    }>('/auth/change-email', { email, currentPassword }),
  confirmEmailChange: (token: string) =>
    api.post<{ success: boolean; email: string }>('/auth/change-email/confirm', { token }),
  // Same-origin so production does not send the browser to localhost.
  // Next.js proxies /api to BACKEND_URL.
  oauthUrl: (provider: 'google' | 'facebook') => `/api/auth/oauth/${provider}`,
};

export const usersService = {
  getProfile: (username: string) => api.get<User>(`/users/${encodeURIComponent(username)}`),
  search: (q: string, take = 20, role?: 'JOBSEEKER' | 'COMPANY') => {
    const qs = new URLSearchParams({ q, take: String(take) });
    if (role) qs.set('role', role);
    return api.get<{ users: User[] }>(`/users/search?${qs.toString()}`);
  },
  suggestions: () => api.get<{ users: User[] }>('/users/suggestions'),
  follow: (username: string) =>
    api.post<{ following: boolean; requested: boolean }>(
      `/users/${encodeURIComponent(username)}/follow`,
    ),
  followers: (username: string) =>
    api.get<{ users: User[] }>(`/users/${encodeURIComponent(username)}/followers`),
  following: (username: string) =>
    api.get<{ users: User[] }>(`/users/${encodeURIComponent(username)}/following`),
  updateProfile: (input: Record<string, unknown>) =>
    api.patch<Profile>('/users/me/profile', input),
  addExperience: (input: Record<string, unknown>) =>
    api.post<Experience>('/users/me/experiences', input),
  updateExperience: (id: string, input: Record<string, unknown>) =>
    api.patch<Experience>(`/users/me/experiences/${id}`, input),
  deleteExperience: (id: string) => api.delete(`/users/me/experiences/${id}`),
  addEducation: (input: Record<string, unknown>) =>
    api.post<Education>('/users/me/educations', input),
  updateEducation: (id: string, input: Record<string, unknown>) =>
    api.patch<Education>(`/users/me/educations/${id}`, input),
  deleteEducation: (id: string) => api.delete(`/users/me/educations/${id}`),
  followRequests: () => api.get<{ requests: FollowRequest[] }>('/users/me/follow-requests'),
  acceptFollowRequest: (id: string) =>
    api.post<{ success: boolean }>(`/users/me/follow-requests/${id}/accept`),
  rejectFollowRequest: (id: string) =>
    api.post<{ success: boolean }>(`/users/me/follow-requests/${id}/reject`),
  block: (username: string) =>
    api.post<{ blocked: boolean }>(`/users/${encodeURIComponent(username)}/block`),
  unblock: (username: string) =>
    api.delete<{ blocked: boolean }>(`/users/${encodeURIComponent(username)}/block`),
  blocked: () => api.get<{ users: User[] }>('/users/me/blocked'),
  report: (username: string, reason: string, details?: string) =>
    api.post<{ success: boolean }>(`/users/${encodeURIComponent(username)}/report`, {
      reason,
      details,
    }),
  deleteAccount: (input: { password?: string; confirmUsername?: string }) =>
    api.delete<{ success: boolean }>('/users/me', input),
};

export const postsService = {
  feed: (params?: { username?: string; take?: number; skip?: number }) => {
    const qs = new URLSearchParams();
    if (params?.username) qs.set('username', params.username);
    if (params?.take) qs.set('take', String(params.take));
    if (params?.skip) qs.set('skip', String(params.skip));
    const query = qs.toString();
    return api.get<{ posts: Post[] }>(`/posts${query ? `?${query}` : ''}`);
  },
  search: (q: string) =>
    api.get<{ posts: Post[] }>(`/posts/search?q=${encodeURIComponent(q)}`),
  get: (id: string) => api.get<Post>(`/posts/${id}`),
  create: (input: {
    content: string;
    visibility?: PostVisibility;
    attachments?: Omit<Attachment, 'id'>[];
  }) => api.post<Post>('/posts', input),
  update: (
    id: string,
    input: {
      content?: string;
      visibility?: PostVisibility;
      attachments?: Omit<Attachment, 'id'>[];
    },
  ) => api.patch<Post>(`/posts/${id}`, input),
  remove: (id: string) => api.delete<{ success: boolean }>(`/posts/${id}`),
  react: (id: string, type: ReactionType) =>
    api.post<{
      reactions: Record<string, number>;
      reactionCount: number;
      myReaction: ReactionType | null;
    }>(`/posts/${id}/react`, { type }),
  reactors: (id: string) =>
    api.get<{ reactors: { type: ReactionType; user: User; createdAt: string }[] }>(
      `/posts/${id}/reactions`,
    ),
  repost: (id: string, content?: string) => api.post<Post>(`/posts/${id}/repost`, { content }),
  hide: (id: string) => api.post<{ success: boolean }>(`/posts/${id}/hide`),
  unhide: (id: string) => api.delete<{ success: boolean }>(`/posts/${id}/hide`),
  report: (id: string, reason: string, details?: string) =>
    api.post<{ success: boolean }>(`/posts/${id}/report`, { reason, details }),
  share: (id: string, input: { username?: string; conversationId?: string; message?: string }) =>
    api.post<{ conversationId: string; message: Message }>(`/posts/${id}/share`, input),
  comments: (id: string) => api.get<Comment[]>(`/posts/${id}/comments`),
  addComment: (id: string, input: { content: string; parentId?: string }) =>
    api.post<Comment>(`/posts/${id}/comments`, input),
  likeComment: (postId: string, commentId: string) =>
    api.post<{ liked: boolean; likeCount: number }>(
      `/posts/${postId}/comments/${commentId}/like`,
    ),
  deleteComment: (postId: string, commentId: string) =>
    api.delete<{ success: boolean }>(`/posts/${postId}/comments/${commentId}`),
};

export const jobsService = {
  list: (params?: {
    q?: string;
    location?: string;
    type?: JobType;
    company?: string;
    sort?: 'newest' | 'oldest' | 'salary' | 'applicants';
    take?: number;
    skip?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.location) qs.set('location', params.location);
    if (params?.type) qs.set('type', params.type);
    if (params?.company) qs.set('company', params.company);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.take) qs.set('take', String(params.take));
    if (params?.skip) qs.set('skip', String(params.skip));
    const query = qs.toString();
    return api.get<{ jobs: Job[]; total: number; take: number; skip: number }>(
      `/jobs${query ? `?${query}` : ''}`,
    );
  },
  get: (id: string) => api.get<Job>(`/jobs/${id}`),
  mine: () => api.get<{ jobs: Job[] }>('/jobs/me'),
  myApplications: () => api.get<{ applications: JobApplication[] }>('/jobs/me/applications'),
  create: (input: {
    title: string;
    description: string;
    location: string;
    type: JobType;
    salaryMin?: number;
    salaryMax?: number;
    questions?: { prompt: string; required?: boolean }[];
  }) => api.post<Job>('/jobs', input),
  update: (
    id: string,
    input: {
      title?: string;
      description?: string;
      location?: string;
      type?: JobType;
      salaryMin?: number | null;
      salaryMax?: number | null;
      status?: 'OPEN' | 'CLOSED';
    },
  ) => api.patch<Job>(`/jobs/${id}`, input),
  remove: (id: string) => api.delete<{ success: boolean }>(`/jobs/${id}`),
  applicants: (id: string, status?: ApplicationStatus) =>
    api.get<{ applications: JobApplication[] }>(
      `/jobs/${id}/applications${status ? `?status=${status}` : ''}`,
    ),
  apply: (id: string, coverLetter?: string) =>
    api.post<JobApplication>(`/jobs/${id}/apply`, { coverLetter }),
  withdraw: (id: string) => api.delete<{ success: boolean }>(`/jobs/${id}/apply`),
  setApplicationStatus: (jobId: string, applicationId: string, status: ApplicationStatus) =>
    api.patch<JobApplication>(`/jobs/${jobId}/applications/${applicationId}`, { status }),
  inviteToInterview: (
    jobId: string,
    applicationId: string,
    input: { message: string; scheduledAt?: string },
  ) =>
    api.post<{ success: boolean }>(
      `/jobs/${jobId}/applications/${applicationId}/interview`,
      input,
    ),
  sendOffer: (jobId: string, applicationId: string, input: { message: string }) =>
    api.post<{ success: boolean }>(`/jobs/${jobId}/applications/${applicationId}/offer`, input),
};

export interface HomeDashboard {
  firstName: string;
  role: 'JOBSEEKER' | 'COMPANY';
  activeApplications: number;
  interviewsThisWeek: number;
  unreadMessages: number;
  draft: { applicationId: string; jobId: string; jobTitle: string; step: number } | null;
  primaryAction: { href: string; label: string };
  empty: boolean;
  pipeline?: Record<string, number>;
  openJobs?: number;
  profileCompletion?: number;
  upcoming?: {
    id: string;
    scheduledAt: string;
    endsAt?: string | null;
    timezone?: string;
    format?: string;
    response?: string;
    meetingUrl?: string | null;
    location?: string | null;
    application: {
      id: string;
      job: { title: string; company: { username: string; profile: { company: string | null } | null } };
      applicant: { username: string };
    };
  }[];
  recent?: { id: string; status: ApplicationStatus; updatedAt: string; job: { title: string }; applicant: { username: string } }[];
}

export const applicationsService = {
  dashboard: () => api.get<HomeDashboard>('/applications/dashboard'),
  mine: (params?: { q?: string; status?: ApplicationStatus; take?: number; skip?: number }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status) qs.set('status', params.status);
    if (params?.take) qs.set('take', String(params.take));
    if (params?.skip) qs.set('skip', String(params.skip));
    const query = qs.toString();
    return api.get<{ applications: JobApplication[]; total: number; take: number; skip: number }>(
      `/applications/mine${query ? `?${query}` : ''}`,
    );
  },
  saveDraft: (input: {
    jobId: string;
    step?: number;
    coverLetter?: string;
    documentId?: string;
    answers?: { questionId: string; answer: string }[];
  }) => api.post<Record<string, unknown>>('/applications/drafts', input),
  get: (id: string) => api.get<Record<string, unknown>>(`/applications/${id}`),
  submit: (id: string) => api.post<Record<string, unknown>>(`/applications/${id}/submit`),
  review: (id: string, input: { rating?: number; note?: string }) =>
    api.patch<Record<string, unknown>>(`/applications/${id}/review`, input),
  messages: (id: string) =>
    api.get<{ messages: { id: string; content: string; createdAt: string; sender: { username: string } }[] }>(
      `/applications/${id}/messages`,
    ),
  postMessage: (id: string, input: { content: string; documentId?: string }) =>
    api.post(`/applications/${id}/messages`, input),
  bulk: (applicationIds: string[], status: ApplicationStatus) =>
    api.post<{ results: { id: string; ok: boolean; message?: string }[] }>('/applications/bulk', {
      applicationIds,
      status,
    }),
  pipeline: (params?: { jobId?: string; q?: string; status?: ApplicationStatus; sort?: string; take?: number; skip?: number }) => {
    const qs = new URLSearchParams();
    if (params?.jobId) qs.set('jobId', params.jobId);
    if (params?.q) qs.set('q', params.q);
    if (params?.status) qs.set('status', params.status);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.take) qs.set('take', String(params.take));
    if (params?.skip) qs.set('skip', String(params.skip));
    const query = qs.toString();
    return api.get<{
      applications: {
        id: string;
        jobId: string;
        status: ApplicationStatus;
        rating: number | null;
        createdAt: string;
        updatedAt: string;
        hasCv: boolean;
        job: { id: string; title: string };
        applicant: {
          id: string;
          username: string;
          profile: { avatarUrl: string | null; headline: string | null } | null;
        };
      }[];
      total: number;
      counts: Record<string, number>;
      jobs: { id: string; title: string; status: string }[];
    }>(`/applications/pipeline${query ? `?${query}` : ''}`);
  },
  forJob: (
    jobId: string,
    params?: { q?: string; status?: ApplicationStatus; sort?: string; take?: number; skip?: number },
  ) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status) qs.set('status', params.status);
    if (params?.sort) qs.set('sort', params.sort);
    if (params?.take) qs.set('take', String(params.take));
    if (params?.skip) qs.set('skip', String(params.skip));
    const query = qs.toString();
    return api.get<{ applications: JobApplication[]; total: number }>(
      `/jobs/${jobId}/applications${query ? `?${query}` : ''}`,
    );
  },
};

export const documentsService = {
  latestCv: () =>
    api.get<{ id: string; name: string; mimeType: string; size: number; createdAt: string } | null>(
      '/documents/cv/latest',
    ),
  listCvs: () =>
    api.get<{
      activeId: string | null;
      items: { id: string; name: string; mimeType: string; size: number; createdAt: string; active: boolean }[];
    }>('/documents/cv'),
  selectCv: (id: string) =>
    api.post<{ id: string; name: string; mimeType: string; size: number; createdAt: string; active: boolean }>(
      `/documents/cv/${id}/select`,
      {},
    ),
  cv: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<{ id: string; name: string; mimeType: string; size: number }>(
      '/documents/cv',
      form,
      true,
    );
  },
  deleteCv: (id?: string) =>
    id ? api.delete<{ deleted: boolean; id: string | null }>(`/documents/${id}`) : api.delete<{ deleted: boolean; id: string | null }>('/documents/cv'),
  attachment: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<{ id: string; name: string; mimeType: string; size: number }>(
      '/documents/attachment',
      form,
      true,
    );
  },
  signedUrl: (id: string) => api.get<{ url: string; expiresAt: string }>(`/documents/${id}/signed-url`),
};

export const interviewsService = {
  list: () =>
    api.get<{
      upcoming: InterviewItem[];
      past: InterviewItem[];
      cancelled: InterviewItem[];
    }>('/interviews'),
  schedule: (input: {
    applicationId: string;
    message: string;
    scheduledAt: string;
    endsAt?: string;
    timezone?: string;
    format?: 'ONLINE' | 'ONSITE' | 'PHONE';
    location?: string;
    meetingUrl?: string;
    instructions?: string;
    durationMins?: number;
  }) => api.post<{ interview: InterviewItem; calendar: CalendarSync }>('/interviews', input),
  respond: (id: string, response: 'ACCEPTED' | 'DECLINED') =>
    api.post(`/interviews/${id}/respond`, { response }),
  cancel: (id: string) => api.post(`/interviews/${id}/cancel`, {}),
  reschedule: (id: string, input: Record<string, unknown>) => api.patch(`/interviews/${id}`, input),
  retryCalendar: (id: string) => api.post<{ calendar: CalendarSync }>(`/interviews/${id}/calendar`, {}),
};

export interface CalendarSync {
  created: boolean;
  provider: 'google' | 'ics';
  eventId?: string;
  error?: string;
}

export interface InterviewItem {
  id: string;
  scheduledAt: string;
  endsAt?: string | null;
  timezone: string;
  format: 'ONLINE' | 'ONSITE' | 'PHONE';
  location?: string | null;
  meetingUrl?: string | null;
  instructions?: string | null;
  message: string;
  status: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
  response: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  calendarEventId?: string | null;
  application: {
    id: string;
    job: { title: string; company: { username: string; profile: { company: string | null } | null } };
    applicant: { username: string; profile?: { headline: string | null } | null };
  };
}

export const recruitmentService = {
  analyzeCv: (documentId: string, fast = false) =>
    api.post<CvReport>('/recruitment/cv/analyze', { documentId, fast }),
  improveCv: (documentId: string, section: 'summary' | 'experience' | 'skills') =>
    api.post<{ section: string; narrative: { available: boolean; text: string | null; error: string | null } }>(
      '/recruitment/cv/improve',
      { documentId, section },
    ),
  analyzeApplication: (id: string) => api.post<CvReport>(`/recruitment/applications/${id}/analyze`, {}),
  matches: (documentId?: string, fast = false) => {
    const qs = new URLSearchParams();
    if (documentId) qs.set('documentId', documentId);
    if (fast) qs.set('fast', '1');
    const query = qs.toString();
    return api.get<JobMatches>(`/recruitment/matches${query ? `?${query}` : ''}`);
  },
  rank: (jobId: string) =>
    api.get<{
      title: string;
      advisory: string;
      applicants: {
        applicationId: string;
        candidateId: string;
        username: string;
        headline: string | null;
        avatarUrl: string | null;
        status: ApplicationStatus;
        score: number;
        why: string;
        matched: string[];
        missing: string[];
        hasCv: boolean;
      }[];
    }>(`/recruitment/jobs/${jobId}/rank`),
  assist: (input: { task: string; jobId?: string; applicationId?: string; text?: string }) =>
    api.post<{ narrative: { available: boolean; text: string | null; error: string | null }; counts?: Record<string, number> }>(
      '/recruitment/assist',
      input,
    ),
  savedJobs: () => api.get<{ jobs: (Job & { savedAt?: string })[] }>('/recruitment/saved/jobs'),
  saveJob: (jobId: string) => api.post(`/recruitment/saved/jobs/${jobId}`, {}),
  unsaveJob: (jobId: string) => api.delete(`/recruitment/saved/jobs/${jobId}`),
  savedCandidates: () =>
    api.get<{
      candidates: { id: string; username: string; profile: { avatarUrl: string | null; headline: string | null; location: string | null } | null }[];
    }>('/recruitment/saved/candidates'),
  saveCandidate: (candidateId: string) => api.post(`/recruitment/saved/candidates/${candidateId}`, {}),
  unsaveCandidate: (candidateId: string) => api.delete(`/recruitment/saved/candidates/${candidateId}`),
};

export interface CvExperience {
  title: string;
  company: string;
  location: string | null;
  start: string | null;
  end: string | null;
  bullets: string[];
}

export interface CvProfile {
  fullName: string | null;
  headline: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  links: string[];
  summary: string | null;
  experience: CvExperience[];
  education: { school: string; degree: string | null; field: string | null; start: string | null; end: string | null }[];
  skills: string[];
  languages: { name: string; level: string | null }[];
  certifications: string[];
  projects: { name: string; description: string | null; technologies: string[] }[];
  seniority: string | null;
  yearsExperience: number | null;
  targetRoles: string[];
  bestRole: string | null;
  ats: { score: number; strengths: string[]; issues: string[]; keywordTips: string[] };
  provider: string | null;
  extractedBy: 'model' | 'text';
  isCv?: boolean;
  documentKind?: string | null;
  rejectReason?: string | null;
}

export interface CvReport {
  documentName: string;
  readable: boolean;
  signals: Record<string, boolean>;
  missing: string[];
  match: { score: number; matched: string[]; missing: string[]; basis: string } | null;
  preview: string;
  highlights?: string[];
  narrative: { available: boolean; text: string | null; error: string | null; provider?: string | null };
  advisory?: string;
  profile?: CvProfile;
}

export interface JobMatches {
  sourceReady: boolean;
  documentId?: string | null;
  documentName: string | null;
  refined?: boolean;
  profile: CvProfile;
  jobs: {
    id: string;
    title: string;
    location: string;
    type: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP';
    salaryMin: number | null;
    salaryMax: number | null;
    company: string;
    score: number;
    matched: string[];
    missing: string[];
    why: string;
  }[];
}

export const calendarService = {
  status: () =>
    api.get<{ configured: boolean; connected: boolean; email: string | null }>('/calendar/google/status'),
  start: () => api.get<{ url: string }>('/calendar/google/start'),
};

export const conversationsService = {
  unreadCount: () => api.get<{ count: number }>('/conversations/unread-count'),
  list: (params?: { archived?: boolean; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.archived) qs.set('archived', '1');
    if (params?.q) qs.set('q', params.q);
    const query = qs.toString();
    return api.get<{ conversations: Conversation[] }>(
      `/conversations${query ? `?${query}` : ''}`,
    );
  },
  create: (input: { username?: string; userId?: string }) =>
    api.post<{ conversation: Conversation; created: boolean }>('/conversations', input),
  get: (id: string) => api.get<Conversation>(`/conversations/${id}`),
  messages: (id: string, q?: string) =>
    api.get<{ messages: Message[] }>(
      `/conversations/${id}/messages${q ? `?q=${encodeURIComponent(q)}` : ''}`,
    ),
  send: (
    id: string,
    input: { content?: string; replyToId?: string; attachments?: Attachment[] },
  ) => api.post<Message>(`/conversations/${id}/messages`, input),
  read: (id: string) => api.post<{ success: boolean; readAt: string }>(`/conversations/${id}/read`),
  update: (id: string, input: { archived?: boolean; muted?: boolean }) =>
    api.patch<Conversation>(`/conversations/${id}`, input),
  remove: (id: string) => api.delete<{ success: boolean }>(`/conversations/${id}`),
  editMessage: (messageId: string, content: string) =>
    api.patch<Message>(`/conversations/messages/${messageId}`, { content }),
  deleteMessage: (messageId: string) =>
    api.delete<Message>(`/conversations/messages/${messageId}`),
  reactMessage: (messageId: string, emoji: string) =>
    api.post<Message>(`/conversations/messages/${messageId}/react`, { emoji }),
  pinMessage: (messageId: string) =>
    api.post<Message>(`/conversations/messages/${messageId}/pin`),
};

export const notificationsService = {
  list: () => api.get<Notification[]>('/notifications'),
  unreadCount: () => api.get<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.post<{ success: boolean }>('/notifications/read-all'),
  remove: (id: string) => api.delete<{ success: boolean }>(`/notifications/${id}`),
  removeAll: () => api.delete<{ success: boolean; count: number }>('/notifications'),
};

export const aiService = {
  listConversations: (q?: string) =>
    api.get<AiConversation[]>(
      `/ai/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`,
    ),
  createConversation: (title?: string) =>
    api.post<AiConversation>('/ai/conversations', { title }),
  getConversation: (id: string) => api.get<AiConversation>(`/ai/conversations/${id}`),
  renameConversation: (id: string, title: string) =>
    api.patch<AiConversation>(`/ai/conversations/${id}`, { title }),
  deleteConversation: (id: string) => api.delete<{ success: boolean }>(`/ai/conversations/${id}`),
  sendMessage: (
    id: string,
    input: { content?: string; attachments?: Attachment[] },
  ) =>
    api.post<{ userMessage: unknown; assistantMessage: unknown; conversationId: string }>(
      `/ai/conversations/${id}/messages`,
      input,
    ),
  regenerate: (id: string) =>
    api.post<{ assistantMessage: unknown; conversationId: string }>(
      `/ai/conversations/${id}/regenerate`,
    ),
  sendMessageStream: (
    id: string,
    input: { content?: string; attachments?: Attachment[] },
    onToken: (token: string) => void,
    signal?: AbortSignal,
  ) =>
    api.streamPost(`/ai/conversations/${id}/messages/stream`, input, onToken, signal),
  regenerateStream: (
    id: string,
    onToken: (token: string) => void,
    signal?: AbortSignal,
  ) => api.streamPost(`/ai/conversations/${id}/regenerate/stream`, {}, onToken, signal),
  share: (id: string) =>
    api.post<{ token: string; path: string }>(`/ai/conversations/${id}/share`),
  unshare: (id: string) => api.delete<{ success: boolean }>(`/ai/conversations/${id}/share`),
  getShared: (token: string) => api.get<SharedAiConversation>(`/ai/shared/${token}`),
};

export const uploadService = {
  async avatar(file: File) {
    const form = new FormData();
    form.append('file', file);
    return api.post<{ url: string }>('/upload/avatar', form, true);
  },
  async file(file: File) {
    const form = new FormData();
    form.append('file', file);
    return api.post<Attachment>('/upload/file', form, true);
  },
};

export const callsService = {
  start: (input: { calleeUsername?: string; calleeId?: string; type: CallType }) =>
    api.post<Call>('/calls', input),
  history: () => api.get<Call[]>('/calls/history'),
  get: (id: string) => api.get<Call>(`/calls/${id}`),
  accept: (id: string) => api.patch<Call>(`/calls/${id}/accept`),
  reject: (id: string) => api.patch<Call>(`/calls/${id}/reject`),
  end: (id: string) => api.patch<Call>(`/calls/${id}/end`),
  createMeeting: (input: {
    title: string;
    description?: string;
    scheduledAt?: string;
    participantUsernames?: string[];
  }) => api.post<Meeting>('/meetings', input),
  meetings: () => api.get<Meeting[]>('/meetings'),
  meeting: (roomCode: string) => api.get<Meeting>(`/meetings/${roomCode}`),
  joinMeeting: (roomCode: string) => api.post<Meeting>(`/meetings/${roomCode}/join`),
  leaveMeeting: (roomCode: string) =>
    api.post<{ success: boolean }>(`/meetings/${roomCode}/leave`),
  endMeeting: (roomCode: string) => api.post<Meeting>(`/meetings/${roomCode}/end`),
};

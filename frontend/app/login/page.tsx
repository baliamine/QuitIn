import { AuthShell } from '@/components/auth/AuthShell';
import { LoginForm } from '@/components/auth/LoginForm';

export const metadata = { title: 'Log in · QUITIN' };

function noticeFor(params: {
  oauth?: string;
  provider?: string;
  reset?: string;
  verified?: string;
  message?: string;
}): { message: string; tone: 'success' | 'warning' } | undefined {
  if (params.oauth === 'unconfigured') {
    const provider = params.provider
      ? params.provider.charAt(0).toUpperCase() + params.provider.slice(1)
      : 'This provider';
    return {
      tone: 'warning',
      message: `${provider} sign-in is not configured yet. Add the OAuth client ID and secret to backend/.env, then restart the backend.`,
    };
  }
  if (params.oauth === 'error') {
    if (params.message === 'state') {
      return { tone: 'warning', message: 'That sign-in could not be confirmed. Start it again from this page.' };
    }
    if (params.message === 'cancelled') {
      return { tone: 'warning', message: 'Sign-in was cancelled.' };
    }
    if (params.message && params.message.length < 200) return { tone: 'warning', message: params.message };
    return {
      tone: 'warning',
      message: 'We could not complete that sign-in. Please try again or use your email and password.',
    };
  }
  if (params.reset) {
    return { tone: 'success', message: 'Your password was updated. Log in with your new password.' };
  }
  if (params.verified) {
    return { tone: 'success', message: 'Your email is verified. Log in to continue.' };
  }
  return undefined;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: {
    redirect?: string;
    oauth?: string;
    provider?: string;
    reset?: string;
    verified?: string;
    message?: string;
  };
}) {
  const notice = noticeFor(searchParams);
  return (
    <AuthShell screen="login">
      <LoginForm
        redirectTo={searchParams.redirect}
        notice={notice?.message}
        noticeTone={notice?.tone}
      />
    </AuthShell>
  );
}

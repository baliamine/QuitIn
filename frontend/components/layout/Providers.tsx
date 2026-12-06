'use client';

import { LocaleProvider } from '@/components/i18n/LocaleProvider';
import { AuthProvider } from '@/hooks/useAuth';
import { CallProvider } from '@/components/calls/CallProvider';
import { ToastProvider } from '@/components/ui/Toast';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LocaleProvider>
      <ToastProvider>
        <AuthProvider>
          <CallProvider>{children}</CallProvider>
        </AuthProvider>
      </ToastProvider>
    </LocaleProvider>
  );
}

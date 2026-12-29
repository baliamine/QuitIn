'use client';

import { useCallback, useEffect, useState } from 'react';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { Navbar } from '@/components/layout/Navbar';
import { NavigationProgress } from '@/components/layout/NavigationProgress';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { cn } from '@/lib/utils';

const SIDEBAR_KEY = 'quitin-sidebar';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_KEY) === 'collapsed');
    } catch {
      // Preference stays expanded when storage is blocked.
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? 'collapsed' : 'expanded');
      } catch {
        // The toggle still applies for this visit.
      }
      return next;
    });
  }, []);

  return (
    <ProtectedRoute>
      <NavigationProgress />
      <div className={cn('min-h-screen transition-[padding] duration-200', collapsed ? 'md:pl-16' : 'md:pl-60')}>
        <AppSidebar collapsed={collapsed} onToggle={toggleCollapsed} mobileOpen={menuOpen} onClose={closeMenu} />
        <Navbar onMenu={() => setMenuOpen(true)} />
        <main className="mx-auto w-full min-w-0 max-w-[1400px] overflow-x-hidden px-4 pb-24 pt-6 md:pb-10">{children}</main>
      </div>
    </ProtectedRoute>
  );
}

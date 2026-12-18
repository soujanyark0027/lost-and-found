import { useCallback, useEffect, useState } from 'react';
import { AdminWorkspace } from './components/admin/AdminWorkspace.tsx';
import { AuthPortal } from './components/auth/AuthPortal.tsx';
import { StudentWorkspace } from './components/student/StudentWorkspace.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { apiRequest } from './lib/api.ts';
import type { AuthUser, HealthStatus } from './types/api.ts';

function FinditApp() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  const loadSessionAndHealth = useCallback(async () => {
    try {
      const healthRes = await apiRequest<HealthStatus>('/api/health');
      setHealth(healthRes);

      if (healthRes.services.database.connected) {
        try {
          const meRes = await apiRequest<{ user: AuthUser }>('/api/auth/me');
          setUser(meRes.user);
        } catch {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    loadSessionAndHealth();
  }, [loadSessionAndHealth]);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed to clear client state even if session already expired
    }
    setUser(null);
    await loadSessionAndHealth();
  };

  if (bootstrapping) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="text-center">
          <p className="font-display text-lg font-bold text-slate-900">FINDIT</p>
          <p className="mt-1 text-sm text-slate-600">Loading secure campus workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPortal health={health} onAuthenticated={(u) => setUser(u)} />;
  }

  if (user.role === 'ADMIN') {
    return <AdminWorkspace user={user} onLogout={handleLogout} />;
  }

  return (
    <StudentWorkspace
      user={user}
      health={health}
      onUserUpdated={(updated) => setUser(updated)}
      onLogout={handleLogout}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FinditApp />
    </ErrorBoundary>
  );
}

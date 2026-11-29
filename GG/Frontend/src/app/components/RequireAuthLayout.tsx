import { Navigate, Outlet } from 'react-router';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function RequireAuthLayout() {
  const { userId, status, sessionExpired } = useAuth();
  // Wait for GET /api/auth/me so a refresh doesn't flash to /login.
  if (status === 'loading') {
    return (
      <div className="size-full flex items-center justify-center p-6">
        <Loader2 className="w-7 h-7 animate-spin text-accent-blue" />
      </div>
    );
  }
  if (!userId) {
    return <Navigate to={sessionExpired ? '/login?expired=1' : '/login'} replace />;
  }
  return <Outlet />;
}

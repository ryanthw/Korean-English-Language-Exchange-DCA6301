import { Navigate } from 'react-router';
import { useAuth } from '../context/AuthContext';

export function IndexRedirect() {
  const { userId, status } = useAuth();
  if (status === 'loading') return null;
  if (userId) {
    return <Navigate to="/home" replace />;
  }
  return <Navigate to="/login" replace />;
}

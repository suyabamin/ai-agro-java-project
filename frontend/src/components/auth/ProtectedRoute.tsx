import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, type PerspectiveMode } from '../../context/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactElement;
  requiredRole?: PerspectiveMode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, requiredRole }) => {
  const { isAuthenticated, loading, userRole } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', fontFamily: 'system-ui, sans-serif' }}>
        <p style={{ color: '#2D6A4F', fontWeight: 600 }}>Loading AgroAI workspace...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredRole && userRole !== requiredRole) {
    const fallbackPath = userRole === 'farmer' ? '/farmer/dashboard' : '/dashboard';
    return <Navigate to={fallbackPath} replace />;
  }

  return children;
};

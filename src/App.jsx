import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/auth/Login';
import DashboardLayout from './components/layout/DashboardLayout';
import DashboardOverview from './components/dashboard/DashboardOverview';
import AnalyticsView from './components/analytics/AnalyticsView';
import ReportsView from './components/reports/ReportsView';
import NotFound from './components/common/NotFound';
import { clearSavedStore } from './utils/dashboardApi';

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    try {
      return Boolean(sessionStorage.getItem('auth_user') || localStorage.getItem('auth_user'));
    } catch {
      return false;
    }
  });

  const [user, setUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem('auth_user') || localStorage.getItem('auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const handleLogin = (userData) => {
    clearSavedStore(true);
    setUser(userData);
    setIsAuthenticated(true);
    try {
      sessionStorage.setItem('auth_user', JSON.stringify(userData));
    } catch (e) {
      console.error('Failed to save session to storage', e);
    }
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem('auth_user');
      sessionStorage.removeItem('auth_token');
      localStorage.removeItem('auth_user');
      localStorage.removeItem('auth_token');
      clearSavedStore(true);
    } catch (e) {
      console.error('Failed to clear session storage', e);
    }

    setUser(null);
    setIsAuthenticated(false);

    // Current redirection code:
    /*
    const vyaptiLogoutUrl =
      import.meta.env?.VITE_VYAPTI_LOGOUT_URL ||
      'http://172.20.204.231/VYAPTI_RETAIL_SUITE/index.aspx';

    if (typeof window !== 'undefined' && window.location) {
      if (typeof window.location.replace === 'function') {
        window.location.replace(vyaptiLogoutUrl);
      } else {
        window.location.href = vyaptiLogoutUrl;
      }
    }
    */
  };

  return (
    <BrowserRouter>
      <Routes>
        {/* Public Login Route */}
        <Route
          path="/login"
          element={
            isAuthenticated ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <Login onLogin={handleLogin} />
            )
          }
        />

        {/* Protected Dashboard Shell Routes */}
        <Route
          element={
            isAuthenticated ? (
              <DashboardLayout user={user} onLogout={handleLogout} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        >
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardOverview />} />
          <Route path="/analytics" element={<AnalyticsView />} />
          <Route path="/reports" element={<ReportsView />} />
        </Route>

        {/* Professional 404 Error Page for any unmapped URL */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;

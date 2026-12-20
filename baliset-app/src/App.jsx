import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage } from './pages/LoginPage.jsx';
import { RoomPage } from './pages/RoomPage.jsx';
import { getAuthToken, onUnauthorized } from './services/apiClient.js';
import { fetchCurrentUser, logoutAccount } from './services/authService.js';

const StudioPage = lazy(() =>
  import('./pages/StudioPage.jsx').then((mod) => ({ default: mod.StudioPage }))
);

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(() => Boolean(getAuthToken()));

  const handleLogout = useCallback(() => {
    logoutAccount();
    setUser(null);
  }, []);

  useEffect(() => {
    onUnauthorized(() => {
      setUser(null);
    });
    const token = getAuthToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    fetchCurrentUser()
      .then((profile) => {
        setUser(profile);
      })
      .catch(() => {
        logoutAccount();
        setUser(null);
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, []);

  if (checkingAuth) {
    return (
      <div className="authCheckingShell">
        <div className="authCheckingText">VALIDANDO PASSAPORTE DE ARRAKIS...</div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={user ? <Navigate to="/app" replace /> : <LoginPage onAuthenticated={setUser} />}
        />
        <Route path="/room/:code" element={<RoomPage />} />
        <Route
          path="/app"
          element={
            user ? (
              <Suspense
                fallback={
                  <div className="authCheckingShell">
                    <div className="authCheckingText">CARREGANDO ESTÚDIO DE ARRAKIS...</div>
                  </div>
                }
              >
                <StudioPage user={user} onLogout={handleLogout} />
              </Suspense>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route path="/" element={<Navigate to={user ? '/app' : '/login'} replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

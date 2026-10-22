import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import { useState, useEffect, useCallback } from 'react';
import MonthView from './pages/MonthView';
import WeekView from './pages/WeekView';
import Stats from './pages/Stats';
import { getAuthStatus, onSignedOut, SignedOutError, ACCESS_LOGOUT_URL } from './api/client';
import './App.css';

export default function App() {
  // 'loading' | 'authenticated' | 'signed-out' | 'error'
  const [authStatus, setAuthStatus] = useState('loading');
  const [authError, setAuthError] = useState('');

  const checkAuth = useCallback(async () => {
    setAuthStatus('loading');
    try {
      await getAuthStatus();
      setAuthStatus('authenticated');
    } catch (err) {
      if (err instanceof SignedOutError) {
        setAuthStatus('signed-out');
      } else {
        setAuthError(err.message || 'Could not reach the server.');
        setAuthStatus('error');
      }
    }
  }, []);

  useEffect(() => { checkAuth(); }, [checkAuth]);
  useEffect(() => onSignedOut(() => setAuthStatus('signed-out')), []);

  if (authStatus === 'loading') return null;

  if (authStatus === 'signed-out') {
    return (
      <div className="auth-notice">
        <p>Your Cloudflare Access session has ended.</p>
        <button className="auth-notice-btn" onClick={() => window.location.reload()}>RELOAD</button>
      </div>
    );
  }

  if (authStatus === 'error') {
    return (
      <div className="auth-notice">
        <p>{authError}</p>
        <button className="auth-notice-btn" onClick={checkAuth}>RETRY</button>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <div className="app">
        <header className="app-header">
          <div className="header-left">
            <h1 className="logo">
              <span className="logo-mark">◼</span> PUNCH
            </h1>
            <span className="logo-sub">WORK HOURS TRACKER</span>
          </div>
          <nav className="header-nav">
            <NavLink to="/month" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              MONTH
            </NavLink>
            <NavLink to="/" end className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              WEEK
            </NavLink>
            <NavLink to="/stats" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
              STATS
            </NavLink>
            <button className="nav-link nav-logout" onClick={() => window.location.assign(ACCESS_LOGOUT_URL)}>
              SIGN OUT
            </button>
          </nav>
        </header>
        <main className="app-main">
          <Routes>
            <Route path="/" element={<WeekView />} />
            <Route path="/month" element={<MonthView />} />
            <Route path="/stats" element={<Stats />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

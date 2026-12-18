/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminView } from './components/AdminView';
import { AmbientCursorSpotlight } from './components/AmbientCursorSpotlight';
import { DigitalPassView } from './components/DigitalPassView';
import { ActiveView, Navbar } from './components/Navbar';
import { PurchaseView } from './components/PurchaseView';
import { ScannerView } from './components/ScannerView';
import { TicketZone } from './types';
import { apiUrl, safeParseJson } from './utils/api';

const SESSION_STORAGE_KEY = 'mosly_session_token';

type RouteState =
  | { view: ActiveView }
  | { view: 'pass'; token: string };

function parseLocationRoute(): RouteState {
  const pathname = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const rawHash = window.location.hash.replace(/^#/, '');
  const [hashPath, hashQuery] = rawHash.split('?');
  const normalizedHash = hashPath.toLowerCase();

  if (normalizedHash === 'pase' || pathname === '/pase') {
    const params = new URLSearchParams(hashQuery || window.location.search || '');
    return { view: 'pass', token: params.get('t') || '' };
  }
  if (pathname === '/admin' || normalizedHash === 'admin') {
    return { view: 'admin' };
  }
  if (
    pathname === '/escaner' ||
    pathname === '/scanner' ||
    pathname === '/puerta' ||
    normalizedHash === 'escaner' ||
    normalizedHash === 'scanner' ||
    normalizedHash === 'puerta'
  ) {
    return { view: 'scanner' };
  }
  return { view: 'purchase' };
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocationRoute());
  const [selectedZone, setSelectedZone] = useState<TicketZone>('general');
  const [authToken, setAuthToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const formSectionRef = useRef<HTMLDivElement | null>(null);

  const verifySession = useCallback(async (tokenOverride?: string | null) => {
    setIsCheckingAuth(true);
    const activeToken = tokenOverride !== undefined ? tokenOverride : authToken;

    if (!activeToken) {
      setIsAuthenticated(false);
      setIsCheckingAuth(false);
      return;
    }

    try {
      const response = await fetch(apiUrl('/admin/ordenes'), {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
      });
      if (response.ok) {
        setIsAuthenticated(true);
      } else {
        setIsAuthenticated(false);
        setAuthToken(null);
        try {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
        } catch {
          // Ignore storage restrictions
        }
      }
    } catch {
      setIsAuthenticated(false);
    } finally {
      setIsCheckingAuth(false);
    }
  }, [authToken]);

  useEffect(() => {
    verifySession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const syncRoute = () => {
      setRoute(parseLocationRoute());
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  useEffect(() => {
    // Bloquear menú contextual (clic derecho) y atajos de inspección / ver código fuente
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      const isModifier = e.ctrlKey || e.metaKey;

      if (
        e.key === 'F12' ||
        (isModifier && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
        (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U')) ||
        (isModifier && (key === 'U' || key === 'S'))
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleNavigate = useCallback((view: ActiveView) => {
    setRoute({ view });
    const pathMap: Record<ActiveView, string> = {
      purchase: '/',
      admin: '/admin',
      scanner: '/escaner',
    };
    if (window.location.pathname !== pathMap[view] || window.location.hash) {
      window.history.pushState(null, '', pathMap[view]);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleScrollToSection = useCallback(
    (sectionId: 'inicio' | 'entradas' | 'pasarela' | 'confirmar-pago' | 'zonas' | 'pagos' | 'reserva') => {
      const aliasMap: Record<string, string> = {
        zonas: 'entradas',
        pagos: 'pasarela',
        reserva: 'confirmar-pago',
      };
      const elementId = aliasMap[sectionId] || sectionId;

      if (route.view !== 'purchase') {
        handleNavigate('purchase');
        window.setTimeout(() => {
          document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      } else {
        document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [route.view, handleNavigate],
  );

  const handleQuickReserve = useCallback(() => {
    handleScrollToSection('entradas');
  }, [handleScrollToSection]);

  const handleAuthenticated = useCallback((token: string | null) => {
    if (token) {
      setAuthToken(token);
      try {
        sessionStorage.setItem(SESSION_STORAGE_KEY, token);
      } catch {
        // Ignore storage restrictions
      }
    }
    setIsAuthenticated(true);
  }, []);

  const handleLogout = useCallback(async () => {
    // Invalidar el token en el servidor antes de limpiar la sesión local
    const currentToken = authToken;
    setAuthToken(null);
    setIsAuthenticated(false);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
    if (currentToken) {
      try {
        await fetch(apiUrl('/admin/logout'), {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${currentToken}`,
          },
        });
      } catch {
        // Fallo silencioso: la sesión local ya fue limpiada
      }
    }
  }, [authToken]);

  const activeNavView: ActiveView = route.view === 'pass' ? 'purchase' : route.view;

  return (
    <div className="min-h-screen flex flex-col bg-[#09090B] text-zinc-50">
      <AmbientCursorSpotlight />
      <Navbar
        activeView={activeNavView}
        onNavigate={handleNavigate}
        onScrollToSection={handleScrollToSection}
        onQuickReserve={handleQuickReserve}
      />

      <div className="flex-1">
        {route.view === 'purchase' && (
          <PurchaseView
            selectedZone={selectedZone}
            onSelectZone={setSelectedZone}
            formSectionRef={formSectionRef}
          />
        )}
        {route.view === 'admin' && (
          <AdminView
            authToken={authToken}
            isAuthenticated={isAuthenticated}
            isCheckingAuth={isCheckingAuth}
            onAuthenticated={handleAuthenticated}
            onLogout={handleLogout}
          />
        )}
        {route.view === 'scanner' && (
          <ScannerView
            authToken={authToken}
            isAuthenticated={isAuthenticated}
            isCheckingAuth={isCheckingAuth}
            onAuthenticated={handleAuthenticated}
            onLogout={handleLogout}
          />
        )}
        {route.view === 'pass' && (
          <DigitalPassView
            token={route.token}
            onBackToStore={() => handleNavigate('purchase')}
          />
        )}
      </div>

      <footer className="relative z-10 border-t border-white/10 bg-[#09090B]/75 backdrop-blur-xl py-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div>MOSLY · Taquilla Oficial</div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleScrollToSection('inicio')}
              className="hover:text-amber-400 transition-colors"
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => handleScrollToSection('entradas')}
              className="hover:text-amber-400 transition-colors"
            >
              Zonas y Entradas
            </button>
            <button
              type="button"
              onClick={() => handleScrollToSection('pasarela')}
              className="hover:text-amber-400 transition-colors"
            >
              Cuentas de Pago
            </button>
            <button
              type="button"
              onClick={() => handleScrollToSection('confirmar-pago')}
              className="hover:text-amber-400 transition-colors"
            >
              Reportar Pago
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

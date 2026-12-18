import React, { useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { apiUrl, safeReadJson } from '../utils/api';
import { handleMagneticLeave, handleMagneticMove, handleSpotlightMove } from '../utils/spotlight';
import { PageBackdrop } from './PageBackdrop';

interface AuthGateProps {
  title: string;
  subtitle: string;
  backgroundImage?: string;
  onAuthenticated: (token: string | null) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  title,
  subtitle,
  backgroundImage,
  onAuthenticated,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const response = await fetch(apiUrl('/login'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const result = await safeReadJson<{
        token?: string;
        message?: string;
        error?: string;
        usuario?: { nombre?: string; rol?: string };
      }>(response);

      if (!result.data) {
        const detail = result.isHtml
          ? `HTTP ${result.status} (respuesta HTML)`
          : result.isEmpty
          ? `HTTP ${result.status} (respuesta vacía)`
          : `HTTP ${result.status}`;
        throw new Error(`No se recibió respuesta JSON válida desde la API (${detail}).`);
      }

      if (!response.ok || !result.data.token) {
        throw new Error(result.data.message || result.data.error || 'Credenciales inválidas.');
      }

      setPassword('');
      onAuthenticated(result.data.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-[calc(100vh-8rem)]">
      {backgroundImage && <PageBackdrop imageSrc={backgroundImage} alt={title} />}
      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-8rem)] max-w-7xl items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
        <div
          onPointerMove={handleSpotlightMove}
          className="mosly-spotlight-card mosly-glass-panel w-full max-w-md overflow-hidden rounded-2xl border border-white/15 p-7 sm:p-8"
        >
          <div className="flex items-center gap-2.5 text-amber-400">
            <KeyRound className="h-5 w-5" />
            <span className="text-xs font-semibold tracking-wider uppercase">Acceso de Equipo</span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-zinc-50">{title}</h1>
          <p className="mt-1.5 text-sm text-zinc-300/90">{subtitle}</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="staff-email" className="block text-xs font-medium text-zinc-200">
                Correo electrónico
              </label>
              <input
                id="staff-email"
                type="email"
                required
                autoFocus
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@moslyproductions.com"
                className="mosly-glass-subcard mt-1.5 w-full rounded-lg border border-white/15 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            <div>
              <label htmlFor="staff-password" className="block text-xs font-medium text-zinc-200">
                Clave de acceso
              </label>
              <input
                id="staff-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="mosly-glass-subcard mt-1.5 w-full rounded-lg border border-white/15 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/35 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200 backdrop-blur-sm"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              onPointerMove={(e) => handleMagneticMove(e, 2.5)}
              onPointerLeave={handleMagneticLeave}
              className="mosly-cta-btn inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-amber-400 shadow-lg shadow-amber-500/20 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verificando...</span>
                </>
              ) : (
                <span>Ingresar</span>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};

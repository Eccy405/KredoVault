import { useState, type FormEvent } from 'react';
import { Lock, Mail, ShieldCheck, Sparkles, UserPlus, LogIn, AlertTriangle } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthViewProps {
  onEnterDemo: () => void;
}

export function AuthView({ onEnterDemo }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!supabase) {
      setError('Supabase no está configurado en .env. Puedes usar el Modo Demo Local o configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
      return;
    }

    if (!email.trim() || password.length < 6) {
      setError('Ingresa un correo válido y una contraseña de al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setInfo('Cuenta creada. Revisa tu correo para confirmar tu cuenta y luego inicia sesión.');
          setMode('login');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo autenticar.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Ambient neon purple glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[340px] rounded-full bg-purple-600/20 blur-[120px]" />

      <div className="w-full max-w-md relative z-10 space-y-6">
        {/* Brand header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-500/40 shadow-[0_0_24px_rgba(147,51,234,0.45)] mx-auto">
            <ShieldCheck className="w-7 h-7 text-purple-400" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Kredo<span className="text-purple-400">Vault</span>
          </h1>
          <p className="text-sm text-zinc-400">
            Control de Gastos, Deudas &amp; Meta Hardware en COP
          </p>
        </div>

        {/* Auth Card */}
        <div className="vault-card rounded-2xl p-6 space-y-5">
          {!isSupabaseConfigured && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 flex gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-300">Supabase pendiente de configuración</p>
                <p className="text-amber-200/80">
                  Agrega <code className="text-amber-100">VITE_SUPABASE_URL</code> y{' '}
                  <code className="text-amber-100">VITE_SUPABASE_ANON_KEY</code> en tu archivo{' '}
                  <code className="text-amber-100">.env</code>, o prueba el MVP ahora mismo en Modo Demo.
                </p>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0b0a12] border border-purple-500/20">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'login'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LogIn className="w-4 h-4" />
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'signup'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              Crear cuenta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Correo electrónico</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="vault-input w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Contraseña</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="vault-input w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}

            {info && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300">
                {info}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !isSupabaseConfigured}
              className="neon-button w-full py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading
                ? 'Conectando...'
                : mode === 'login'
                  ? 'Entrar a KredoVault'
                  : 'Registrar cuenta con Supabase'}
            </button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-zinc-800" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-[#12101c] px-2.5 text-zinc-500">o explora sin registro</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onEnterDemo}
            className="w-full py-2.5 px-4 rounded-xl border border-purple-500/35 bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 text-sm font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-purple-400" />
            Probar en Modo Demo Local (COP)
          </button>
        </div>

        <p className="text-center text-xs text-zinc-500">
          Protegido con Supabase Auth &amp; Row Level Security (RLS)
        </p>
      </div>
    </div>
  );
}

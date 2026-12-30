'use client';

import { Check, Copy, Monitor } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { login } from '../../lib/api/auth';
import { ApiError } from '../../lib/api/client';
import { Brand } from '../../components/brand';
import { inputClass, PasswordInput } from '../../components/users/password-input';

type Demo = { email: string; password: string };

function CopyField({ label, value }: { label: string; value: string }) {
  const [feedback, setFeedback] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Copiado');
    } catch {
      setFeedback('Selecciona el texto y cópialo manualmente.');
    }
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <button type="button" aria-label={`Copiar ${label.toLowerCase()}`} onClick={copy} onBlur={() => setFeedback('')}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-blue-300 hover:bg-blue-400/10">
          {feedback === 'Copiado' ? <Check size={15} /> : <Copy size={15} />}
          <span aria-live="polite">{feedback === 'Copiado' ? feedback : 'Copiar'}</span>
        </button>
      </div>
      <code className="block select-all break-all rounded-lg border border-slate-700 bg-[#0b1426] px-3 py-2.5 text-sm text-blue-100">{value}</code>
      {feedback && feedback !== 'Copiado' && <p role="status" className="mt-1 text-sm text-amber-200">{feedback}</p>}
    </div>
  );
}

export default function LoginForm({ demo, radar }: { demo?: Demo; radar: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);

    try {
      const user = await login(email.trim(), password);
      router.replace(radar && user.role === 'ADMIN' ? '/captacion' : '/dashboard');
      router.refresh();
    } catch (loginError) {
      if (loginError instanceof ApiError && loginError.status === 401) setError('Correo o contraseña incorrectos.');
      else if (loginError instanceof ApiError && loginError.status === 429) setError('Demasiados intentos. Espera un minuto e intenta nuevamente.');
      else if (loginError instanceof ApiError && loginError.status === 408) setError('El servidor tardó demasiado. Intenta nuevamente.');
      else setError('No pudimos conectar con el servidor. Verifica tu conexión e intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="dark flex min-h-dvh items-center justify-center bg-[var(--background)] px-4 py-8 text-[var(--foreground)]">
      <title>Iniciar sesión | CRM Clientes</title>
      <div className={`grid w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xl shadow-black/20 ${demo ? 'max-w-3xl md:grid-cols-2' : 'max-w-sm'}`}>
      <section className="min-w-0 p-6 sm:p-8">
        <Brand />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Iniciar sesión</h1>
        <p className="mt-1 text-sm text-slate-300">Accede al espacio interno del equipo.</p>
        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium">
            Correo electrónico
            <input className={`${inputClass} mt-2`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
          </label>
          <div className="text-sm font-medium">
            <label htmlFor="login-password">Contraseña</label>
            <PasswordInput id="login-password" value={password} onChange={setPassword} autoComplete="current-password" />
          </div>
          {error && <p className="rounded-lg bg-red-400/10 px-3 py-2 text-sm text-red-200" role="alert">{error}</p>}
          <button className="min-h-11 w-full rounded-lg bg-[var(--primary)] px-4 py-2.5 font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60" type="submit" disabled={loading}>
            {loading ? 'Validando...' : 'Iniciar sesión'}
          </button>
        </form>
      </section>
      {demo && (
        <aside aria-labelledby="demo-title" className="flex min-w-0 flex-col justify-center border-t border-[var(--border)] bg-[var(--surface-secondary)] p-6 sm:p-8 md:border-t-0 md:border-l">
          <h2 id="demo-title" className="flex items-center gap-2 text-lg font-semibold">
            <Monitor size={20} className="text-blue-300" /> Acceso de prueba
          </h2>
          <p className="mt-1 text-sm text-slate-300">Administrador local · Datos ficticios</p>
          <div className="my-5 space-y-3">
            <CopyField label="Correo electrónico" value={demo.email} />
            <CopyField label="Contraseña" value={demo.password} />
          </div>
          <button type="button" disabled={loading} className="min-h-11 rounded-lg border border-blue-400/70 px-3 font-medium text-blue-200 hover:bg-blue-400/10"
            onClick={() => {
              setEmail(demo.email);
              setPassword(demo.password);
              setError(null);
            }}>
            Rellenar ambos campos
          </button>
        </aside>
      )}
      </div>
    </main>
  );
}

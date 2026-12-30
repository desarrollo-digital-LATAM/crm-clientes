import { headers } from 'next/headers';
import LoginForm from './login-form';
import { radarEnabled } from '../../lib/radar-local';

export default async function LoginPage() {
  const request = await headers();
  const host = '127.0.0.1:45430';
  const email = process.env.CRM_DEMO_EMAIL;
  const password = process.env.CRM_DEMO_PASSWORD;
  const local = process.env.CRM_LOCAL_ONLY === '1' && !process.env.VERCEL
    && process.env.BACKEND_URL === 'http://127.0.0.1:45431'
    && request.get('host') === host
    && (request.get('x-forwarded-host') ?? host) === host
    && ['none', 'same-origin'].includes(request.get('sec-fetch-site') ?? 'none');

  if (local && email === 'admin@example.test' && password && /^[a-f0-9]{24}$/.test(password)) {
    return <LoginForm demo={{ email, password }} radar={await radarEnabled()} />;
  }
  return <LoginForm radar={await radarEnabled()} />;
}

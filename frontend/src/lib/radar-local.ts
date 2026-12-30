import { headers } from 'next/headers';

export const origin = 'http://127.0.0.1:45430';
const backend = 'http://127.0.0.1:45431';

export async function radarEnabled() {
  if (process.env.VERCEL) return false;
  // Las marcas privadas solo se inyectan al arrancar, después de compilar.
  const request = await headers();
  if (process.env.CRM_RADAR_LOCAL !== '1' || process.env.CRM_LOCAL_ONLY !== '1'
    || process.env.BACKEND_URL !== backend) return false;
  const host = new URL(origin).host;
  return request.get('host') === host && (request.get('x-forwarded-host') ?? host) === host
    && ['none', 'same-origin'].includes(request.get('sec-fetch-site') ?? 'none');
}

export async function radarAccess() {
  if (!await radarEnabled()) return 404;
  const cookie = (await headers()).get('cookie');
  if (!cookie) return 401;
  try {
    const res = await fetch(`${backend}/api/auth/me`, {
      headers: { cookie }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return res.status === 401 ? 401 : 403;
    return (await res.json()).role === 'ADMIN' ? 200 : 403;
  } catch {
    return 503;
  }
}

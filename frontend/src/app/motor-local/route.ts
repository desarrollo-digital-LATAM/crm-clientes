import { origin, radarAccess } from '../../lib/radar-local';

export async function POST(request: Request) {
  const channel = request.headers.get('x-canal');
  if (request.headers.get('origin') !== origin || !channel ||
    !['estado', 'general', 'desarrollo', 'diseno', 'privada', 'negocios'].includes(channel)) {
    return new Response(null, { status: 403 });
  }
  const status = await radarAccess();
  if (status !== 200) return new Response(null, { status });
  const key = process.env.CRM_RADAR_KEY;
  if (!key) return new Response(null, { status: 503 });
  const business = channel === 'negocios';
  if (business && Number(request.headers.get('content-length') ?? Infinity) > 32768) {
    return new Response(null, { status: 413 });
  }
  try {
    const res = await fetch(`http://127.0.0.1:45438/${channel}`, {
      method: channel === 'estado' ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${key}` },
      body: business ? await request.text() : undefined,
      cache: 'no-store', redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(business ? 65000 : channel === 'estado' ? 2000 : 14000)]),
    });
    if (res.ok) return Response.json(await res.json(), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    // El motor es opcional y no comparte la sesión del CRM.
  }
  return new Response(null, { status: 503 });
}

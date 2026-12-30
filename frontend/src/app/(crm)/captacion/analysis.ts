export const channels = {
  general: 'WordPress Jobs · General',
  desarrollo: 'WordPress Jobs · Desarrollo',
  diseno: 'WordPress Jobs · Diseño',
  privada: 'Convocatorias privadas verificadas',
};
type Channel = keyof typeof channels;
export type Engine = { ready: boolean; privateSource: 'missing' | 'ready' | 'error' };
type Entry = {
  url: string; title: string; date: string; age: number;
  service: string; hint: string; reason: string;
};
export type Review = { service: string; city: string; evidence: string; contact: string; budget: string };
export type Candidate = Entry & { privateSource: boolean; review?: Review };
export type Report = {
  entries: number; unique: number; duplicates: number; discarded: number;
  attempted: Channel[]; errors: Channel[]; completed: Channel[];
  events: string[]; candidates: Candidate[];
};
export function emptyReport(): Report {
  return { entries: 0, unique: 0, duplicates: 0, discarded: 0,
    attempted: [], errors: [], completed: [], events: [], candidates: [] };
}

async function request(channel: Channel | 'estado', signal?: AbortSignal) {
  const res = await fetch('/motor-local', { method: 'POST', signal, headers: { 'X-Canal': channel } });
  if (res.status === 401 || res.status === 403) throw new Error('Se necesita una sesión de administrador local.');
  if (!res.ok) throw new Error('Motor sin respuesta. Comprueba el servicio con npm run dev:status.');
  return res.json();
}
export async function engineStatus(): Promise<Engine> {
  const status = await request('estado');
  if (status.ready !== true) throw new Error('Motor no disponible.');
  return status;
}

function evaluate(report: Report, rows: Entry[], channel: Channel, seen: Set<string>, previous: Set<string>) {
  const reasons = new Map<string, number>();
  let repeated = 0, known = 0, recent = 0, candidates = 0, dated = 0;
  const privateSource = channel === 'privada';
  for (const row of rows) {
    report.entries++;
    if (row.url && seen.has(row.url)) { repeated++; continue; }
    if (row.url) {
      seen.add(row.url);
      if (previous.has(row.url)) known++;
      if (row.date || row.reason === 'Fuera de plazo') dated++;
      if (row.date) recent++;
    }
    if (row.reason || !row.date || !/^https:\/\/[\w.-]+\/[\w%/-]+$/.test(row.url)) {
      const reason = row.reason || 'Datos incompletos';
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      report.discarded++;
      continue;
    }
    report.candidates.push({ ...row, privateSource });
    candidates++;
  }
  report.unique = seen.size;
  report.duplicates += repeated;
  report.events.push(`Publicaciones recuperadas: ${rows.length} · Duplicadas por URL: ${repeated} · Vistas antes: ${known}.`,
    `Antigüedad: ${recent} de ${dated} con fecha dentro de los últimos 7 días.`);
  if (recent) report.events.push(privateSource
    ? 'Se comprobó el dominio peruano configurado y se buscaron indicios de servicio web en el enlace.'
    : 'Se evaluaron palabras de ubicación, servicio y contratación en el título y el texto del anuncio.');
  for (const [reason, count] of reasons) report.events.push(`Descarte: ${reason} (${count}).`);
  if (candidates) report.events.push(`Candidatas encontradas: ${candidates}. Falta revisar el original.`);
  report.candidates.sort((a, b) => a.age - b.age);
}

export async function analyze(engine: Engine, signal: AbortSignal, previous: Set<string>, update: (r: Report) => void) {
  const report = emptyReport();
  const seen = new Set<string>();
  // Publicar instantáneas completas al cambiar de canal, sin mezclar dos pasadas.
  const publish = () => update(structuredClone(report));
  for (const channel of Object.keys(channels) as Channel[]) {
    if (signal.aborted) break;
    if (channel === 'privada' && engine.privateSource !== 'ready') continue;
    report.attempted.push(channel);
    report.events.push(`Consultando ${channels[channel]}…`);
    publish();
    try {
      const result = await request(channel, signal);
      if (signal.aborted) break;
      if (!Array.isArray(result.rows)) {
        report.errors.push(channel);
        report.events.push(`${channels[channel]}: ${result.error || 'Respuesta inválida'}.`);
        continue;
      }
      evaluate(report, result.rows, channel, seen, previous);
      report.completed.push(channel);
    } catch (error) {
      if (signal.aborted) break;
      report.errors.push(channel);
      report.events.push(`Error en ${channels[channel]}.`);
      publish();
      throw error;
    }
  }
  for (const url of seen) previous.add(url);
  const state = signal.aborted ? 'Detenida' : report.errors.length ? 'Finalizada con errores' : 'Finalizada';
  report.events.push(`Búsqueda ${state.toLowerCase()}. Pendientes de revisión: ${report.candidates.length}.`);
  publish();
  return state;
}

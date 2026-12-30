'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ChevronDown, Clock3, Database, Radar, Search, Square } from 'lucide-react';
import { analyze, emptyReport, engineStatus, type Candidate, type Review } from './analysis';
import { Original, ReviewDialog } from './review';

const panel = 'rounded-xl border border-[var(--border)] bg-[var(--surface)]';
const muted = 'text-[var(--muted-foreground)]';
const other = ['Facebook', 'TikTok', 'Instagram', 'Threads', 'LinkedIn', 'Google', 'Workana'];
const headings = ['Publicación', 'Servicio', 'Ubicación', 'Plataforma', 'Antigüedad', 'Contactos', 'Revisión', 'Original'];

export function Analyzer() {
  const engine = useQuery({ queryKey: ['radar', 'estado'], queryFn: engineStatus, retry: false, refetchOnWindowFocus: false });
  const [report, setReport] = useState(emptyReport);
  const [phase, setPhase] = useState('En espera');
  const [elapsed, setElapsed] = useState(0);
  const [editing, setEditing] = useState<Candidate>();
  const [failure, setFailure] = useState('');
  const controller = useRef<AbortController | null>(null);
  const previous = useRef(new Set<string>());
  const running = phase === 'Buscando';
  const verified = report.candidates.filter(row => row.review).length;
  const pending = report.candidates.length - verified;
  const sources = new Set(report.attempted.map(channel => channel === 'privada' ? 'privada' : 'wordpress')).size;
  const metrics = [
    ['Fuentes consultadas', sources], ['Publicaciones', report.entries], ['Enlaces únicos', report.unique],
    ['Duplicados', report.duplicates], ['Descartados', report.discarded], ['Pendientes', pending], ['Verificadas', verified],
  ];
  useEffect(() => () => controller.current?.abort(), []);

  async function search() {
    if (controller.current || !engine.data) return;
    if (verified && !window.confirm('La nueva búsqueda reemplazará las revisiones de esta vista. ¿Continuar?')) return;
    const active = new AbortController();
    controller.current = active;
    setPhase('Buscando');
    setFailure('');
    const start = performance.now();
    const tick = () => setElapsed((performance.now() - start) / 1000);
    tick();
    const timer = window.setInterval(tick, 100);
    try {
      setPhase(await analyze(engine.data, active.signal, previous.current, setReport));
    } catch (error) {
      setPhase('Error');
      setFailure(error instanceof Error ? error.message : 'No se pudo completar la búsqueda.');
    } finally {
      window.clearInterval(timer);
      tick();
      controller.current = null;
    }
  }

  function decide(review?: Review) {
    if (!editing) return;
    const age = Date.now() - Date.parse(editing.date);
    const expired = age > 604800000 || age < 0;
    const keep = review && !expired;
    const message = keep ? 'Oportunidad verificada manualmente' : expired ? 'Descarte: fuera de plazo' : 'Descarte manual';
    setReport({
      ...report, discarded: report.discarded + (keep ? 0 : 1),
      events: [...report.events, `${message}: ${editing.title}.`],
      candidates: keep ? report.candidates.map(row => row === editing ? { ...row, review } : row)
        : report.candidates.filter(row => row !== editing),
    });
    setEditing(undefined);
  }

  const error = failure || engine.error?.message;
  function sourceStatus(isPrivate: boolean) {
    if (error) return 'Error';
    if (!engine.data) return 'Comprobando motor';
    if (isPrivate && engine.data.privateSource !== 'ready') return engine.data.privateSource === 'missing' ? 'Requiere configuración' : 'Error';
    const match = (channel: string) => (channel === 'privada') === isPrivate;
    if (report.errors.some(match)) return 'Error';
    if (report.attempted.some(c => match(c) && !report.completed.includes(c))) return running ? 'Consultando' : 'Interrumpida';
    const count = report.completed.filter(match).length;
    if (count === (isPrivate ? 1 : 3)) return 'Operativa';
    return count ? 'Parcial' : 'Lista para consultar';
  }

  return <section className="mx-auto -mt-3 grid min-w-0 max-w-[1520px] grid-cols-1 gap-4">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><Radar size={25} className="text-[var(--primary)]" />Radar comercial</h1>
          <span role="status" className={`inline-flex items-center gap-1.5 text-sm ${error ? 'text-[var(--danger)]' : 'text-[var(--success)]'}`}>
            <span className="size-2 rounded-full bg-current" />{error ? 'Error de conexión' : engine.isPending ? 'Comprobando motor' : phase}
          </span>
        </div>
        <p className={`mt-1 ${muted}`}>Perú · Últimos 7 días · Hasta 5 oportunidades verificadas</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`mr-2 flex items-center gap-1.5 tabular-nums ${muted}`} title="Tiempo transcurrido"><Clock3 size={16} />{elapsed.toFixed(1)} s</span>
        <button type="button" onClick={search} disabled={running || !engine.data || !!error}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50"><Search size={17} />Buscar clientes</button>
        <button type="button" onClick={() => controller.current?.abort()} disabled={!running}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--field-border)] bg-[var(--surface)] px-3 font-medium disabled:opacity-50"><Square size={14} />Detener</button>
      </div>
    </div>
    {error && <p role="alert" className="text-[var(--danger)]">{error} <button className="underline" onClick={() => {
      setFailure(''); void engine.refetch();
    }}>Comprobar motor</button></p>}
    <dl className={`${panel} grid grid-cols-2 gap-y-4 py-4 sm:grid-cols-4 xl:grid-cols-7`}>
      {metrics.map(([label, value], i) => <div key={label} className="border-[var(--border)] px-3 xl:not-first:border-l">
        <dt className={`text-[13px] ${muted}`}>{label}</dt>
        <dd className={`mt-1 text-2xl font-semibold tabular-nums ${i === 6 ? 'text-[var(--success)]' : i === 5 ? 'text-[var(--warning)]' : ''}`}>{value}</dd>
      </div>)}
    </dl>
    <div className={`${panel} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-1 px-5 py-4">
        <h2 className="text-base font-semibold">Oportunidades</h2>
        <span className={`text-[13px] ${muted}`}>La verificación es manual. Las revisiones solo duran en esta vista.</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[895px] text-left text-[13px]">
          <thead className={`bg-[var(--surface-secondary)] ${muted}`}><tr>
            {headings.map(label => <th className="px-3 py-2.5 font-medium first:pl-5" key={label}>{label}</th>)}
          </tr></thead>
          <tbody>
            {report.candidates.map(row => <tr key={row.url} className="border-t border-[var(--border)] *:px-3 *:py-3 [&_td]:[overflow-wrap:anywhere]">
              <td className="max-w-52 font-medium first:pl-5">{row.title}</td>
              <td className="max-w-36">{row.review?.service || row.service}</td>
              <td className="max-w-32">{row.review?.city || (row.privateSource ? 'Perú' : row.hint)}{!row.review && <div className={muted}>Por validar</div>}</td>
              <td className="max-w-40">{row.privateSource ? row.hint : 'WordPress Jobs'}</td>
              <td className="whitespace-nowrap" title={new Date(row.date).toLocaleString('es-PE', { timeZone: 'America/Lima' }) + ' Lima'}>{Math.floor(row.age / 24 / 3600)} d {Math.floor(row.age / 3600) % 24} h</td>
              <td className="max-w-32">{row.review?.contact || 'Sin verificar'}</td>
              <td><button type="button" disabled={running || (!row.review && verified >= 5)} onClick={() => setEditing(row)}
                className={`rounded-md px-2 py-1.5 font-medium underline-offset-2 enabled:hover:underline disabled:opacity-60 ${row.review ? 'bg-emerald-500/10 text-[var(--success)]' : 'bg-amber-500/10 text-[var(--warning)]'}`}>
                {row.review ? 'Verificada' : 'Pendiente'}</button></td>
              <td><Original row={row} /></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {!report.candidates.length && <p className={`px-4 py-8 text-center ${muted}`}>
        {running ? 'Consultando las fuentes disponibles…' : error ? 'Comprueba la conexión del motor para volver a buscar.' : phase === 'En espera' ? 'Pulsa «Buscar clientes» para consultar las fuentes disponibles.'
          : 'Sin oportunidades para mostrar. Consulta la actividad para ver los motivos.'}
      </p>}
    </div>
    <details className={`${panel} group`}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 font-semibold">
        <Activity size={18} className="text-[var(--primary)]" />Actividad del analizador
        <span className={`font-normal ${muted}`}>({report.events.length})</span><ChevronDown className="ml-auto group-open:rotate-180" size={17} />
      </summary>
      <div className="max-h-56 overflow-auto border-t border-[var(--border)] px-5 py-3 text-[13px]">
        {!report.events.length && <p className={muted}>Todavía no se ha consultado ninguna fuente.</p>}
        <ol className="space-y-1.5">{report.events.toReversed().map((message, i) =>
          <li className="flex gap-3" key={report.events.length - i}><span className={`tabular-nums ${muted}`}>{report.events.length - i}</span>{message}</li>)}</ol>
      </div>
    </details>
    <div className={`${panel} px-5 py-4`}>
      <h2 className="flex items-center gap-2 font-semibold"><Database size={17} className="text-[var(--primary)]" />Fuentes disponibles</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {['WordPress Jobs', 'Convocatorias privadas verificadas'].map((name, index) => {
          const status = sourceStatus(index === 1);
          return <div key={name} className="flex flex-wrap items-center justify-between gap-1 rounded-lg bg-[var(--surface-secondary)] px-3 py-2.5">
            <span>{name}</span><span className={`text-[13px] font-medium ${status === 'Operativa' ? 'text-[var(--success)]' : status === 'Error' ? 'text-[var(--danger)]' : muted}`}>{status}</span>
          </div>;
        })}
      </div>
      <p className={`mt-3 text-[13px] ${muted}`}>Sin integración: {other.join(' · ')}.</p>
      <p className={`mt-1 text-[13px] ${muted}`}>Se comparan enlaces y palabras clave. Revisa el original para confirmar comprador, vigencia, ubicación y contacto.</p>
    </div>
    {editing && <ReviewDialog row={editing} onClose={() => setEditing(undefined)} decide={decide} />}
  </section>;
}

import { ExternalLink } from 'lucide-react';
import { FormDialog } from '../../../components/form-dialog';
import type { Candidate, Review } from './analysis';

const lima = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
const fields = [
  ['service', 'Servicio solicitado'], ['city', 'Ciudad o distrito (opcional)'],
  ['evidence', 'Evidencia de que el comprador pertenece al mercado peruano'],
  ['contact', 'Canal de propuesta, sin datos personales'], ['budget', 'Presupuesto (opcional)'],
] as const;

export function Original({ row }: { row: Candidate }) {
  return <a href={`${row.url}/`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir original: ${row.title}`}
    className="inline-flex items-center gap-1 py-2 text-[var(--primary)] hover:underline">Abrir <ExternalLink size={14} /></a>;
}

export function ReviewDialog({ row, onClose, decide }: {
  row: Candidate; onClose: () => void; decide: (review?: Review) => void;
}) {
  return <FormDialog labelledBy="review-title" className="h-dvh w-full justify-end" onClose={onClose}>
    <form className="flex w-full max-w-lg flex-col gap-3 overflow-auto bg-[var(--surface)] p-6" onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const field = (name: string) => String(values.get(name) ?? '').trim();
      decide({ service: field('service'), city: field('city'), evidence: field('evidence'),
        contact: field('contact'), budget: field('budget') });
    }}>
      <h2 id="review-title" className="text-lg font-semibold">Revisar publicación</h2>
      <p className="break-words">{row.title} · <Original row={row} /></p>
      <p className="text-sm text-[var(--muted-foreground)]">{lima.format(new Date(row.date))} (Lima) · Indicio: {row.hint}</p>
      {fields.map(([name, label]) => <label key={name} className="grid gap-1 text-sm">{label}
        <input name={name} className="rounded-md border bg-[var(--background)] px-3 py-2" maxLength={130}
          pattern=".*\S.*" required={name !== 'budget' && name !== 'city'}
          defaultValue={row.review?.[name] ?? (name === 'service' ? row.service : '')} />
      </label>)}
      <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" required defaultChecked={!!row.review} />
        Revisé el original: compra privada en Perú, vigente, única, publicada en los últimos siete días y con canal de propuesta.</label>
      <div className="mt-auto flex flex-wrap gap-3 pt-3">
        <button className="rounded-lg bg-[var(--primary)] px-4 py-2 font-semibold text-[var(--primary-foreground)]">Confirmar</button>
        <button type="button" className="px-2 text-[var(--danger)]" onClick={() => decide()}>Descartar</button>
        <button type="button" className="ml-auto px-2" data-dismiss>Cancelar</button>
      </div>
    </form>
  </FormDialog>;
}

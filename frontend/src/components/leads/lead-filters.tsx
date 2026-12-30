'use client';

import { sources } from '../../lib/sources';
import { Search, X } from 'lucide-react';
import type { LeadQuery } from '../../lib/api/leads';
import { LEAD_STATUSES, STATUS_META } from '../../types/leads';

const services = ['Desarrollo web', 'Sistema web', 'ERP', 'CRM', 'SaaS', 'Automatización', 'Inteligencia Artificial', 'Aplicación móvil', 'Otro'];

export function LeadFilters({ query, onChange, showStatus = true }: { query: LeadQuery; onChange: (change: Partial<LeadQuery>) => void; showStatus?: boolean }) {
  const active = Boolean(query.status || query.source || query.serviceInterest || query.search);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 border-y border-[var(--border)] py-2 md:flex-row md:flex-wrap md:items-center">
      <div className="relative min-w-[160px] flex-1 lg:max-w-md">
        <Search size={17} className="absolute left-3 top-3 text-[var(--muted-foreground)]" />
        <input aria-label="Buscar prospectos" value={query.search || ''} onChange={(event) => onChange({ search: event.target.value || undefined, page: 1 })} placeholder="Buscar prospectos..." className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-[var(--muted-foreground)] focus:border-[var(--primary)]" />
      </div>
      <div className="flex flex-wrap gap-2">
        {showStatus && <select aria-label="Filtrar por estado" value={query.status || ''} onChange={(event) => onChange({ status: (event.target.value || undefined) as LeadQuery['status'], page: 1 })} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--primary)]"><option value="">Estado: Todos</option>{LEAD_STATUSES.map((status) => <option key={status} value={status}>{STATUS_META[status].label}</option>)}</select>}
        <select aria-label="Filtrar por origen" value={query.source || ''} onChange={(event) => onChange({ source: event.target.value || undefined, page: 1 })} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none transition-colors focus:border-[var(--primary)]"><option value="">Origen: Todos</option>{[...sources].map(([source,label]) => <option key={source} value={source}>{label}</option>)}</select>
        <select aria-label="Filtrar por servicio" value={query.serviceInterest || ''} onChange={(event) => onChange({ serviceInterest: event.target.value || undefined, page: 1 })} className="h-10 max-w-52 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none transition-colors focus:border-[var(--primary)]"><option value="">Servicio: Todos</option>{services.map((service) => <option key={service} value={service}>{service}</option>)}</select>
        {active && <button type="button" onClick={() => onChange({ search: undefined, status: undefined, source: undefined, serviceInterest: undefined, page: 1 })} className="inline-flex h-10 items-center gap-1 px-2 text-sm font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]" aria-label="Limpiar filtros"><X size={15} /></button>}
      </div>
    </div>
  );
}

'use client';

import { FormDialog } from '../form-dialog';

import { useState } from 'react';
import { EntityMentionInput, type MentionEntity } from './entity-mention-input';

type Props = { initialLeadId?: string; initialLeadName?: string; loading?: boolean; onClose: () => void; onSubmit: (data: { title: string; description?: string; dueAt: string; leadId?: string | null }) => void };

export function ReminderForm({ initialLeadId, initialLeadName, loading, onClose, onSubmit }: Props) {
  const [title, setTitle] = useState(initialLeadName ? `Seguimiento de ${initialLeadName}` : '');
  const [description, setDescription] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [leadId, setLeadId] = useState(initialLeadId ?? '');
  const [selected, setSelected] = useState<MentionEntity | null>(initialLeadId && initialLeadName ? { type: 'LEAD', id: initialLeadId, name: initialLeadName, company: null, leadId: initialLeadId } : null);
  const submit = () => { if (title.trim() && dueAt) onSubmit({ title: title.trim(), description: description.trim() || undefined, dueAt, leadId: leadId || null }); };
  return <FormDialog labelledBy="reminder-form-title" onClose={onClose} className="h-dvh w-full items-center justify-center px-4">
    <div className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 shadow-xl max-h-[95dvh] overflow-y-auto"><div className="flex items-start justify-between gap-4"><div><h2 id="reminder-form-title" className="text-lg font-semibold">Nuevo recordatorio</h2><p className="mt-1 text-sm text-[var(--muted-foreground)]">Usa @ para vincular un contacto. Horario de Lima.</p></div><button type="button" data-dismiss className="text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Cerrar</button></div><div className="mt-5 space-y-4"><EntityMentionInput value={title} selected={selected} onChange={setTitle} onSelect={(entity) => { setSelected(entity); setLeadId(entity.leadId); }} onClear={() => { setSelected(null); setLeadId(''); }} /><textarea aria-label="Descripción opcional" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Descripción opcional" className="min-h-20 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]" /><input aria-label="Fecha y hora del recordatorio" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 text-sm" /></div><div className="mt-6 flex justify-end gap-3"><button type="button" data-dismiss className="h-10 rounded-lg border border-[var(--border)] px-4 text-sm font-medium">Cancelar</button><button type="button" onClick={submit} disabled={!title.trim() || !dueAt || loading} className="h-10 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50">{loading ? 'Guardando...' : 'Crear recordatorio'}</button></div></div></FormDialog>;
}

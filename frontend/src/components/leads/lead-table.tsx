'use client';

import { followUpState } from '../../lib/commercial-time';
import { useRef } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Eye, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import type { Lead } from '../../types/leads';
import { STATUS_META } from '../../types/leads';

const dateFormatter = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hourCycle: 'h23',
  day: '2-digit',
  month: 'short',
  hour: '2-digit', minute: '2-digit',
});

const columnWidths: Record<string, string> = {
  name: 'w-[30%]',
  status: 'w-[152px]',
  assigned: 'hidden xl:table-cell w-[18%]',
  nextFollowUpAt: 'w-[164px]',
  actions: 'w-16',
};

function formatDate(value: string | null) {
  if (!value) return 'Sin fecha';
  return dateFormatter.format(new Date(value));
}

export function LeadTable({ leads, page, totalPages, total, onPage, onEdit, onStatus, onDelete }: { leads: Lead[]; page: number; totalPages: number; total: number; onPage: (page: number) => void; onEdit: (lead: Lead) => void; onStatus: (lead: Lead, status: Lead['status']) => void; onDelete: (lead: Lead) => void }) {
  const columns: ColumnDef<Lead>[] = [
    {
      accessorKey: 'name',
      header: 'Prospecto / Empresa',
      cell: ({ row: { original: lead } }) => (
        <div>
          <Link href={`/leads/${lead.id}`} className="block truncate font-semibold hover:text-[var(--primary)] hover:underline" title={lead.name}>{lead.name}</Link>
          <TruncatedText muted value={lead.company || lead.email || lead.phone} />
        </div>
      ),
    },
    {
      accessorKey: 'serviceInterest',
      header: 'Servicio',
      cell: ({ getValue }) => <TruncatedText value={getValue<string | null>()} />,
    },
    {
      accessorKey: 'status',
      header: 'Estado',
      cell: ({ row }) => <Status lead={row.original} onStatus={onStatus} />,
    },
    {
      id: 'assigned',
      header: 'Responsable',
      cell: ({ row }) => {
        const responsible = row.original.assignedUser?.name || row.original.assignedUser?.email;
        return <TruncatedText value={responsible || 'Sin asignar'} title={row.original.assignedUser?.email} />;
      },
    },
    {
      accessorKey: 'nextFollowUpAt',
      header: 'Seguimiento',
      cell: ({ row }) => <FollowUp lead={row.original} />,
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">Acciones</span>,
      cell: ({ row }) => <RowActions lead={row.original} onEdit={onEdit} onDelete={onDelete} />,
    },
  ];

  // TanStack Table owns internal functions that React Compiler cannot memoize safely.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({ data: leads, columns, getCoreRowModel: getCoreRowModel(), manualPagination: true });

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]">
      <div className="divide-y divide-[var(--border)] md:hidden">
        {leads.map((lead) => (
          <article key={lead.id} className="space-y-2 p-4 [overflow-wrap:anywhere]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/leads/${lead.id}`} className="font-semibold underline">{lead.name}</Link>
                <p className="text-[var(--muted-foreground)]">{lead.company || lead.email || lead.phone}</p>
              </div>
              <RowActions lead={lead} onEdit={onEdit} onDelete={onDelete} />
            </div>
            <p>{lead.serviceInterest || 'Sin servicio indicado'}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Status lead={lead} onStatus={onStatus} />
              <div><span className="sr-only">Seguimiento: </span><FollowUp lead={lead} /></div>
            </div>
          </article>
        ))}
      </div>
      <div className="hidden md:block">
        <table aria-label="Prospectos" className="w-full table-fixed text-left text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-secondary)] text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
            {table.getHeaderGroups().map((group) => <tr key={group.id}>{group.headers.map((header) => <th key={header.id} className={`${columnWidths[header.column.id] || ''} whitespace-nowrap px-3 py-2.5 font-semibold last:px-2`}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>)}</tr>)}
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {table.getRowModel().rows.map((row) => <tr key={row.id} className="h-[52px] transition-colors hover:bg-[var(--surface-secondary)]">{row.getVisibleCells().map((cell) => <td key={cell.id} className={`${columnWidths[cell.column.id] || ''} px-3 py-1.5 align-middle last:px-2`}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 border-t border-[var(--border)] px-4 py-3 text-sm text-[var(--muted-foreground)] sm:flex-row sm:items-center sm:justify-between">
        <span>{total} {total === 1 ? 'prospecto' : 'prospectos'}</span>
        <div className="flex items-center gap-3">
          <span>Página {page} de {Math.max(totalPages, 1)}</span>
          <div className="flex items-center gap-1.5">
            <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="inline-flex h-11 w-11 shrink-0 md:h-9 md:w-9 items-center justify-center rounded-md border border-[var(--border)] transition-colors hover:bg-[var(--muted)] disabled:pointer-events-none disabled:opacity-40" aria-label="Página anterior"><ChevronLeft size={16} /></button>
            <button type="button" disabled={page >= totalPages} onClick={() => onPage(page + 1)} className="inline-flex h-11 w-11 shrink-0 md:h-9 md:w-9 items-center justify-center rounded-md border border-[var(--border)] transition-colors hover:bg-[var(--muted)] disabled:pointer-events-none disabled:opacity-40" aria-label="Página siguiente"><ChevronRight size={16} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TruncatedText({ value, muted = false, title }: { value: string | null; muted?: boolean; title?: string }) {
  return <span className={`block truncate ${muted ? 'text-[13px] text-[var(--muted-foreground)]' : ''}`} title={title || value || undefined}>{value || '—'}</span>;
}

function Status({ lead, onStatus }: { lead: Lead; onStatus: (lead: Lead, status: Lead['status']) => void }) {
  return (
    <select aria-label={`Estado de ${lead.name}`} value={lead.status} disabled={Boolean(lead.client)}
      onChange={(event) => onStatus(lead, event.target.value as Lead['status'])}
      className={`${STATUS_META[lead.status].className} h-11 max-w-full rounded-full px-2 text-[13px] font-semibold md:h-8`}>
      {Object.entries(STATUS_META).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
    </select>
  );
}

function FollowUp({ lead }: { lead: Lead }) {
  const state = followUpState(lead.nextFollowUpAt, lead.status);
  return <div className="text-[13px] leading-[18px]">
    {lead.nextFollowUpAt && <div>{formatDate(lead.nextFollowUpAt)}</div>}
    <span className={state === 'Vencido' ? 'text-[var(--danger)]' : 'text-[var(--muted-foreground)]'}>{state}</span>
  </div>;
}

function RowActions({ lead, onEdit, onDelete }: { lead: Lead; onEdit: (lead: Lead) => void; onDelete: (lead: Lead) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const editRequested = useRef(false);
  const itemClass = 'flex cursor-default select-none items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none transition-colors data-[highlighted]:bg-[var(--muted)]';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button ref={trigger} type="button" className="inline-flex h-11 w-11 shrink-0 md:h-9 md:w-9 items-center justify-center rounded-md text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)] hover:text-[var(--foreground)] data-[state=open]:bg-[var(--muted)] data-[state=open]:text-[var(--foreground)]" aria-label={`Acciones de ${lead.name}`}><MoreHorizontal size={18} /></button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
          <DropdownMenu.Content side="bottom" align="end" sideOffset={6} collisionPadding={8}
            onCloseAutoFocus={(event) => {
              if (!editRequested.current) return;
              event.preventDefault();
              editRequested.current = false;
              trigger.current?.focus();
              onEdit(lead);
            }}
            className="z-50 w-44 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-[var(--foreground)] shadow-md">
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href={`/leads/${lead.id}`}><Eye size={15} />Ver detalle</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => { editRequested.current = true; }}><Pencil size={15} />Editar</DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-[var(--border)]" />
          <DropdownMenu.Item className={`${itemClass} text-[var(--danger)] data-[highlighted]:bg-red-500/10`} onSelect={() => onDelete(lead)}><Trash2 size={15} />Eliminar</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

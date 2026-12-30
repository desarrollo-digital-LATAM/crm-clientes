"use client";

import { Columns3, Plus, RefreshCw, Table2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createLead,
  deleteLead,
  fetchLeads,
  fetchPipeline,
  leadKeys,
  updateLead,
  type LeadQuery,
} from "../../../lib/api/leads";
import { dashboardKeys } from "../../../lib/api/dashboard";
import {
  LEAD_STATUSES,
  type Lead,
  type LeadPayload,
  type LeadStatus,
  type PipelineResponse,
} from "../../../types/leads";
import { LeadFilters } from "../../../components/leads/lead-filters";
import { LeadForm } from "../../../components/leads/lead-form";
import { LeadTable } from "../../../components/leads/lead-table";
import { LeadPipeline } from "../../../components/leads/lead-pipeline";

const initialQuery: LeadQuery = { page: 1, limit: 20 };

export default function LeadsPage() {
  const [query, setQuery] = useState<LeadQuery>(initialQuery);
  const filtered = Boolean(query.status || query.source || query.serviceInterest || query.search);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Lead>();
  const [notice, setNotice] = useState<string>();
  const [view, setView] = useState<"table" | "pipeline">(() => {
    if (typeof window === "undefined") return "table";
    const stored = window.localStorage.getItem("crm-leads-view");
    return stored === "pipeline" ? "pipeline" : "table";
  });
  const queryClient = useQueryClient();
  useEffect(() => {
    const timer = setTimeout(
      () => queryClient.invalidateQueries({ queryKey: ["leads"] }),
      350,
    );
    return () => clearTimeout(timer);
  }, [query.search, queryClient]);
  const leads = useQuery({
    queryKey: ["leads", query],
    queryFn: () => fetchLeads(query),
  });
  const pipelineQuery = {
    search: query.search,
    source: query.source,
    serviceInterest: query.serviceInterest,
  };
  const pipeline = useQuery({
    queryKey: leadKeys.pipeline(pipelineQuery),
    queryFn: () => fetchPipeline(pipelineQuery),
    enabled: view === "pipeline",
  });
  const mutation = useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: LeadPayload }) =>
      id ? updateLead(id, payload) : createLead(payload),
    onSuccess: async (_, variables) => {
      setFormOpen(false);
      setEditing(undefined);
      setNotice(variables.id ? "Prospecto actualizado." : "Prospecto creado.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.recommendations,
        }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.summary }),
      ]);
    },
    onError: () =>
      setNotice("No pudimos conectar con el servidor. Intenta nuevamente."),
  });
  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: Lead["status"] }) =>
      updateLead(id, { status }),
    onSuccess: async () => {
      setNotice("Estado actualizado.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.recommendations,
        }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.summary }),
      ]);
    },
    onError: () =>
      setNotice("No pudimos actualizar el estado. Intenta nuevamente."),
  });
  const removeMutation = useMutation({
    mutationFn: deleteLead,
    onSuccess: async () => {
      setNotice("Prospecto eliminado.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.recommendations,
        }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.summary }),
      ]);
    },
    onError: () =>
      setNotice("No pudimos eliminar el prospecto. Intenta nuevamente."),
  });
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  function changeQuery(change: Partial<LeadQuery>) {
    setQuery((current) => ({ ...current, ...change }));
  }
  function submit(payload: LeadPayload) {
    mutation.mutate({ id: editing?.id, payload });
  }
  function remove(lead: Lead) {
    if (
      window.confirm("¿Eliminar este prospecto? Esta acción no se puede deshacer.")
    )
      removeMutation.mutate(lead.id);
  }
  function openNew() {
    setEditing(undefined);
    setFormOpen(true);
  }
  function changeView(next: "table" | "pipeline") {
    setView(next);
    window.localStorage.setItem("crm-leads-view", next);
  }
  function movePipeline(
    id: string,
    status: LeadStatus,
    previousStatus: LeadStatus,
  ) {
    const key = leadKeys.pipeline(pipelineQuery);
    const previous = queryClient.getQueryData<PipelineResponse>(key);
    queryClient.setQueryData<PipelineResponse>(key, (current) => {
      if (!current) return current;
      const lead = current[previousStatus].find((item) => item.id === id);
      if (!lead) return current;
      return {
        ...current,
        [previousStatus]: current[previousStatus].filter(
          (item) => item.id !== id,
        ),
        [status]: [...current[status], { ...lead, status }],
      };
    });
    statusMutation.mutate(
      { id, status },
      {
        onError: () => {
          queryClient.setQueryData(key, previous);
          setNotice("No pudimos cambiar el estado.");
        },
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ["leads"] });
          queryClient.invalidateQueries({ queryKey: ["dashboard"] });
          queryClient.invalidateQueries({ queryKey: ["leads", "pipeline"] });
          setNotice("Estado actualizado.");
        },
      },
    );
  }

  return (
    <section
      className={`mx-auto ${view === "pipeline" ? "max-w-[1680px]" : "max-w-[1480px]"}`}
    >
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
            Proceso comercial
          </p>
          <h1 className="text-[26px] font-semibold tracking-tight">
            Prospectos
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Gestiona tus oportunidades comerciales y próximos contactos.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] shadow-sm transition-colors hover:bg-[var(--primary-hover)]"
        >
          <Plus size={17} />
          Nuevo prospecto
        </button>
      </div>
      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <LeadFilters
          query={query}
          onChange={changeQuery}
          showStatus={view === "table"}
        />
        <div
          className="flex w-fit shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1"
          role="group"
          aria-label="Vista de prospectos"
        >
          <button
            type="button"
            onClick={() => changeView("table")}
            aria-pressed={view === "table"}
            className={`inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors ${view === "table" ? "bg-[var(--muted)] text-[var(--foreground)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}
          >
            <Table2 size={15} />
            Tabla
          </button>
          <button
            type="button"
            onClick={() => changeView("pipeline")}
            aria-pressed={view === "pipeline"}
            className={`inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors ${view === "pipeline" ? "bg-[var(--muted)] text-[var(--foreground)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}
          >
            <Columns3 size={15} />
            Tablero
          </button>
        </div>
      </div>
      {notice && (
        <div
          className="mt-5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-[var(--success)]"
          role="status"
        >
          {notice}
        </div>
      )}
      {view === "pipeline" ? (
        pipeline.isLoading ? (
          <PipelineSkeleton />
        ) : pipeline.isError ? (
          <div className="mt-7 border border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center">
            <p className="text-[15px] font-medium">
              No pudimos cargar el tablero.
            </p>
            <button
              type="button"
              onClick={() => pipeline.refetch()}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-4 text-sm font-medium"
            >
              <RefreshCw size={15} />
              Reintentar
            </button>
          </div>
        ) : (
          <div className="mt-7">
            <LeadPipeline data={pipeline.data!} onMove={movePipeline} />
          </div>
        )
      ) : leads.isLoading ? (
        <TableSkeleton />
      ) : leads.isError ? (
        <div className="mt-7 border border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center">
          <p className="text-[15px] font-medium">
            No pudimos cargar los prospectos.
          </p>
          <button
            type="button"
            onClick={() => leads.refetch()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium"
          >
            <RefreshCw size={15} />
            Reintentar
          </button>
        </div>
      ) : leads.data?.data.length ? (
        <div className="mt-4">
          <LeadTable
            leads={leads.data.data}
            {...leads.data.pagination}
            onPage={(page) => changeQuery({ page })}
            onEdit={(lead) => {
              setEditing(lead);
              setFormOpen(true);
            }}
            onStatus={(lead, status) =>
              statusMutation.mutate({ id: lead.id, status })
            }
            onDelete={remove}
          />
        </div>
      ) : (
        <div className="mt-7 border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
          <p className="text-[15px] font-medium">
            {filtered
              ? "No encontramos prospectos con estos filtros."
              : "No hay prospectos todavía"}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted-foreground)]">
            {filtered
              ? "Prueba con otros criterios de búsqueda."
              : "Crea tu primer prospecto para comenzar a gestionar el tablero."}
          </p>
          {!filtered && (
            <button
              type="button"
              onClick={openNew}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)]"
            >
              <Plus size={16} />
              Crear prospecto
            </button>
          )}
        </div>
      )}
      {formOpen && (
        <LeadForm
          lead={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(undefined);
          }}
          onSubmit={submit}
          loading={mutation.isPending}
        />
      )}
    </section>
  );
}

function TableSkeleton() {
  return (
    <div
      className="mt-7 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]"
      aria-busy="true"
      aria-hidden="true"
    >
      <div className="h-12 border-b border-[var(--border-subtle)] bg-[var(--surface-secondary)]" />
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="flex gap-4 border-b border-[var(--border-subtle)] px-4 py-4 last:border-0"
        >
          <div className="h-4 w-40 animate-pulse rounded bg-[var(--muted)]" />
          <div className="h-4 w-28 animate-pulse rounded bg-[var(--muted)]" />
          <div className="h-4 w-24 animate-pulse rounded bg-[var(--muted)]" />
        </div>
      ))}
    </div>
  );
}
function PipelineSkeleton() {
  return (
    <div
      className="crm-scrollbar flex gap-4 overflow-hidden py-2"
      aria-busy="true"
      aria-hidden="true"
    >
      {LEAD_STATUSES.map((status) => (
        <div
          key={status}
          className="h-48 w-[312px] shrink-0 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-3"
        >
          <div className="mb-4 h-4 w-24 rounded bg-[var(--muted)]" />
          {[1, 2].map((item) => (
            <div
              key={item}
              className="mb-2 rounded-xl bg-[var(--surface-elevated)] p-3"
            >
              <div className="h-3 w-3/4 rounded bg-[var(--muted)]" />
              <div className="mt-2 h-3 w-1/2 rounded bg-[var(--muted)]" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

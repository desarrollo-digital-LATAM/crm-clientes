'use client';

import { useState } from 'react';
import { Building2, MessagesSquare, ClipboardList } from 'lucide-react';
import { Analyzer } from './analyzer';
import { Businesses } from './businesses';

const tabs = [
  ['Negocios locales', Building2], ['Redes sociales', MessagesSquare], ['Solicitudes', ClipboardList],
] as const;

export function Capture() {
  const [tab, setTab] = useState(0);
  const [opened, setOpened] = useState(false);
  return <div className="mx-auto -mt-4 min-w-0 max-w-[1520px]">
    <nav aria-label="Secciones de captación" className="mb-4 flex flex-wrap gap-x-5 border-b border-[var(--border)]">
      {tabs.map(([label, Icon], index) => <button key={label} type="button" aria-pressed={tab === index}
        onClick={() => { setTab(index); if (index === 2) setOpened(true); }}
        className="flex items-center gap-2 border-b-2 border-transparent px-1 py-3 font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] aria-pressed:border-[var(--primary)] aria-pressed:text-[var(--primary)]">
        <Icon size={17} />{label}
      </button>)}
    </nav>
    <div hidden={tab !== 0}><Businesses /></div>
    {tab === 1 && <section><h1 className="text-lg font-semibold">Redes sociales</h1>
      <p>Próxima fase. No hay redes conectadas.</p></section>}
    <div className="pt-3" hidden={tab !== 2}>{opened && <Analyzer />}</div>
  </div>;
}

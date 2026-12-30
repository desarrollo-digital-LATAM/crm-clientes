import { useState } from 'react';
import { Copy, ExternalLink, X } from 'lucide-react';
import { FormDialog } from '../../../components/form-dialog';
import { type Business, type Changes, flags, labels, links, searches, source, states, initial } from './business';
import css from './business.module.css';

type Props = {
  item?: Business; defaults: typeof initial; error: string; busy: boolean;
  close: () => void; save: (data: Changes) => void;
};
const date = (time: string) => time ? new Date(time).toLocaleString('es-PE', {timeZone:'America/Lima'}) : 'Pendiente';

export function Research({item, defaults, error, busy, close, save}: Props) {
  const [copied, setCopied] = useState('');
  const [state, setState] = useState(item?.state ?? 'UNKNOWN');
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(`${label} copiado`); }
    catch { setCopied('No se pudo copiar. Selecciona el texto para copiarlo.'); }
  }
  function field(key: keyof typeof labels, type = 'text', required = false) {
    const value = item?.[key] ?? (key in defaults ? defaults[key as keyof typeof defaults] : '');
    return <label key={key} className={key === 'name' || key === 'address' ? 'col-span-full' : ''}>
      {labels[key]}<input name={key} type={type} required={required} maxLength={500} defaultValue={value}
        placeholder={type === 'url' ? 'https://' : undefined} />
    </label>;
  }
  return <FormDialog labelledBy="research-title" onClose={close} className="h-dvh w-screen justify-end">
    <form autoComplete="off" className={`${css.sheet} ${css.fields}`} onSubmit={event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget)) as Changes;
      for (const key of Object.keys(flags) as (keyof typeof flags)[]) data[key] = event.currentTarget[key].checked;
      save(data);
    }}>
      <header className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3">
        <h2 id="research-title" className="text-lg font-semibold wrap-anywhere">{item?.name ?? 'Añadir negocio manualmente'}</h2>
        <button type="button" data-dismiss aria-label="Cerrar panel" className={css.icon}><X size={19}/></button>
      </header>
      <div className="space-y-4 overflow-y-auto p-5">
        {item ? <>
          <div className="space-y-1 wrap-anywhere">
            <p>{item.category} · {item.district}, {item.province}, {item.department}, Perú</p>
            <p>{item.address || 'Sin dirección registrada'}</p>
            <p>{item.code ? <a href={source} target="_blank" rel="noreferrer">SUSALUD · RENIPRESS {item.code} · {item.classification}</a> : 'Incorporación manual'}</p>
            <p className={css.muted}>Descubrimiento: {date(item.created)} · Revisión: {date(item.reviewedAt)}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={css.button} onClick={() => copy(item.name,'Nombre')}><Copy size={14}/>Copiar nombre</button>
              {item.address && <button type="button" className={css.button} onClick={() => copy(item.address,'Domicilio')}><Copy size={14}/>Copiar dirección</button>}
            </div>
            <span role="status">{copied}</span>
          </div>
          <section><h3>Investigar en otra pestaña</h3>
            <div className="grid grid-cols-2 gap-2">{Object.entries(searches(item)).map(([label, href]) =>
              <a key={label} href={href} target="_blank" rel="noreferrer">{label} ↗</a>)}</div>
          </section>
          {links.some(key => item[key]) && <section><h3>Enlaces guardados manualmente</h3>
            <div className="flex flex-wrap gap-3">{links.map(key => item[key] && <a key={key} href={item[key]} target="_blank" rel="noreferrer">
              <ExternalLink size={14} className="mr-1 inline"/>Abrir {key === 'website' ? 'sitio web' : labels[key]}</a>)}</div>
          </section>}
        </> : <div className="grid grid-cols-2 gap-3">
          {(['name','category','department','province','district'] as const).map(key => field(key,'text',true))}
          {field('address')}
        </div>}
        <section>
          <h3>Verificación manual</h3>
          <p className={css.muted}>Detección automática: {item?.code ? 'RENIPRESS no informa sitios web.' : 'No realizada.'}
            <br/>Verificación: {date(item?.verified ?? '')}</p>
          {item?.evidence && <p className="mt-1 text-[13px] wrap-anywhere">{item.evidence}</p>}
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label>Situación web<select name="state" value={state} onChange={e => setState(e.target.value as Business['state'])}>
              {Object.entries(states).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            {field('website','url')}{field('evidence')}
            <div className="col-span-full grid grid-cols-2 gap-2">
              {(Object.keys(flags) as (keyof typeof flags)[]).map(key => <label key={key} className="flex items-center gap-2">
                <input type="checkbox" name={key} defaultChecked={item?.[key]} />{flags[key]}</label>)}
            </div>
          </div>
        </section>
        <section><h3>Canales comerciales públicos</h3>
          <div className="grid grid-cols-2 gap-3">{links.slice(1).map(key => field(key,'url'))}
            {field('phone','tel')}{field('whatsapp','tel')}{field('email','email')}
          </div>
        </section>
        <label>Observaciones<textarea name="notes" defaultValue={item?.notes} maxLength={2000} rows={3}/></label>
        <p className={css.muted}>Solo información del negocio. No incluyas datos de pacientes ni información sanitaria.</p>
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] p-3">
        {error && <p role="alert" className="w-full text-[var(--danger)]">{error}</p>}
        <button type="button" className={css.button} data-dismiss>Cancelar</button>
        <button className={css.primary} disabled={busy}>{item ? 'Guardar cambios' : 'Guardar negocio'}</button>
      </footer>
    </form>
  </FormDialog>;
}

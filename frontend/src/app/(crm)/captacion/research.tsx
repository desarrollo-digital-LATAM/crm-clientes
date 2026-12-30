import { useEffect, useState } from 'react';
import { Copy, ExternalLink, X } from 'lucide-react';
import { FormDialog } from '../../../components/form-dialog';
import { type Business, type Changes, type Channel, categories, flags, isSite, labels, request, searches, source, states, initial } from './business';
import css from './business.module.css';

type Props = {
  item?: Business; defaults: typeof initial; error: string; busy: boolean;
  close: () => void; save: (data: Changes, replace:boolean) => void; check:(url:string)=>void;
};
const date = (time: string) => time ? new Date(time).toLocaleString('es-PE', {timeZone:'America/Lima'}) : 'Pendiente';
const origin:Record<string,string> = {MANUAL:'Manual',ANTERIOR:'Registro anterior',ASISTIDA:'Investigación asistida'};

export function Research({item, defaults, error, busy, close, save, check}: Props) {
  const [copied, setCopied] = useState('');
  const [links,setLinks] = useState(item?.links ?? []);
  const [url,setUrl] = useState('');
  const [preview,setPreview] = useState<Channel>();
  const [warning,setWarning] = useState('');
  useEffect(()=>{
    if (!url.trim()) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      request<Channel>({action:'classify',url:url.trim()},controller.signal)
        .then(result=>{if(!controller.signal.aborted) setPreview(result);})
        .catch(e=>{if(!controller.signal.aborted) setWarning(e.message);});
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[url]);
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(`${label} copiado`); }
    catch { setCopied('No se pudo copiar. Selecciona el texto para copiarlo.'); }
  }
  function field(key: keyof typeof labels, type = 'text', required = false) {
    const value = item?.[key] ?? (key in defaults ? defaults[key as keyof typeof defaults] : '');
    return <label key={key}>{labels[key]}<input name={key} type={type} required={required} maxLength={500} defaultValue={value}/></label>;
  }
  function mark(key:keyof typeof flags) {
    return <label key={key} className="flex items-center gap-2"><input type="checkbox" name={key} defaultChecked={item?.[key]}/>{flags[key]}</label>;
  }
  const removed = item?.links.some(l=>l.confirmed && !links.some(n=>n.url===l.url && n.confirmed)) ?? false;
  return <FormDialog labelledBy="research-title" onClose={close} className="h-dvh w-screen justify-end">
    <form autoComplete="off" className={`${css.sheet} ${css.fields}`} onSubmit={event=>{
      event.preventDefault();
      const form = event.currentTarget;
      const data:Changes = Object.fromEntries(new FormData(form));
      if (item) {
        for (const key of Object.keys(flags) as (keyof typeof flags)[]) data[key] = form[key].checked;
        for (const key of Object.keys(data) as (keyof Changes)[]) if (data[key]===item[key]) delete data[key];
      }
      if (url.trim() && !preview) return;
      if (preview && links.some(l=>l.url===preview.url)) {setWarning('El enlace ya está guardado.');return;}
      if (removed && !window.confirm('Se retirará un enlace confirmado o su confirmación. ¿Continuar?')) return;
      if (preview || links!==item?.links) data.links=(preview?[...links,preview]:links).map(l=>({...l,check:undefined}));
      save(data,removed);
    }}>
      <header className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3">
        <h2 id="research-title" className="text-lg font-semibold wrap-anywhere">{item?.name ?? 'Añadir negocio'}</h2>
        <button type="button" data-dismiss disabled={busy} aria-label="Cerrar panel" className={css.icon}><X size={19}/></button>
      </header>
      <div className="min-h-0 space-y-4 overflow-y-auto p-5">
        {item ? <>
          <section className="wrap-anywhere">
            <p>{item.address || 'Sin dirección registrada'}</p>
            <p className={css.muted}>{[item.district,item.province,'Perú'].filter(Boolean).join(', ')}</p>
          </section>
          <div className={css.pair}>
            <div><strong>Identidad · {item.identity}</strong><p className={css.muted}>{item.matchReason}</p></div>
            <label>Situación web · manual<select name="state" defaultValue={item.state}>
              {Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select></label>
          </div>
          <p className={css.summary}><strong>Prioridad · {item.priority}</strong><br/>{item.reason}</p>
          {item.evidence && <p className={`${css.muted} wrap-anywhere`}>{item.evidence}</p>}
        </> : <>{field('name','text',true)}{field('district','text',true)}</>}
        <section>
          {links.map((l,i)=>{
            const result=item?.links.find(x=>x.url===l.url)?.check;
            return <div className={css.channel} key={l.url}>
              <a href={l.url} rel="noreferrer" target="_blank">{categories[l.kind]} · {new URL(l.url).hostname} <ExternalLink className="inline" size={14}/></a>
              <span className={css.muted}>{origin[l.origin] ?? l.origin}</span>
              <button type="button" className={`${css.icon} ml-auto`} aria-label={`Quitar ${categories[l.kind]}`} onClick={()=>setLinks(links.filter(n=>n!==l))}><X size={15}/></button>
              <div className="flex w-full flex-wrap items-center gap-3">
                <label className="flex items-center gap-2"><input type="checkbox" checked={l.confirmed}
                  onChange={e=>setLinks(links.map((n,j)=>j===i?{...n,confirmed:e.target.checked}:n))}/>Enlace confirmado</label>
                {isSite(l) && item?.priority!=='Excluido' && <button type="button" disabled={busy} className={css.button} onClick={()=>check(l.url)}>Comprobar web</button>}
              </div>
              {result && <div role="status" className={css.muted}>
                <strong>{result.reason}</strong> · {date(result.at)}<br/>
                {[...result.redirects,result.http && `HTTP ${result.http}`,result.final,result.final && (result.https?'HTTPS':'HTTP'),result.title].filter(Boolean).join(' · ')}
              </div>}
            </div>;
          })}
          <label>Enlace empresarial (opcional)<input value={url} maxLength={2048} placeholder="Pega una web, red social o enlace de Maps" onChange={e=>{
            setUrl(e.target.value); setPreview(undefined); setWarning('');
          }}/></label>
          <p role="status" className={css.muted}>{warning || (preview ? `Se guardará en ${categories[preview.kind]} · Pendiente de confirmar` : '')}</p>
        </section>
        {item && <>
          <section>
            <h3>Investigar</h3>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
              {Object.entries(searches(item)).map(([label,href])=><a key={label} href={href} target="_blank" rel="noreferrer">{label.replace('Buscar ','')}</a>)}
            </div>
            <p className={`${css.muted} mt-2`}>Evita anuncios. Compara marca, distrito y número antes de confirmar.</p>
          </section>
          <details><summary>Contrastar identidad</summary>
            <div className={css.pair}>{(['brand','matchName','matchAddress','matchDistrict','matchDomain','matchPhone'] as const).map(k=>field(k))}</div>
            {mark('identityConfirmed')}
          </details>
        </>}
        <label>Observaciones<textarea name="notes" defaultValue={item?.notes} maxLength={2000} rows={2}/></label>
        {item ? <>
          <details><summary>Verificación y canales comerciales</summary>
            {field('evidence')}
            <div className={css.pair}>{field('phone','tel')}{field('whatsapp','tel')}{field('email','email')}</div>
            <div className={css.pair}>{(['active','socialActive','reviewed','favorite','discarded','blocked','closed'] as const).map(mark)}</div>
          </details>
          <details><summary>Procedencia y fechas</summary>
            <p>{item.category} · {item.code ? <a href={source} target="_blank" rel="noreferrer">SUSALUD · RENIPRESS {item.code} · {item.classification}</a> : 'Incorporación manual'}</p>
            <p className={css.muted}>Alta: {date(item.created)} · Revisión: {date(item.reviewedAt)} · Situación web: {date(item.verified)}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={css.button} onClick={()=>copy(item.name,'Nombre')}><Copy size={14}/>Copiar nombre</button>
              {item.address && <button type="button" className={css.button} onClick={()=>copy(item.address,'Domicilio')}><Copy size={14}/>Copiar dirección</button>}
            </div><span role="status">{copied}</span>
          </details>
        </> : <details><summary>Dirección y rubro</summary><div className={css.pair}>{field('address')}{field('category')}{field('province')}{field('department')}</div></details>}
      </div>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] p-3">
        {error && <p role="alert" className="w-full text-[var(--danger)]">{error}</p>}
        <button type="button" className={css.button} disabled={busy} data-dismiss>Cancelar</button>
        <button className={css.primary} disabled={busy || (!!url.trim() && !preview)}>{busy?'Procesando…':item?'Guardar cambios':'Guardar negocio'}</button>
      </footer>
    </form>
  </FormDialog>;
}

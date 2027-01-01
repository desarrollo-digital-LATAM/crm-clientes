import { useState } from 'react';
import { ArrowLeft, Copy, ExternalLink, Search, X } from 'lucide-react';
import { FormDialog } from '../../../components/form-dialog';
import { type Business, type Changes, type Channel, type Domains, categories, flags, isSite, labels, searches, signals, source, states, initial } from './business';
import { contact, detect, keyOf, navigable, toolsFor } from './paste';
import css from './business.module.css';

type Props = {
  item?: Business; defaults: typeof initial; error: string; busy: boolean; domains:Domains;
  close: () => void; back?:()=>void;
  save: (data: Changes, replace:boolean, next:boolean) => void; check:(url:string)=>void;
};
const date = (time?: string) => time ? new Date(time).toLocaleString('es-PE', {timeZone:'America/Lima'}) : 'Pendiente';
const origin:Record<string,string> = {MANUAL:'Manual',ANTERIOR:'Registro anterior',ASISTIDA:'Investigación asistida',PEGADO:'Pegado manual'};
const kinds=Object.entries(categories);

export function Research({item, domains, defaults, error, busy, close, back, save, check}: Props) {
  const [copied, setCopied] = useState('');
  const [links,setLinks] = useState(item?.links ?? []);
  const [text,setText]=useState('');
  const [draft,setDraft]=useState<Channel[]>([]);
  const [provenance,setProvenance]=useState('');
  const [warning,setWarning]=useState('');
  const [skipped,setSkipped]=useState(0);
  const [dirty,setDirty]=useState(false);
  const [blocked,setBlocked]=useState(item?.blocked ?? false);
  const tools=item ? toolsFor(links,searches(item)) : [];
  const changed=dirty || draft.length>0;
  const removed=item?.links.some(l=>l.confirmed && !links.some(n=>n.url===l.url && n.kind===l.kind && n.confirmed)) ?? false;
  const combined=[...links,...draft];
  const duplicate=combined.length!==new Set(combined.map(keyOf)).size;

  function receive(value:string) {
    const parsed=detect(value,domains);
    const kept=[...draft];
    const keys=new Set([...links,...kept].map(keyOf));
    let duplicates=0;
    for(const l of parsed.items) {
      const key=keyOf(l);
      if(keys.has(key)) {duplicates++;continue;}
      keys.add(key);
      kept.push(l);
    }
    setDraft(kept); setSkipped(duplicates); setWarning(parsed.warning);
  }

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(`${label} copiado`); }
    catch { setCopied('No se pudo copiar. Selecciona el texto para copiarlo.'); }
  }
  function field(key: keyof typeof labels, required = false) {
    const value = item?.[key] ?? (key in defaults ? defaults[key as keyof typeof defaults] : '');
    return <label key={key}>{labels[key]}<input name={key} required={required} maxLength={500} defaultValue={value}/></label>;
  }
  function mark(key:keyof typeof flags) {
    return <label key={key} className="flex items-center gap-2"><input type="checkbox" name={key}
      onChange={e=>{if(key==='blocked')setBlocked(e.target.checked);}} defaultChecked={item?.[key]}/>{flags[key]}</label>;
  }
  function signal(key:keyof typeof signals) {
    return <label key={key}>{signals[key]}<select name={key} defaultValue={item?.[key] ?? 'UNKNOWN'}>
      <option value="UNKNOWN">Sin comprobar</option><option value="YES">Sí</option><option value="NO">No</option>
    </select></label>;
  }
  function channel(l:Channel) {
    const result=item?.links.find(x=>x.url===l.url)?.check;
    const label=categories[l.kind];
    const canOpen=navigable(l);
    return <div className={css.channel} key={keyOf(l)}>
      <div className="min-w-0 flex-1">
        {canOpen ? <a href={l.url} rel="noreferrer" target="_blank">{label} · {l.url.replace(/^https?:\/\//,'')} <ExternalLink className="inline" size={13}/></a>
          : <span>{label} · {l.url}</span>}
        <div className={css.muted}>{l.source || origin[l.origin] || l.origin} · {l.at?date(l.at):'Sin fecha de revisión'}</div>
      </div>
      <label className="items-center gap-1"><input type="checkbox" checked={l.confirmed} aria-label="Enlace confirmado"
        onChange={e=>setLinks(links.map(n=>n===l?{...n,confirmed:e.target.checked}:n))}/>{l.confirmed?'Confirmado':'Confirmar'}</label>
      <button type="button" className={css.icon} aria-label={`Quitar ${label}`} onClick={()=>{setDirty(true);setLinks(links.filter(n=>n!==l));}}><X size={15}/></button>
      {isSite(l) && <div className="flex w-full flex-wrap items-center gap-2">
        {!blocked && item?.priority!=='Excluido' && <button type="button" className={css.button} onClick={()=>check(l.url)}>Comprobar web</button>}
        {result && <details className={css.muted}><summary>{result.reason}</summary>
          {date(result.at)} · {[...result.redirects,result.http && `HTTP ${result.http}`,result.final,result.final && (result.https?'HTTPS':'HTTP'),result.title].filter(Boolean).join(' · ')}
        </details>}
      </div>}
    </div>;
  }
  return <FormDialog labelledBy="research-title" onClose={close} dirty={changed} className="h-dvh w-screen justify-end">
    <form autoComplete="off" className={`${css.sheet} ${css.fields}`} onChangeCapture={()=>setDirty(true)} onSubmit={event=>{
      event.preventDefault();
      if (busy || duplicate || text.trim()) return;
      const form = event.currentTarget;
      const data:Changes = Object.fromEntries(new FormData(form));
      if (item) {
        for (const key of Object.keys(flags) as (keyof typeof flags)[]) data[key] = form[key].checked;
        for (const key of Object.keys(data) as (keyof Changes)[]) if (data[key]===item[key]) delete data[key];
      }
      if (removed && !window.confirm('Se retirará un canal confirmado o su confirmación. ¿Continuar?')) return;
      if (draft.length || links!==item?.links) data.links=combined.map(({url,kind,confirmed,origin},i)=>({
        url,kind,confirmed,origin,source:i>=links.length ? provenance : undefined,
      }));
      save(data,removed,(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='next');
    }}>
      <header className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3">
        {back && <button type="button" disabled={busy} className={css.icon} title="Volver al anterior" aria-label="Volver al anterior"
          onClick={()=>{if(!changed || window.confirm('¿Descartar los cambios sin guardar y volver al anterior?'))back();}}><ArrowLeft size={18}/></button>}
        <h2 id="research-title" className="flex-1 text-lg font-semibold wrap-anywhere">{item?.name ?? 'Añadir negocio'}</h2>
        <button type="button" data-dismiss disabled={busy} aria-label="Cerrar panel" className={css.icon}><X size={19}/></button>
      </header>
      <fieldset disabled={busy} className="min-h-0 min-w-0 space-y-4 overflow-y-auto px-5 py-4">
        {item ? <section aria-label="Identidad y dirección" className="wrap-anywhere">
          <p>{item.address || 'Sin dirección registrada'}</p>
          <p className={css.muted}>{[item.district,item.province,'Perú'].filter(Boolean).join(', ')} · Identidad: {item.identity}</p>
          <details><summary>Contrastar identidad</summary>
            <p className={css.muted}>{item.matchReason} Evita anuncios. Compara marca, distrito y número.</p>
            <div className={css.pair}>{(['brand','matchName','matchAddress','matchDistrict','matchDomain','matchPhone'] as const).map(k=>field(k))}</div>
            {mark('identityConfirmed')}
            <p className="mt-2">{item.category} · {item.code ? <a href={source} target="_blank" rel="noreferrer">SUSALUD · RENIPRESS {item.code} · {item.classification}</a> : 'Incorporación manual'}</p>
            <p className={css.muted}>Alta: {date(item.created)} · Revisión: {date(item.reviewedAt)} · Situación web: {date(item.verified)}</p>
            <div className="my-2 flex flex-wrap gap-2">
              <button type="button" className={css.button} onClick={()=>copy(item.name,'Nombre')}><Copy size={14}/>Copiar nombre</button>
              {item.address && <button type="button" className={css.button} onClick={()=>copy(item.address,'Domicilio')}><Copy size={14}/>Copiar dirección</button>}
            </div><span role="status">{copied}</span>
          </details>
        </section> : <>{field('name',true)}{field('district',true)}</>}
        <section>
          <h3>Presencia digital</h3>
          {item && <>
            <div className={css.tools}>{tools.map(t=><a key={t.label} href={t.href} target="_blank" rel="noreferrer" title={`${t.direct?'Abrir':'Buscar'} · ${t.label}`}>
              {t.direct?<ExternalLink size={13}/>:<Search size={13}/>}{t.label}</a>)}</div>
            {tools.some(t=>t.direct) && <details><summary>Otras búsquedas</summary>
              <div className={css.tools}>{tools.filter(t=>t.direct).map(t=><a key={t.label} href={t.search} target="_blank" rel="noreferrer">Buscar {t.label}</a>)}</div>
            </details>}
            <div className={css.pair}>
              <label>Situación web · manual<select name="state" defaultValue={item.state}>
                {Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}
              </select></label>
              <label>{labels.evidence}<textarea rows={1} name="evidence" defaultValue={item.evidence} maxLength={500}
                className={css.evidence}/></label>
            </div>
          </>}
          <label>Pegar información encontrada<textarea rows={2} spellCheck={false} placeholder="Pega una web, redes o contactos comerciales" value={text}
            onPaste={e=>{e.preventDefault();receive(e.clipboardData.getData('text/plain'));}}
            onChange={e=>setText(e.target.value)}/></label>
          <p className={css.muted}>Solo datos empresariales autorizados. Omite pacientes y datos sensibles.</p>
          {text.trim() && <button type="button" className={css.button} onClick={()=>{
            setDraft([...draft,{url:text.trim(),origin:'MANUAL',kind:'WEBSITE',confirmed:false}]);
            setText('');setWarning('');
          }}>Añadir valor escrito y elegir tipo</button>}
          <div role="status" className={css.muted}>
            {warning || (duplicate?'Hay canales repetidos. Corrige o excluye uno.':skipped?`Duplicados omitidos: ${skipped}`:'')}
          </div>
          {draft.length>0 && <div className={css.preview}>
            <strong>{draft.length} por guardar</strong> · Corrige o quita valores. Marca ✓ solo si verificaste la sede.
            {draft.map((l,i)=>{
              const change=(fields:Partial<Channel>)=>setDraft(draft.map((x,j)=>j===i?{...l,...fields}:x));
              return <div key={i} className={css.candidate}>
                <select value={l.kind} aria-label={`Tipo ${i+1}`} onChange={e=>change({kind:e.target.value as Channel['kind'],confirmed:false})}>
                  {kinds.map(([k,s])=><option key={k} value={k}>{s}</option>)}
                </select>
                <input aria-label={`Valor ${i+1}`} value={l.url} required maxLength={2048}
                  onChange={e=>change({url:e.target.value,confirmed:false})}/>
                <input aria-label={`Confirmar ${i+1}`} title="Confirmar canal" type="checkbox" checked={l.confirmed} onChange={e=>change({confirmed:e.target.checked})}/>
                <button className={css.icon} type="button" aria-label={`Excluir ${i+1}`} onClick={()=>setDraft(draft.filter(x=>x!==l))}><X size={15}/></button>
              </div>;
            })}
            <label className="mt-2">Procedencia de estos valores (opcional)
              <input maxLength={160} value={provenance} onChange={e=>setProvenance(e.target.value)} placeholder="Ej. Perfil de la empresa en Maps"/>
            </label>
          </div>}
          {links.filter(l=>!contact(l)).map(channel)}
        </section>
        {item ? <>
          <section>
            <h3>Contactos comerciales</h3>
            {links.filter(contact).map(channel)}
            <p className={css.muted}>{blocked?'Bloqueo activo. ':' '}Un canal disponible no autoriza comunicaciones.</p>
            <div className={css.pair}>{signal('permission')}{mark('blocked')}</div>
          </section>
          <section>
            <p className={css.summary}><strong>Prioridad guardada · {item.priority}</strong> · {item.reason}</p>
            <details><summary>Evaluación comercial</summary>
              <div className={css.pair}>
                {signal('activeProfiles')}{signal('recentActivity')}{signal('visualIdentity')}{signal('purchaseIntent')}
                {field('need')}{field('service')}
              </div>
              <p className={css.muted}>La prioridad estima el potencial de investigación. Registra intención solo con evidencia explícita.</p>
            </details>
            <label>Observaciones<textarea name="notes" defaultValue={item.notes} maxLength={2000} rows={2}/></label>
            <div className="mt-3 flex flex-wrap gap-4">{mark('reviewed')}{mark('favorite')}</div>
            <details><summary>Estado del negocio</summary>{mark('discarded')}{mark('closed')}</details>
          </section>
        </> : <>
          <label>Observaciones<textarea name="notes" maxLength={2000} rows={2}/></label>
          <details><summary>Dirección y rubro</summary><div className={css.pair}>{field('address')}{field('category')}{field('province')}{field('department')}</div></details>
        </>}
      </fieldset>
      <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] p-3">
        {error && <p role="alert" className="w-full text-[var(--danger)]">{error}</p>}
        <button type="button" className={css.button} disabled={busy} data-dismiss>Cancelar</button>
        <button className={item?css.button:css.primary} disabled={busy || duplicate || !!text.trim()}>{busy?'Procesando…':item?'Guardar cambios':'Guardar negocio'}</button>
        {item && <button value="next" className={css.primary} disabled={busy || duplicate || !!text.trim()}>Guardar y siguiente</button>}
      </footer>
    </form>
  </FormDialog>;
}

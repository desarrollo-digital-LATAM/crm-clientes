import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, CircleHelp, Globe, Plus, Search, MoreHorizontal,
  Square, Star, TriangleAlert, SearchX } from 'lucide-react';
import { type Business, type Changes, type Domains, discover, filters, initial, main, normalize, priorities, request, source, states } from './business';
import { Presence } from './presence';
import { Research } from './research';
import css from './business.module.css';

const icons = { UNKNOWN: CircleHelp, HAS_WEBSITE: Globe, WEBSITE_NOT_FOUND: SearchX, WEBSITE_NEEDS_IMPROVEMENT: TriangleAlert };
const short = ['Pendiente', 'Con web', 'No localizada', 'Con problemas'];
const places = {department: 'Departamento', province: 'Provincia', district: 'Distrito'};
const choices = ['Clínicas dentales', 'Ópticas', 'Laboratorios clínicos'];
const message = (e: unknown) => e instanceof Error ? e.message : 'No se pudo completar la acción.';

function Location({item}:{item:Business}) {
  const street=(item.searchStreet || item.province).toLocaleLowerCase('es-PE');
  const suffix=street.match(/\s(?:mz[a]?\.?\s.{1,12}|\d+[a-z]?)$/)?.[0] ?? '';
  return <td><div className={css.street} title={item.address}>
    <span>{street.slice(0,street.length-suffix.length)}</span>{suffix && <strong>{suffix}</strong>}
  </div><div className={css.muted}>{item.district}</div></td>;
}

export function Businesses() {
  const [rows, setRows] = useState<Business[]>([]);
  const [query, setQuery] = useState(initial);
  const [batch, setBatch] = useState<string[]>();
  const [filter, setFilter] = useState('Todos');
  const [options, setOptions] = useState(false);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('Cargando');
  const [panel, setPanel] = useState<Business | 'new'>();
  const [domains,setDomains]=useState<Domains>({});
  const [queue,setQueue]=useState<string[]>([]);
  const [history,setHistory]=useState<string[]>([]);
  const [undo, setUndo] = useState<{item: Business; changes: Changes}>();
  const active = useRef<AbortController | null>(null);
  const root=useRef<HTMLElement>(null);
  const scroll=useRef<number|undefined>(undefined);

  useLayoutEffect(()=>{
    const main=root.current?.closest('main');
    if(main && scroll.current!==undefined) main.scrollTop=scroll.current;
    if(!panel) scroll.current=undefined;
  },[panel,busy]);

  useEffect(() => {
    const controller = new AbortController();
    request({action:'list'}, controller.signal).then(result => {setRows(result.rows);setDomains(result.domains);})
      .catch(e => { if (!controller.signal.aborted) setError(message(e)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(''); });
    return () => { controller.abort(); active.current?.abort(); };
  }, []);

  function resetFilters() {
    setFilter('Todos'); setText(''); setBatch(undefined); setNotice('');
  }
  async function search() {
    if (busy) return;
    setError(''); setUndo(undefined); setNotice('');
    if (query.source === 'Guardados') {
      const local = rows.filter(b => (query.category === 'Todos' || normalize(b.category) === normalize(query.category))
        && (Object.keys(places) as (keyof typeof places)[]).every(k => !query[k] || normalize(b[k]) === normalize(query[k]))
        && normalize(`${b.name} ${b.address}`).includes(normalize(query.text)));
      setFilter('Todos'); setBatch(local.slice(0, Number(query.limit)).map(b => b.id));
      setNotice(`${local.length} coincidencias locales`); setText('');
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setBusy('Consultando RENIPRESS');
    try {
      const result = await discover(query, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.codes.length) {
        resetFilters();
        setNotice(result.matches ? 'Sin sedes nuevas para esta búsqueda.' : 'Sin coincidencias en RENIPRESS.');
        return;
      }
      setBusy('Guardando');
      const saved = await request({action:'import', codes:result.codes, category:query.category});
      setRows(saved.rows); setBatch(saved.selected); setText(''); setFilter('Todos');
      setNotice(`${saved.added} incorporados · ${result.matches} coincidencias en origen`);
    } catch (e) {
      if (controller.signal.aborted) setNotice('Búsqueda detenida');
      else setError(message(e));
    } finally { active.current = null; setBusy(''); }
  }

  async function save(item: Business | undefined, changes: Changes, reverting = false, replaceConfirmed = false, next=false) {
    if (busy) return;
    setError(''); setBusy('Guardando');
    try {
      const result = await request({action:item ? 'save' : 'add', id:item?.id, version:item?.version, changes,replaceConfirmed});
      setRows(result.rows);
      const following=next && item ? queue.slice(queue.indexOf(item.id)+1)
        .map(id=>result.rows.find(r=>r.id===id))
        .find(b=>b && !b.reviewed && b.priority!=='Excluido' && matches(b)) : undefined;
      if(following && item) setHistory([...history,item.id]);
      setPanel(following);
      if (!item) resetFilters();
      const updated = item && result.rows.find(b => b.id === item.id);
      const keys = Object.keys(changes) as (keyof Changes)[];
      if (keys.includes('state') && !keys.includes('evidence')) keys.push('evidence');
      setUndo(item && updated && !reverting && !keys.includes('links') ? {item:updated, changes:Object.fromEntries(keys.map(k => [k,item[k]]))} : undefined);
      setNotice(reverting ? 'Cambio deshecho' : next && !following ? 'Guardado. No hay más pendientes a continuación.' : 'Guardado');
    } catch (e) { setError(message(e)); }
    finally { setBusy(''); }
  }
  async function check(item:Business,url:string) {
    setError(''); setBusy('Comprobando'); setUndo(undefined);
    try {
      const result = await request({action:'check',id:item.id,version:item.version,url});
      setRows(result.rows); setPanel(result.rows.find(b=>b.id===item.id));
    } catch(e) { setError(message(e)); }
    finally { setBusy(''); }
  }
  function open(item: Business | 'new') {
    if(busy) return;
    scroll.current=root.current?.closest('main')?.scrollTop;
    setQueue(visible.map(b=>b.id)); setHistory([]); setError(''); setPanel(item);
  }
  const group = batch ? batch.map(id => rows.find(r => r.id === id)!).filter(Boolean) : rows;
  const matches = (b:Business) => filters[filter](b)
    && normalize(`${b.name} ${b.brand} ${b.address} ${b.district} ${b.category}`).includes(normalize(text));
  const visible = group.filter(matches)
    .sort((a,b)=> priorities.indexOf(a.priority)-priorities.indexOf(b.priority));
  const local = query.source === 'Guardados';
  function input(key: keyof typeof initial) {
    return {value: query[key], onChange: (e: {target: {value:string}}) => setQuery({...query, [key]:e.target.value})};
  }
  return <section ref={root} className={css.root}>
    <form className={`${css.search} ${css.fields}`} onSubmit={e => {e.preventDefault(); void search();}}>
      <fieldset disabled={!!busy}>
        <label>Rubro<select {...input('category')}>{(local ? ['Todos', ...choices] : choices).map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Distrito<input required={!local} {...input('district')} maxLength={80}/></label>
        <label>{local ? 'Máximo':'Nuevos'}<input type="number" min={1} max={50} required {...input('limit')}/></label>
        <button type="button" className={css.button} aria-expanded={options} onClick={()=>setOptions(!options)}>Opciones</button>
        {busy !== 'Consultando RENIPRESS' && <button className={css.primary} disabled={!!busy}><Search size={16}/>Buscar negocios</button>}
        <button type="button" className={css.button} onClick={() => open('new')}><Plus size={16}/>Añadir negocio</button>
      </fieldset>
      {busy === 'Consultando RENIPRESS' && <button type="button" className={css.button} onClick={() => active.current?.abort()}><Square size={13}/>Detener</button>}
      {options && <div className={css.actions}>
        {(['department','province'] as const).map(key =>
          <label key={key}>{places[key]}<input required={!local} {...input(key)} maxLength={80}/></label>)}
        <label>Fuente<select value={query.source} onChange={e => setQuery({...query, source:e.target.value,
          category:query.category === 'Todos' ? initial.category : query.category})}>
          <option>RENIPRESS</option><option>Guardados</option></select></label>
        <label>Nombre o dirección<input maxLength={100} {...input('text')} disabled={!!busy}/></label>
        <button type="button" className={css.button} disabled={!!busy} onClick={() => {resetFilters(); setQuery(initial); setError('');}}>Restablecer</button>
      </div>}
      {!options && (local || query.text || query.department!==initial.department || query.province!==initial.province) &&
        <p className={css.muted}>{[query.source,query.department,query.province,query.text].filter(Boolean).join(' · ')}</p>}
    </form>
    <div className={css.bar}>
      <h1 className="font-semibold">{batch ? 'Resultados' : 'Guardados'} <span className={css.muted}>{visible.length}</span></h1>
      <div className={css.filters} role="group" aria-label="Estado de investigación">
        {main.map(key => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key}</button>)}
        <select aria-label="Más filtros" value={main.includes(filter)?'':filter} onChange={e=>setFilter(e.target.value||'Todos')}>
          <option value="">Más filtros</option>
          {Object.keys(filters).filter(k=>!main.includes(k)).map(k=><option key={k}>{k}</option>)}
        </select>
      </div>
      {batch && <button className="text-[var(--primary)] underline" onClick={resetFilters}>Ver guardados ({rows.length})</button>}
      <div className={`${css.fields} ml-auto flex flex-wrap gap-2`}>
        <input aria-label="Filtrar lista" placeholder="Filtrar lista…" value={text} onChange={e => setText(e.target.value)}/>
      </div>
    </div>
    {error && !panel && <p role="alert" className="text-[var(--danger)]">{error}</p>}
    <div className={css.notice} role="status">{busy || notice}
      {undo && !busy && <button className="ml-3 text-[var(--primary)] underline" onClick={() => save(undo.item,undo.changes,true)}>Deshacer</button>}
    </div>
    <div className={css.tableBox}>
      <table><thead><tr>{['Negocio','Ubicación','Presencia digital','Situación web','Prioridad','Revisado','Favorito','Acciones'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{visible.map(b => {
          const Icon = icons[b.state];
          const toggle = (key: 'reviewed'|'favorite'|'discarded'|'blocked', label: string, glyph: React.ReactNode) =>
            <button className={css.icon} disabled={!!busy} aria-pressed={b[key]} aria-label={label} title={label}
              onClick={() => save(b,{[key]: !b[key]})}>{glyph}</button>;
          return <tr key={b.id}>
            <td><button className={css.name} onClick={() => open(b)}>{b.name}</button>
              {b.priority==='Excluido' && <div className="text-xs text-[var(--warning)]">{[b.discarded && 'Descartado',b.blocked && 'No contactar',b.closed && 'Cerrado'].filter(Boolean).join(' · ')}</div>}</td>
            <Location item={b}/>
            <td><Presence item={b} open={()=>open(b)}/></td>
            <td><div className={css.state} data-state={b.state}>
              <Icon size={16}/><select title={states[b.state]} aria-label={`Situación web de ${b.name}`} value={b.state} disabled={!!busy}
                onChange={e => save(b,{state:e.target.value as Business['state']})}>
                {Object.entries(states).map(([key,label],i) => <option key={key} value={key}>{key === b.state ? short[i] : label}</option>)}
              </select></div></td>
            <td><button className={css.priority} data-rank={b.priority} title={b.reason} onClick={()=>open(b)}>{b.priority}</button></td>
            <td>{toggle('reviewed','Revisado',<span className={css.check}>{b.reviewed && <Check size={14} strokeWidth={3}/>}</span>)}</td>
            <td>{toggle('favorite','Favorito',<Star size={18} fill={b.favorite ? 'currentColor' : 'none'}/>)}</td>
            <td><Menu.Root><Menu.Trigger className={css.icon} disabled={!!busy} aria-label={`Acciones de ${b.name}`}><MoreHorizontal size={19}/></Menu.Trigger>
              <Menu.Portal><Menu.Content align="end" className={css.menu} sideOffset={4}>
                <Menu.Item onSelect={()=>save(b,{discarded:!b.discarded})}>{b.discarded?'Recuperar':'Descartar'}</Menu.Item>
                <Menu.Item onSelect={()=>save(b,{blocked:!b.blocked})}>{b.blocked?'Quitar bloqueo':'No volver a contactar'}</Menu.Item>
              </Menu.Content></Menu.Portal></Menu.Root></td>
          </tr>;
        })}</tbody></table>
      {!visible.length && <p className="px-4 py-8 text-center">{busy || (rows.length || batch ? 'Sin coincidencias. Revisa los filtros o cambia de distrito.' : 'Busca negocios para iniciar tu investigación o añade uno manualmente.')}</p>}
    </div>
    <p className={`${css.muted} mt-3`}><a href={source} target="_blank" rel="noreferrer" className="underline">SUSALUD · RENIPRESS</a> · Privados activos al 30/11/2026 · <a className="underline" href="https://opendatacommons.org/licenses/by/1-0/" target="_blank" rel="noreferrer">ODC-By</a>. La fuente no informa si tienen web. Los estados se verifican manualmente.</p>
    {panel && <Research key={panel==='new'?'new':panel.id} domains={domains} item={panel === 'new' ? undefined : panel} defaults={query} busy={!!busy} error={error}
      back={history.length ? ()=>{setError('');setPanel(rows.find(b=>b.id===history.at(-1)));setHistory(history.slice(0,-1));} : undefined}
      close={() => {if (!busy) { setPanel(undefined); setError(''); }}}
      check={url=>{if(panel!=='new') void check(panel,url);}}
      save={(data,replace,next) => save(panel === 'new' ? undefined : panel,data,false,replace,next)}/>}
  </section>;
}

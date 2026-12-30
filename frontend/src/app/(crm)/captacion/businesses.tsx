import { useEffect, useRef, useState } from 'react';
import { Ban, Check, CircleHelp, ExternalLink, Globe, MapPin, Plus, RotateCcw, Search, SlidersHorizontal,
  Square, Star, Archive, ArchiveRestore, TriangleAlert, SearchX } from 'lucide-react';
import { type Business, type Changes, discover, filters, initial, normalize, request, searches, source, states } from './business';
import { Research } from './research';
import css from './business.module.css';

const icons = { UNKNOWN: CircleHelp, HAS_WEBSITE: Globe, WEBSITE_NOT_FOUND: SearchX, WEBSITE_NEEDS_IMPROVEMENT: TriangleAlert };
const short = ['Pendiente', 'Con web', 'No localizada', 'Con problemas'];
const places = {department: 'Departamento', province: 'Provincia', district: 'Distrito'};
const choices = ['Clínicas dentales', 'Ópticas', 'Laboratorios clínicos'];
const message = (e: unknown) => e instanceof Error ? e.message : 'No se pudo completar la acción.';

export function Businesses() {
  const [rows, setRows] = useState<Business[]>([]);
  const [query, setQuery] = useState(initial);
  const [batch, setBatch] = useState<string[]>();
  const [filter, setFilter] = useState('Todos');
  const [web, setWeb] = useState('');
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('Cargando');
  const [panel, setPanel] = useState<Business | 'new'>();
  const [undo, setUndo] = useState<{item: Business; changes: Changes}>();
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    request({action:'list'}, controller.signal).then(result => setRows(result.rows))
      .catch(e => { if (!controller.signal.aborted) setError(message(e)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(''); });
    return () => { controller.abort(); active.current?.abort(); };
  }, []);

  function resetFilters() {
    setFilter('Todos'); setWeb(''); setText(''); setBatch(undefined); setNotice('');
  }
  async function search() {
    if (busy) return;
    setError(''); setUndo(undefined); setNotice('');
    if (query.source === 'Guardados') {
      const local = rows.filter(b => (query.category === 'Todos' || normalize(b.category) === normalize(query.category))
        && (Object.keys(places) as (keyof typeof places)[]).every(k => !query[k] || normalize(b[k]) === normalize(query[k]))
        && normalize(`${b.name} ${b.address}`).includes(normalize(query.text)));
      setBatch(local.slice(0, Number(query.limit)).map(b => b.id));
      setNotice(`${local.length} coincidencias locales`); setText('');
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setBusy('Consultando RENIPRESS');
    try {
      const result = await discover(query, controller.signal);
      if (controller.signal.aborted) return;
      setBusy('Guardando');
      const saved = await request({action:'import', codes:result.codes, category:query.category});
      setRows(saved.rows); setBatch(saved.selected); setText('');
      setNotice(`${result.matches} coincidencias · ${saved.added} incorporados · ${saved.selected.length - saved.added} ya guardados`);
    } catch (e) {
      if (controller.signal.aborted) setNotice('Búsqueda detenida');
      else setError(message(e));
    } finally { active.current = null; setBusy(''); }
  }

  async function save(item: Business | undefined, changes: Changes, reverting = false) {
    if (busy) return;
    setError(''); setBusy('Guardando');
    try {
      const result = await request({action:item ? 'save' : 'add', id:item?.id, version:item?.version, changes});
      setRows(result.rows); setPanel(undefined);
      if (!item) resetFilters();
      const updated = item && result.rows.find(b => b.id === item.id);
      const keys = Object.keys(changes) as (keyof Changes)[];
      if (keys.includes('state') && !keys.includes('evidence')) keys.push('evidence');
      setUndo(item && updated && !reverting ? {item:updated, changes:Object.fromEntries(keys.map(k => [k,item[k]]))} : undefined);
      setNotice(reverting ? 'Cambio deshecho' : 'Guardado');
    } catch (e) { setError(message(e)); }
    finally { setBusy(''); }
  }
  function open(item: Business | 'new') { setError(''); setPanel(item); }
  const group = batch ? batch.map(id => rows.find(r => r.id === id)!).filter(Boolean) : rows;
  const visible = group.filter(b => filters[filter](b) &&
    (!web || (web === 'hide' ? !filters['Con página web'](b) : web === b.state))
    && normalize(`${b.name} ${b.address} ${b.district} ${b.category}`).includes(normalize(text)));
  const local = query.source === 'Guardados';
  function input(key: keyof typeof initial) {
    return {value: query[key], onChange: (e: {target: {value:string}}) => setQuery({...query, [key]:e.target.value})};
  }
  return <section className={css.root}>
    <form className={`${css.search} ${css.fields}`} onSubmit={e => {e.preventDefault(); void search();}}>
      <fieldset disabled={!!busy}>
        <label>Rubro<select {...input('category')}>{(local ? ['Todos', ...choices] : choices).map(c => <option key={c}>{c}</option>)}</select></label>
        <label>País<input readOnly value="Perú"/></label>
        {(Object.keys(places) as (keyof typeof places)[]).map(key =>
          <label key={key}>{places[key]}<input required={!local} {...input(key)} maxLength={80}/></label>)}
        <label>Fuente<select value={query.source} onChange={e => setQuery({...query, source:e.target.value,
          category:query.category === 'Todos' ? initial.category : query.category})}>
          <option>RENIPRESS</option><option>Guardados</option></select></label>
        <label>Máximo<input type="number" min={1} max={50} required {...input('limit')}/></label>
      </fieldset>
      <div className={css.actions}>
        <input aria-label="Texto adicional" placeholder="Nombre o dirección (opcional)" maxLength={100} {...input('text')} disabled={!!busy}/>
        <button className={css.primary} disabled={!!busy}><Search size={16}/>Buscar negocios</button>
        <button type="button" className={css.button} disabled={busy !== 'Consultando RENIPRESS'} onClick={() => active.current?.abort()}><Square size={13}/>Detener</button>
        <button type="button" className={css.button} disabled={!!busy} onClick={() => {resetFilters(); setQuery(initial); setError('');}}><RotateCcw size={15}/>Limpiar filtros</button>
        <button type="button" className={css.button} disabled={!!busy} onClick={() => open('new')}><Plus size={16}/>Añadir negocio manualmente</button>
      </div>
    </form>
    <div className={css.bar}>
      <h1 className="text-lg font-semibold">{batch ? 'Resultados' : 'Negocios guardados'} <span className={css.muted}>{visible.length}</span></h1>
      {batch && <button className="text-[var(--primary)] underline" onClick={resetFilters}>Ver guardados ({rows.length})</button>}
      <div className="flex flex-wrap items-center gap-2 text-[13px]" role="status">
        {busy || notice}
        {undo && !busy && <button className="text-[var(--primary)] underline" onClick={() => save(undo.item,undo.changes,true)}>Deshacer</button>}
      </div>
      <div className={`${css.fields} ml-auto flex flex-wrap gap-2`}>
        <input aria-label="Filtrar lista" placeholder="Filtrar lista…" value={text} onChange={e => setText(e.target.value)}/>
        <select aria-label="Situación de página web" value={web} onChange={e => setWeb(e.target.value)}>
          <option value="">Todas las situaciones</option><option value="hide">Ocultar con web</option>
          {Object.entries(states).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
    </div>
    {error && !panel && <p role="alert" className="text-[var(--danger)]">{error}</p>}
    <div className={css.filters} role="group" aria-label="Estado de investigación">
      {Object.keys(filters).map(key => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key}</button>)}
    </div>
    <div className={css.tableBox}>
      <table><thead><tr>{['Nombre comercial','Ubicación','Investigar','Situación web','Revisado','Favorito','Acciones'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{visible.map(b => {
          const Icon = icons[b.state];
          const tools = Object.entries(searches(b)).slice(0,3);
          const toggle = (key: 'reviewed'|'favorite'|'discarded'|'blocked', label: string, glyph: React.ReactNode) =>
            <button className={css.icon} disabled={!!busy} aria-pressed={b[key]} aria-label={label} title={label}
              onClick={() => save(b,{[key]: !b[key]})}>{glyph}</button>;
          return <tr key={b.id}>
            <td><button className={css.name} onClick={() => open(b)}>{b.name}</button>
              {(b.discarded || b.blocked) && <div className="text-xs text-[var(--warning)]">{[b.discarded && 'Descartado',b.blocked && 'No contactar'].filter(Boolean).join(' · ')}</div>}</td>
            <td>{b.district}<div className={css.muted}>{b.province}</div></td>
            <td>{tools.map(([label,url],i) => <a key={label} className={css.icon} aria-label={label} title={label} href={url} target="_blank" rel="noreferrer">
              {i === 0 ? <MapPin size={17}/> : i === 1 ? <Search size={17}/> : <Globe size={17}/>}</a>)}
              {b.website && <a className={css.icon} aria-label="Abrir web guardada" title="Abrir web guardada" target="_blank" rel="noreferrer" href={b.website}><ExternalLink size={16}/></a>}</td>
            <td><div className={css.state} data-state={b.state}>
              <Icon size={16}/><select title={states[b.state]} aria-label={`Situación web de ${b.name}`} value={b.state} disabled={!!busy}
                onChange={e => save(b,{state:e.target.value as Business['state']})}>
                {Object.entries(states).map(([key,label],i) => <option key={key} value={key}>{key === b.state ? short[i] : label}</option>)}
              </select></div></td>
            <td>{toggle('reviewed','Revisado',<span className={css.check}>{b.reviewed && <Check size={14} strokeWidth={3}/>}</span>)}</td>
            <td>{toggle('favorite','Favorito',<Star size={18} fill={b.favorite ? 'currentColor' : 'none'}/>)}</td>
            <td><button className={css.icon} aria-label="Editar negocio" title="Editar negocio" onClick={() => open(b)}><SlidersHorizontal size={16}/></button>
              {toggle('discarded',b.discarded ? 'Recuperar' : 'Descartar',b.discarded ? <ArchiveRestore size={17}/> : <Archive size={17}/>)}
              {toggle('blocked','No volver a contactar',<Ban size={16}/>)}</td>
          </tr>;
        })}</tbody></table>
      {!visible.length && <p className="px-4 py-8 text-center">{busy || (rows.length || batch ? 'Sin coincidencias. Revisa los filtros o cambia de distrito.' : 'Busca negocios para iniciar tu investigación o añade uno manualmente.')}</p>}
    </div>
    <p className={`${css.muted} mt-3`}><a href={source} target="_blank" rel="noreferrer" className="underline">SUSALUD · RENIPRESS</a> · Privados activos al 30/11/2026 · <a className="underline" href="https://opendatacommons.org/licenses/by/1-0/" target="_blank" rel="noreferrer">ODC-By</a>. La fuente no informa si tienen web. Los estados se verifican manualmente.</p>
    {panel && <Research item={panel === 'new' ? undefined : panel} defaults={query} busy={!!busy} error={error}
      close={() => {setPanel(undefined); setError('');}} save={data => save(panel === 'new' ? undefined : panel,data)}/>}
  </section>;
}

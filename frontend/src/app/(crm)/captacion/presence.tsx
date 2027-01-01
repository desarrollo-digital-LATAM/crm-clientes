import { CalendarDays, Facebook, Globe, Instagram, Linkedin, Link2, Mail, MapPin, Phone, Search } from 'lucide-react';
import { categories, type Channel, type Business, searches, isSite } from './business';
import { navigable } from './paste';
import css from './business.module.css';

function Mark({kind}:{kind:Channel['kind']}) {
  if (kind==='WHATSAPP') return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M3 21l1.3-4.7A9.5 9.5 0 1 1 8 20Z"/><path fill="currentColor" stroke="none" d="M8 6.8h1l1.5 3-1.1 1.4a9 9 0 0 0 3.6 3.5l1.4-1.4 3 1.4c.2 1.6-1.1 3-3 2.7-3.7-.7-8.1-5.4-8-8 0-1.1.8-2.6 1.6-2.6Z"/>
  </svg>;
  if (kind==='TIKTOK') return <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M13 2h3.5c.4 3.5 2.3 5.3 5 5.6v3.6A9 9 0 0 1 16.5 9v7a6.7 6.7 0 1 1-7.6-6.6V13a3 3 0 1 0 4.1 3Z"/>
  </svg>;
  const icon:Partial<Record<Channel['kind'],typeof Globe>>={MAPS:MapPin,EMAIL:Mail,PHONE:Phone,INSTAGRAM:Instagram,
    FACEBOOK:Facebook,LINKEDIN:Linkedin,WEBSITE:Globe,HOSTED_WEBSITE:Globe,BOOKING_PLATFORM:CalendarDays};
  const Icon=icon[kind] ?? Link2;
  return <Icon size={17}/>;
}

export function Presence({item,open}:{item:Business;open:()=>void}) {
  const tools=searches(item);
  const links=[...item.links].sort((a,b)=>Number(b.confirmed)-Number(a.confirmed));
  const map=links.find(l=>l.kind==='MAPS' && l.confirmed);
  const site=links.find(l=>isSite(l) && l.confirmed);
  const unique=new Set<string>();
  return <div className={css.icons}>
    {!map && <a className={css.icon} aria-label="Google Maps" title="Buscar en Google Maps" href={tools['Google Maps']} rel="noreferrer" target="_blank"><MapPin size={17}/></a>}
    {!site && <a className={css.icon} aria-label="Buscar web oficial" title="Buscar web oficial" href={tools['Web oficial']} rel="noreferrer" target="_blank"><Search size={17}/></a>}
    {links.map(l=>{
      if(unique.has(l.kind)) return null;
      unique.add(l.kind);
      const label=`${categories[l.kind]} · ${l.confirmed?'Confirmado':'Pendiente de confirmar'}`;
      const attrs={className:css.icon,'data-confirmed':l.confirmed,'aria-label':label,title:`${label} · ${l.url}`};
      return navigable(l) ? <a key={l.kind} {...attrs} href={l.url} rel="noreferrer" target="_blank"><Mark kind={l.kind}/></a> :
        <button key={l.kind} {...attrs} onClick={open}><Mark kind={l.kind}/></button>;
    })}
    {links.length>unique.size && <button className="text-xs underline" aria-label="Ver todos los canales" onClick={open}>+{links.length-unique.size}</button>}
  </div>;
}

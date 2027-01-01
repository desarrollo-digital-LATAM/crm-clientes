import { categories, type Channel, type Domains, isSite } from './business';

const email = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,63}/i;
const web = /(?:https?:\/\/)?(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}(?:[/?#][^\s<>"',;]*)?/i;
const phone = /(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,3}\)[ .-]?)?\d(?:[ .-]?\d){6,14}/;
const tokens = new RegExp(`(?<![\\w@/.-])(?:${email.source}|${web.source}|${phone.source})(?![\\w@])`, 'gi');
const personal = /\b(?:pacientes?|dni|historia\s+cl[ií]nica|diagn[oó]stico|tratamiento\s+de|receta\s+m[eé]dica|antecedentes|fecha\s+de\s+nacimiento|medicaci[oó]n|s[ií]ntomas|contrase[ñn]a)\b/i;
export const contact = (l:Channel) => ['PHONE','EMAIL','CONTACT_FORM','WHATSAPP','PROPOSALS'].includes(l.kind);
export const navigable = (l:Channel) => /^https?:\/\//i.test(l.url) && !['EMAIL','PHONE','WHATSAPP'].includes(l.kind);

function kindOf(url:URL, domains:Domains, prefix:string):Channel['kind'] {
  const host = url.hostname.replace(/^www\./,'');
  if ((['google.com','google.com.pe'].includes(host) && url.pathname.startsWith('/maps')) ||
    (host==='goo.gl' && url.pathname.startsWith('/maps/'))) return 'MAPS';
  if(host==='docs.google.com' && url.pathname.startsWith('/forms/')) return 'CONTACT_FORM';
  for (const [kind,list] of Object.entries(domains)) {
    if (list.some(d=>host===d || host.endsWith('.'+d))) return kind as Channel['kind'];
  }
  const context = `${prefix} ${url.pathname}`;
  if (/\b(propuestas?|proveedores|licitaciones|proposals)\b/i.test(context)) return 'PROPOSALS';
  if (/\b(reservas?|booking|agendar|reservar|citas|agenda)\b/i.test(context)) return 'BOOKING_PLATFORM';
  if (/\b(contacto|contact|formulario)\b/i.test(context) || host==='forms.gle') return 'CONTACT_FORM';
  return 'WEBSITE';
}

export function detect(text:string, domains:Domains) {
  const items:Channel[] = [];
  if (text.length>8000 || personal.test(text)) {
    return {items, warning:'Pega solo datos empresariales autorizados, sin datos personales o clínicos (máximo 8000 caracteres).'};
  }
  for (const line of text.split(/\r?\n/)) {
    let end = 0;
    for (const match of line.matchAll(tokens)) {
      const prefix = line.slice(end,match.index).trim().replace(/[\s:=-]+$/,'');
      end = match.index + match[0].length;
      let value = match[0].replace(/[.)\]}!¡?]+$/,'');
      let kind:Channel['kind'];
      if (email.test(value) && !value.includes('/')) {
        kind='EMAIL';
        value=value.toLowerCase();
      } else if (/^[\d+() .-]+$/.test(value)) {
        const digits = value.replace(/\D/g,'');
        if (digits.length>15 || /^\d{4}-\d{2}-\d{2}$/.test(value)) continue;
        if (!/^(?:51)?9\d{8}$/.test(digits) && !value.startsWith('+') &&
          !/(tel[eé]fono|telf?|cel(?:ular)?|central|fijo|llama|whats\s?app|wsp)\.?$/i.test(prefix)) continue;
        kind=/(?:whats\s?app|wsp)$/i.test(prefix) ? 'WHATSAPP':'PHONE';
      } else {
        if (!/^https?:\/\//i.test(value)) value='https://'+value;
        try {
          const url=new URL(value);
          if (url.username || url.password || /(?:token|password|clave|secret)=/i.test(url.search)) continue;
          kind=kindOf(url,domains,prefix);
          if (kind==='WHATSAPP') {
            url.searchParams.delete('text');
            url.searchParams.delete('message');
            value=url.href;
          }
        } catch { continue; }
      }
      items.push({url:value,kind,confirmed:false,origin:'PEGADO'});
    }
  }
  return {items, warning:items.length || !text.trim() ? '' : 'No se reconocieron canales. Revisa el formato.'};
}

export function keyOf(l:Channel):string {
  const value=l.url.trim();
  if(l.kind==='EMAIL') return value.toLowerCase();
  if(l.kind==='PHONE' || (l.kind==='WHATSAPP' && /^[\d+() .-]+$/.test(value))) {
    return l.kind+':'+value.replace(/\D/g,'').replace(/^51(?=\d{9}$)/,'');
  }
  try {
    const url=new URL(value.includes('://')?value:`https://${value}`);
    if(url.hostname==='wa.me' && /^\/\d+\/?$/.test(url.pathname)) return keyOf({...l,kind:'WHATSAPP',url:url.pathname.slice(1)});
    if(l.kind==='WHATSAPP' && url.searchParams.has('phone')) {
      const number=url.searchParams.get('phone')!;
      if(/^[\d+() .-]+$/.test(number)) return keyOf({...l,url:number});
    }
    const path=url.pathname.replace(/\/+$/,'');
    const social=['FACEBOOK','INSTAGRAM','TIKTOK','LINKEDIN'].includes(l.kind);
    return url.hostname.replace(/^www\./,'')+(social?path.toLowerCase():path)+url.search+url.hash;
  } catch { return value; }
}

export function toolsFor(links:Channel[], tools:Record<string,string>) {
  return Object.entries(tools).map(([label,href])=>{
    const direct=links.find(l=>l.confirmed && (label==='Google Maps'?l.kind==='MAPS':
      label==='Web oficial'?isSite(l):label===`Buscar ${categories[l.kind]}`));
    return {label:label.replace('Buscar ',''), href:direct?.url || href, direct:!!direct, search:href};
  });
}

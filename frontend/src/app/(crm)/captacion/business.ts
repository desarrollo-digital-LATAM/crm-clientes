export const states = {
  UNKNOWN: 'Pendiente de investigar',
  HAS_WEBSITE: 'Tiene página web',
  WEBSITE_NOT_FOUND: 'Web no localizada',
  WEBSITE_NEEDS_IMPROVEMENT: 'Web con problemas',
};
export const labels = {
  name: 'Nombre comercial', category: 'Rubro', department: 'Departamento', province: 'Provincia',
  district: 'Distrito', address: 'Dirección comercial', website: 'Página web', evidence: 'Fuente de verificación',
  facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', linkedin: 'LinkedIn', maps: 'Google Maps',
  phone: 'Teléfono comercial', whatsapp: 'WhatsApp comercial', email: 'Correo comercial', notes: 'Observaciones',
  brand: 'Marca alternativa', matchName: 'Nombre encontrado', matchAddress: 'Dirección encontrada',
  matchDistrict: 'Distrito encontrado', matchDomain: 'Dominio encontrado', matchPhone: 'Teléfono encontrado',
  need: 'Necesidad digital detectada', service: 'Servicio recomendado',
};
export const signals = {
  activeProfiles:'Redes sociales activas', recentActivity:'Actividad comercial reciente',
  visualIdentity:'Identidad visual identificada', purchaseIntent:'Intención de compra explícita',
  permission:'Autorización comercial',
};
export const categories = {
  WEBSITE:'Sitio web', HOSTED_WEBSITE:'Web alojada', FACEBOOK:'Facebook', INSTAGRAM:'Instagram', TIKTOK:'TikTok',
  LINKEDIN:'LinkedIn', WHATSAPP:'WhatsApp', LINK_IN_BIO:'Enlace en bio', BOOKING_PLATFORM:'Reservas',
  BUSINESS_DIRECTORY:'Directorio', MAPS:'Mapa', UNKNOWN:'Otro enlace',
  PHONE:'Teléfono', EMAIL:'Correo', CONTACT_FORM:'Formulario', PROPOSALS:'Propuestas',
};
export type Channel = { kind:keyof typeof categories; url:string; origin:string; confirmed:boolean;
  at?:string; source?:string;
  check?:{status:string;reason:string;title?:string;http?:number;final?:string;https?:boolean;redirects:string[];at:string} };
export const isSite = (l:Channel) => ['WEBSITE','HOSTED_WEBSITE'].includes(l.kind);
export const flags = { reviewed: 'Revisado', favorite: 'Favorito', discarded: 'Descartado', blocked: 'No volver a contactar',
  closed:'Cierre confirmado', identityConfirmed:'Confirmé que es la misma sede' };
export const priorities = ['Muy alta','Alta','Media','Por verificar','Baja','Excluido'];
export type Business = Record<keyof typeof signals, 'YES'|'NO'|'UNKNOWN'> & Record<keyof typeof labels, string> & Record<keyof typeof flags, boolean> & {
  id: string; version: number; code: string; state: keyof typeof states;
  created: string; verified: string; reviewedAt: string; classification: string;
  priority:string; reason:string; identity:string; matchReason:string; searchName:string; searchStreet:string; links:Channel[];
};
export type Changes = Partial<Pick<Business, keyof typeof flags | keyof typeof labels | keyof typeof signals | 'state' | 'links'>>;
export const source = 'https://www.datosabiertos.gob.pe/dataset/registro-nacional-de-entidades-prestadoras-de-servicios-de-salud-renipress';
export const initial = { category: 'Clínicas dentales', department: 'Lima', province: 'Lima', district: 'Los Olivos',
  text: '', limit: '5', source: 'RENIPRESS' };

export const main = ['Recomendados','Todos','Pendientes','Favoritos'];
const web = (b:Business) => b.links.some(l=>isSite(l) && l.confirmed) || ['HAS_WEBSITE','WEBSITE_NEEDS_IMPROVEMENT'].includes(b.state);
export const filters: Record<string, (b: Business) => boolean> = {
  Recomendados: b => ['Muy alta','Alta','Media'].includes(b.priority),
  Todos: () => true,
  Nuevos: b => b.priority !== 'Excluido' && !b.reviewed && b.state === 'UNKNOWN',
  Pendientes: b => b.priority !== 'Excluido' && (!b.reviewed || b.priority === 'Por verificar'),
  'Web no localizada': b => b.state === 'WEBSITE_NOT_FOUND',
  'Con página web': web, 'Ocultar con web': b => !web(b),
  'Web con problemas': b => b.state === 'WEBSITE_NEEDS_IMPROVEMENT' || b.links.some(l=>l.check?.status==='ISSUE'),
  Favoritos: b => b.favorite && b.priority !== 'Excluido', Revisados: b => b.reviewed, Descartados: b => b.discarded,
  'No contactar': b => b.blocked, Cerrados:b=>b.closed, 'Por verificar':b=>b.priority==='Por verificar',
};

export function normalize(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function searches(b: Business) {
  const place = [b.district, b.province, 'Perú'].filter(Boolean).join(', ');
  const query = `"${b.searchName}" ${b.searchStreet} "${b.district}" ${b.province} Perú`;
  const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  const map = (q:string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  const domain = b.links.find(l=>l.confirmed && isSite(l));
  return {
    'Google Maps': map([b.searchName,b.searchStreet,place].filter(Boolean).join(', ')),
    'Web oficial': google(`${query} página web oficial`),
    ...(b.searchStreet ? {'Solo dirección':map(`${b.searchStreet}, ${place}`)} : {}),
    'Nombre original': google(`"${b.name}" "${b.district}" ${b.province} Perú`),
    ...(domain ? {'En el sitio':google(`site:${new URL(domain.url).hostname} ${b.district} ${b.searchStreet}`)} : {}),
    'Buscar Facebook': google(`site:facebook.com ${query}`), 'Buscar Instagram': google(`site:instagram.com ${query}`),
    'Buscar TikTok': google(`site:tiktok.com ${query}`), 'Buscar LinkedIn': google(`site:linkedin.com ${query}`),
  };
}

export type Domains = Partial<Record<Channel['kind'],string[]>>;
type Result = {rows: Business[]; selected: string[]; added: number; domains:Domains};
type Search = {codes: string[]; matches: number};
export async function request<T = Result>(body: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/motor-local', {method: 'POST', signal,
    headers: {'x-canal': 'negocios', 'content-type': 'application/json'}, body: JSON.stringify(body)});
  if (!response.ok) throw new Error(response.status === 401 ? 'Inicia sesión de nuevo.' : 'Motor local no disponible. Revisa npm run dev.');
  const result = await response.json();
  if (result.error) throw new Error(result.error);
  return result;
}
export const discover = (query: typeof initial, signal: AbortSignal) =>
  request<Search>({...query, action: 'search', limit: Number(query.limit)}, signal);

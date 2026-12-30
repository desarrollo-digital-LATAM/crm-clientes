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
};
export const links = ['website', 'facebook', 'instagram', 'tiktok', 'linkedin', 'maps'] as const;
export const flags = { reviewed: 'Revisado', favorite: 'Favorito', discarded: 'Descartado', blocked: 'No volver a contactar' };
export type Business = Record<keyof typeof labels, string> & Record<keyof typeof flags, boolean> & {
  id: string; version: number; code: string; state: keyof typeof states;
  created: string; verified: string; reviewedAt: string; classification: string;
};
export type Changes = Partial<Pick<Business, keyof typeof flags | keyof typeof labels | 'state'>>;
export const source = 'https://www.datosabiertos.gob.pe/dataset/registro-nacional-de-entidades-prestadoras-de-servicios-de-salud-renipress';
export const initial = { category: 'Clínicas dentales', department: 'Lima', province: 'Lima', district: 'Los Olivos',
  text: '', limit: '5', source: 'RENIPRESS' };

export const filters: Record<string, (b: Business) => boolean> = {
  Todos: () => true,
  Nuevos: b => !b.blocked && !b.discarded && !b.reviewed && b.state === 'UNKNOWN',
  'Pendientes de investigar': b => b.state === 'UNKNOWN',
  'Web no localizada': b => b.state === 'WEBSITE_NOT_FOUND',
  'Con página web': b => ['HAS_WEBSITE', 'WEBSITE_NEEDS_IMPROVEMENT'].includes(b.state),
  'Web con problemas': b => b.state === 'WEBSITE_NEEDS_IMPROVEMENT',
  Favoritos: b => b.favorite, Revisados: b => b.reviewed, Descartados: b => b.discarded,
  'No contactar': b => b.blocked,
};

export function normalize(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function searches(b: Business) {
  const place = [b.district, b.province, 'Perú'].join(', ');
  const query = `"${b.name}" "${b.district}" ${b.province} Perú`;
  const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  return {
    'Buscar en Google Maps': `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name}, ${b.address}, ${place}`)}`,
    'Buscar en Google': google(query), 'Buscar web oficial': google(`${query} página web oficial`),
    'Buscar Facebook': google(`site:facebook.com ${query}`), 'Buscar Instagram': google(`site:instagram.com ${query}`),
    'Buscar TikTok': google(`site:tiktok.com ${query}`), 'Buscar LinkedIn': google(`site:linkedin.com ${query}`),
  };
}

type Result = {rows: Business[]; selected: string[]; added: number};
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

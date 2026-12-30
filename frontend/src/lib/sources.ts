export const sources = new Map([
  ['MANUAL', 'Manual'], ['WEBSITE', 'Sitio web'], ['REFERIDO', 'Referido'],
  ['REDES', 'Redes sociales'], ['EVENTO', 'Evento'], ['WHATSAPP', 'WhatsApp'],
  ['INSTAGRAM', 'Instagram'], ['FACEBOOK', 'Facebook'], ['LINKEDIN', 'LinkedIn'],
  ['REFERRAL', 'Referido (anterior)'], ['PHONE', 'Teléfono'], ['OTHER', 'Otro'],
]);

export function sourceLabel(code: string) {
  return sources.get(code) ?? code;
}

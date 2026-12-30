const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function limaInput(value: string | Date) {
  return local.format(new Date(value)).replace(' ', 'T');
}

export function limaStart() {
  return `${limaInput(new Date()).split('T')[0]}T00:00`;
}

// A datetime-local control has no offset. Preserve seconds on untouched edits.
export function toInstant(value: string, original?: string | null) {
  if (original && limaInput(original) === value) return original;
  return new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}-05:00`).toISOString();
}

export function followUpState(value: string | null, status: string) {
  if (status === 'WON' || status === 'LOST') return 'Cerrado';
  if (!value) return 'Sin seguimiento';
  const now = new Date();
  if (new Date(value) < now) return 'Vencido';
  return limaInput(value).split('T')[0] === limaInput(now).split('T')[0] ? 'Hoy' : 'Próximo';
}

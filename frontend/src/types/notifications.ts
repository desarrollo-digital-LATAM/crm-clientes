export type Notification = {
  id: string;
  type: string;
  title: string;
  message: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
};

export type NotificationFilter = 'all' | 'unread' | 'read';
// Only substitute the CRM's legacy templates, never names or other free text.
export function notificationTitle({ type, title }: Notification) {
  if (type === 'NEW_LEAD' && title === 'Nuevo Lead recibido') return 'Nuevo prospecto recibido';
  if (type === 'LEAD_ASSIGNED' && title === 'Te asignaron un Lead') return 'Te asignaron un prospecto';
  if (type === 'LEAD_WON' && title === 'Lead ganado') return 'Prospecto ganado';
  return title;
}

export function notificationMessage({ type, message }: Notification) {
  return type === 'NEW_LEAD' ? message?.replace(/^Se creó el Lead /, 'Se creó el prospecto ') : message;
}
export type NotificationsResponse = { data: Notification[]; pagination: { page: number; limit: number; total: number; totalPages: number } };

import { AppShell } from '../../components/layout/app-shell';
import { radarEnabled } from '../../lib/radar-local';

export default async function CrmLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <AppShell radar={await radarEnabled()}>{children}</AppShell>;
}

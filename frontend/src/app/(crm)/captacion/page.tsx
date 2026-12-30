import { notFound } from 'next/navigation';
import { radarAccess } from '../../../lib/radar-local';
import { Capture } from './capture';

export default async function CaptacionPage() {
  if (await radarAccess() !== 200) notFound();
  return <Capture />;
}

import { notFound } from 'next/navigation';
import { radarAccess } from '../../../lib/radar-local';
import { Analyzer } from './analyzer';

export default async function CaptacionPage() {
  if (await radarAccess() !== 200) notFound();
  return <Analyzer />;
}

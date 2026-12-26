import { FlipScanner } from '@/components/flip-scanner';
import { hasSession } from '@/lib/server/session';

export default async function Page() {
  return <FlipScanner unlocked={await hasSession()} />;
}

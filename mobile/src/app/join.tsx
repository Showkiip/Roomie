import { useLocalSearchParams } from 'expo-router';
import { ApartmentForm } from '../components/apartment-form';
import { normalizeInviteCode } from '../lib/invitations';
export default function JoinApartment() {
  const { inviteCode } = useLocalSearchParams<{ inviteCode?: string | string[] }>();
  const code = typeof inviteCode === 'string' ? normalizeInviteCode(inviteCode) : null;
  return <ApartmentForm key={code ?? String(inviteCode ?? 'manual')} mode="join" initialInviteCode={code ?? ''}
    invalidInvitation={inviteCode !== undefined && !code} />;
}

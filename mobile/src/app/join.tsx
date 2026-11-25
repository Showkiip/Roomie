import { useLocalSearchParams } from 'expo-router';
import { Onboarding } from '../components/roomie/onboarding';
import { normalizeInviteCode } from '../lib/invitations';
export default function JoinApartment() {
  const { inviteCode } = useLocalSearchParams<{ inviteCode?: string | string[] }>();
  const code = typeof inviteCode === 'string' ? normalizeInviteCode(inviteCode) : null;
  return <Onboarding key={code ?? String(inviteCode ?? 'manual')} inviteCode={code ?? ''} invalidInvitation={inviteCode !== undefined && !code} />;
}

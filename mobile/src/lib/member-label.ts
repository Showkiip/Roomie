import type { Member } from './api';

export function memberLabel(members: Member[], id: string, selfId?: string): string {
  const member = members.find(item => item.id === id);
  if (!member) return 'Roommate';
  const matches = members.filter(item => item.displayName.trim().toLowerCase() === member.displayName.trim().toLowerCase())
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  if (id === selfId) return `${member.displayName} (you)`;
  return matches.length > 1 ? `${member.displayName} · ${matches.findIndex(item => item.id === id) + 1}` : member.displayName;
}

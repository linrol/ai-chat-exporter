import type { Conversation } from '../types';

export function exportToJson(conversation: Conversation): string {
  const payload = {
    schema: 'chatvault/1.0',
    exportedBy: 'ChatVault Chrome Extension',
    ...conversation,
  };
  return JSON.stringify(payload, null, 2) + '\n';
}

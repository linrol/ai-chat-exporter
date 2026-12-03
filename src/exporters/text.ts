import { PLATFORM_LABELS } from '../config';
import type { Conversation } from '../types';

function stripMarkdownToPlain(md: string): string {
  // Preserve fenced code blocks while stripping inline markdown outside them
  const parts = md.split(/(```[\s\S]*?```|````[\s\S]*?````)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        return part.replace(/^`{3,4}[^\n]*\n?/, '--- Code ---\n').replace(/\n?`{3,4}$/, '\n------------');
      }
      return part
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/__(.+?)__/g, '$1')
        .replace(/\*(.+?)\*/g, '$1')
        .replace(/_(.+?)_/g, '$1')
        .replace(/~~(.+?)~~/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '[$1: $2]')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');
    })
    .join('')
    .trim();
}

export function exportToPlainText(conversation: Conversation): string {
  const platformName = PLATFORM_LABELS[conversation.platform].name;
  const divider = '='.repeat(72);
  const turnDivider = '-'.repeat(72);

  const lines: string[] = [
    conversation.title,
    divider,
    `Platform : ${platformName}`,
    `Source   : ${conversation.url}`,
    `Exported : ${conversation.exportedAt}`,
    `Messages : ${conversation.turns.length}`,
    divider,
    '',
  ];

  conversation.turns.forEach((turn, idx) => {
    const label = turn.role === 'user' ? 'USER' : platformName.toUpperCase();
    lines.push(`[${label}]`);
    lines.push(stripMarkdownToPlain(turn.markdown));
    lines.push('');
    if (idx < conversation.turns.length - 1) {
      lines.push(turnDivider);
      lines.push('');
    }
  });

  return lines.join('\n').trimEnd() + '\n';
}

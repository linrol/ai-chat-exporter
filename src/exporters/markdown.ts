import { PLATFORM_LABELS } from '../config';
import type { Conversation } from '../types';

export interface MarkdownExportOptions {
  includeMetadataHeader?: boolean;
  includeTimestamps?: boolean;
  tags?: string[];
  folderName?: string | null;
}

function formatReadableDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  } catch {
    return iso;
  }
}

function roleLabel(role: string, platformName: string): string {
  if (role === 'user') return 'User';
  if (role === 'assistant') return platformName;
  return 'System';
}

function escapeYaml(value: string): string {
  const safe = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
  return `"${safe}"`;
}

export function exportToMarkdown(
  conversation: Conversation,
  options: MarkdownExportOptions = {}
): string {
  const platformName = PLATFORM_LABELS[conversation.platform].name;
  const includeHeader = options.includeMetadataHeader ?? true;
  const includeTimestamps = options.includeTimestamps ?? false;

  const lines: string[] = [];
  lines.push(`# ${conversation.title}`);
  lines.push('');

  if (includeHeader) {
    lines.push(`- **Platform:** ${platformName}`);
    lines.push(`- **Source:** ${conversation.url}`);
    lines.push(`- **Exported:** ${formatReadableDate(conversation.exportedAt)}`);
    lines.push(`- **Messages:** ${conversation.turns.length}`);
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  conversation.turns.forEach((turn, idx) => {
    const label = roleLabel(turn.role, platformName);
    const ts =
      includeTimestamps && turn.timestamp ? ` · *${formatReadableDate(turn.timestamp)}*` : '';
    lines.push(`## ${label}${ts}`);
    lines.push('');
    lines.push(turn.markdown.trim());
    lines.push('');
    if (idx < conversation.turns.length - 1) {
      lines.push('---');
      lines.push('');
    }
  });

  return lines.join('\n').trimEnd() + '\n';
}

export function exportToObsidianMarkdown(
  conversation: Conversation,
  options: MarkdownExportOptions = {}
): string {
  const platformName = PLATFORM_LABELS[conversation.platform].name;
  const includeTimestamps = options.includeTimestamps ?? true;

  const tagSet = new Set<string>(['ai-chat', conversation.platform]);
  if (options.folderName) {
    const slug = options.folderName
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (slug) tagSet.add(slug);
  }
  for (const tag of options.tags ?? []) {
    const cleaned = tag.trim().replace(/^#/, '');
    if (cleaned) tagSet.add(cleaned);
  }

  const frontmatter = [
    '---',
    `title: ${escapeYaml(conversation.title)}`,
    `platform: ${conversation.platform}`,
    `source: ${escapeYaml(conversation.url)}`,
    `exported: ${conversation.exportedAt}`,
    `turns: ${conversation.turns.length}`,
    `words: ${conversation.metadata?.wordCount ?? 0}`,
    ...(options.folderName ? [`folder: ${escapeYaml(options.folderName)}`] : []),
    'tags:',
    ...Array.from(tagSet).map((t) => `  - ${t}`),
    '---',
    '',
  ];

  const body: string[] = [];
  body.push(`# ${conversation.title}`);
  body.push('');
  body.push(
    `> [!info] Exported from [${platformName}](${conversation.url}) on ${formatReadableDate(
      conversation.exportedAt
    )}`
  );
  body.push('');

  conversation.turns.forEach((turn, idx) => {
    const label = roleLabel(turn.role, platformName);
    const ts =
      includeTimestamps && turn.timestamp ? ` (${formatReadableDate(turn.timestamp)})` : '';
    const icon = turn.role === 'user' ? '🧑' : '🤖';
    body.push(`## ${icon} ${label}${ts}`);
    body.push('');
    body.push(turn.markdown.trim());
    body.push('');
    if (idx < conversation.turns.length - 1) {
      body.push('---');
      body.push('');
    }
  });

  return [...frontmatter, ...body].join('\n').trimEnd() + '\n';
}

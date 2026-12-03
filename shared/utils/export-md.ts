import type { ExportMdMode, LdCategory, LdPostItem, LdTopicDetail } from '../types/discourse';
import { getThemeRuntime, siteUrl, topicUrl } from '../theme/runtime';
import { formatExactTime } from './format';

function cookedToMarkdown(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;

  const prefix = getThemeRuntime().classPrefix;
  div.querySelectorAll(`.meta, .${prefix}-code-toolbar, [class*="-code-toolbar"]`).forEach((el) => el.remove());

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = () => Array.from(el.childNodes).map(walk).join('');

    if (tag === 'br') return '\n';
    if (tag === 'hr') return '\n---\n\n';
    if (tag === 'p') return `${inner().trim()}\n\n`;
    if (/^h[1-6]$/.test(tag)) return `${'#'.repeat(Number(tag[1]))} ${inner().trim()}\n\n`;
    if (tag === 'strong' || tag === 'b') return `**${inner()}**`;
    if (tag === 'em' || tag === 'i') return `*${inner()}*`;
    if (tag === 'del' || tag === 's') return `~~${inner()}~~`;
    if (tag === 'code') {
      if (el.parentElement?.tagName.toLowerCase() === 'pre') return el.textContent || '';
      return `\`${el.textContent || ''}\``;
    }
    if (tag === 'pre') {
      const code = el.querySelector('code');
      const langMatch = /lang(?:uage)?-([a-z0-9_+-]+)/i.exec(code?.className || '');
      const lang = langMatch ? langMatch[1] : '';
      return `\n\`\`\`${lang}\n${(code?.textContent || el.textContent || '').trimEnd()}\n\`\`\`\n\n`;
    }
    if (tag === 'blockquote') {
      const lines = inner().trim().split('\n');
      return `${lines.map((l) => `> ${l}`).join('\n')}\n\n`;
    }
    if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      const fullHref = href ? siteUrl(href) : '';
      const label = inner().trim() || fullHref;
      return fullHref ? `[${label}](${fullHref})` : label;
    }
    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      const alt = el.getAttribute('alt') || '';
      if (el.classList.contains('emoji')) return alt || '';
      const fullSrc = src ? siteUrl(src) : '';
      return fullSrc ? `![${alt}](${fullSrc})` : '';
    }
    if (tag === 'ul') {
      return `${Array.from(el.children)
        .map((li) => `- ${walk(li).trim()}`)
        .join('\n')}\n\n`;
    }
    if (tag === 'ol') {
      return `${Array.from(el.children)
        .map((li, i) => `${i + 1}. ${walk(li).trim()}`)
        .join('\n')}\n\n`;
    }
    if (tag === 'li') return inner();
    return inner();
  };

  return walk(div).replace(/\n{3,}/g, '\n\n').trim();
}

export function buildTopicMarkdown(
  topic: LdTopicDetail,
  posts: LdPostItem[],
  mode: ExportMdMode,
  category?: LdCategory
): string {
  const op = posts.find((p) => p.post_number === 1) || posts[0];
  const opUser = op?.username || '';
  const selected =
    mode === 'op'
      ? op
        ? [op]
        : []
      : mode === 'op-replies'
        ? posts.filter((p) => p.post_number === 1 || p.username === opUser)
        : posts;

  const frontmatter = [
    '---',
    `title: "${topic.title.replace(/"/g, '\\"')}"`,
    `url: "${topicUrl(topic.slug, topic.id)}"`,
    `author: "${opUser}"`,
    category ? `category: "${category.name}"` : null,
    topic.tags.length > 0 ? `tags: [${topic.tags.map((t) => `"${t.name}"`).join(', ')}]` : null,
    `created_at: "${formatExactTime(topic.created_at)}"`,
    `exported_at: "${formatExactTime(new Date().toISOString())}"`,
    '---',
    '',
  ]
    .filter((x): x is string => x !== null)
    .join('\n');

  const body = selected
    .map((p) => {
      const md = cookedToMarkdown(p.cooked);
      if (p.post_number === 1) {
        return `# ${topic.title}\n\n> 作者：@${p.username} · ${formatExactTime(p.created_at)}\n\n${md}`;
      }
      return `---\n\n### #${p.post_number} @${p.username} · ${formatExactTime(p.created_at)}\n\n${md}`;
    })
    .join('\n\n');

  return `${frontmatter}${body}\n`;
}

export function downloadMarkdown(filename: string, content: string): void {
  const safe = filename.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'linuxdo-topic';
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safe}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

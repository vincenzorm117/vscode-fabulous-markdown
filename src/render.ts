import MarkdownIt from 'markdown-it';
import anchor from 'markdown-it-anchor';
// @ts-ignore - no type definitions published
import taskLists from 'markdown-it-task-lists';
import hljs from 'highlight.js';

export interface RenderOptions {
  /** Rewrites relative image sources into URIs the webview can load. */
  resolveImage?: (src: string) => string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(text: string): string {
  return encodeURIComponent(
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, '-'),
  );
}

function highlight(code: string, lang: string): string {
  const language = lang && hljs.getLanguage(lang) ? lang : undefined;
  try {
    const result = language
      ? hljs.highlight(code, { language, ignoreIllegals: true })
      : hljs.highlightAuto(code);
    return result.value;
  } catch {
    return escapeHtml(code);
  }
}

function lineAttrs(token: { map: [number, number] | null }): string {
  return token.map ? ` data-line="${token.map[0]}" data-line-end="${token.map[1]}"` : '';
}

export function createRenderer(options: RenderOptions = {}) {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
  });

  md.use(anchor, { slugify });
  md.use(taskLists, { enabled: false, label: true });

  // Tag blocks with their source line range (0-based, end exclusive). The preview uses
  // these to scroll-sync and to map a selection back to Markdown source for "Add to Chat".
  // Top-level blocks, list items and table rows are tagged so selections stay fine-grained.
  const nestedRules = new Set(['list_item_open', 'tr_open']);
  const addLineAttr = (tokens: any[], idx: number) => {
    const token = tokens[idx];
    if (token.map && (token.level === 0 || nestedRules.has(token.type))) {
      token.attrSet('data-line', String(token.map[0]));
      token.attrSet('data-line-end', String(token.map[1]));
      if (token.level === 0) {
        token.attrJoin('class', 'code-line');
      }
    }
  };
  for (const rule of [
    'paragraph_open',
    'heading_open',
    'blockquote_open',
    'bullet_list_open',
    'ordered_list_open',
    'table_open',
    'hr',
    'list_item_open',
    'tr_open',
  ]) {
    const original = md.renderer.rules[rule];
    md.renderer.rules[rule] = (tokens, idx, opts, env, self) => {
      addLineAttr(tokens, idx);
      return original ? original(tokens, idx, opts, env, self) : self.renderToken(tokens, idx, opts);
    };
  }

  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const info = token.info ? md.utils.unescapeAll(token.info).trim() : '';
    const lang = info.split(/\s+/)[0] ?? '';
    const line = lineAttrs(token);

    if (lang.toLowerCase() === 'mermaid') {
      const source = escapeHtml(token.content);
      return `<div class="mermaid-container code-line"${line}><pre class="mermaid" data-source="${source}">${source}</pre></div>\n`;
    }

    const highlighted = highlight(token.content, lang);
    const langLabel = lang ? `<span class="code-lang">${escapeHtml(lang)}</span>` : '';
    const langClass = lang ? ` language-${escapeHtml(lang)}` : '';
    return `<div class="code-block code-line"${line}>${langLabel}<pre><code class="hljs${langClass}">${highlighted}</code></pre></div>\n`;
  };

  md.renderer.rules.code_block = (tokens, idx) => {
    const token = tokens[idx];
    const line = lineAttrs(token);
    return `<div class="code-block code-line"${line}><pre><code class="hljs">${escapeHtml(token.content)}</code></pre></div>\n`;
  };

  if (options.resolveImage) {
    const resolve = options.resolveImage;
    const originalImage = md.renderer.rules.image!;
    md.renderer.rules.image = (tokens, idx, opts, env, self) => {
      const token = tokens[idx];
      const src = token.attrGet('src');
      if (src) {
        token.attrSet('src', resolve(String(src)));
      }
      return originalImage(tokens, idx, opts, env, self);
    };
  }

  return md;
}

export function renderMarkdown(text: string, options: RenderOptions = {}): string {
  return createRenderer(options).render(text);
}

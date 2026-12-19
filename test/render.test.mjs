import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { renderMarkdown } = require('../dist/render.js');

const html = renderMarkdown(readFileSync(new URL('../examples/demo.md', import.meta.url), 'utf8'));

assert.match(html, /<h1[^>]*id="fabulous-markdown-demo"/, 'headings get anchors');
assert.match(html, /<table/, 'tables render');
assert.match(html, /task-list-item-checkbox/, 'task lists render');
assert.match(html, /class="hljs language-typescript"/, 'typescript fence is highlighted');
assert.match(html, /<span class="hljs-keyword">def<\/span>/, 'python keywords are colored');
assert.equal((html.match(/<pre class="mermaid"/g) ?? []).length, 3, 'three mermaid diagrams');
assert.match(html, /flowchart LR\n    A\[Markdown file\] --&gt; B/, 'mermaid source is escaped, not highlighted');
assert.match(html, /data-line="\d+"/, 'scroll-sync line markers');

const xss = renderMarkdown('```mermaid\n<img src=x onerror=alert(1)>\n```');
assert.doesNotMatch(xss, /<img src=x/, 'mermaid source is HTML-escaped');

const images = renderMarkdown('![alt](./pic.png)', { resolveImage: (s) => `webview:${s}` });
assert.match(images, /src="webview:.\/pic.png"/, 'images are resolved');

const lines = renderMarkdown('# Title\n\n- one\n- two\n\n```js\nx\n```\n');
assert.match(lines, /<h1[^>]*data-line="0" data-line-end="1"/, 'heading line range');
assert.match(lines, /<li data-line="3" data-line-end="5"/, 'list items carry their own line range');
assert.match(lines, /class="code-block code-line" data-line="5" data-line-end="8"/, 'fence line range');

console.log('render tests passed');

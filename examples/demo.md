# Fabulous Markdown Demo

A quick tour of what the preview renders. Press **Cmd/Ctrl+F** inside the preview to search.

## Text

Regular text with *emphasis*, **bold**, ~~strikethrough~~, `inline code`, and a [link](https://code.visualstudio.com).
Links to [other Markdown files](./README-link-test.md) open in the preview; [anchors](#code) jump within the page.

> Blockquotes look like this.

- [x] Task lists
- [ ] Unchecked items
- Plain bullets

| Feature      | Supported |
| ------------ | :-------: |
| Tables       |    yes    |
| Mermaid      |    yes    |
| Dark mode    |    yes    |

## Code

```typescript
interface User {
  id: number;
  name: string;
}

export async function greet(user: User): Promise<string> {
  return `Hello, ${user.name}!`;
}
```

```python
def fibonacci(n: int) -> list[int]:
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]
```

```bash
npm install && npm run build
```

```json
{ "name": "fabulous", "dark": true }
```

## Diagrams

```mermaid
flowchart LR
    A[Markdown file] --> B{Has mermaid?}
    B -- yes --> C[Render diagram]
    B -- no --> D[Render text]
    C --> E[Fabulous preview]
    D --> E
```

```mermaid
sequenceDiagram
    participant Editor
    participant Extension
    participant Preview
    Editor->>Extension: text changed
    Extension->>Preview: rendered HTML
    Preview-->>Editor: looks fabulous
```

```mermaid
pie title Favorite fences
    "typescript" : 40
    "python" : 35
    "mermaid" : 25
```

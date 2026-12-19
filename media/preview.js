// @ts-check
/* global acquireVsCodeApi, mermaid */
(function () {
  const vscode = acquireVsCodeApi();
  const root = document.documentElement;
  const content = /** @type {HTMLElement} */ (document.getElementById('fm-content'));
  const toggle = /** @type {HTMLButtonElement} */ (document.getElementById('fm-theme-toggle'));

  const uri = decodeURIComponent(document.body.dataset.uri || '');
  vscode.setState({ uri });

  /** @type {'light' | 'dark'} */
  let theme = root.classList.contains('theme-dark') ? 'dark' : 'light';
  let inPageSearch = false;
  let mermaidRun = 0;

  // ---------- Theme ----------

  function applyTheme(next) {
    const changed = next !== theme;
    theme = next;
    root.classList.toggle('theme-dark', theme === 'dark');
    root.classList.toggle('theme-light', theme === 'light');
    toggle.textContent = theme === 'dark' ? '☀︎' : '☾';
    toggle.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    if (changed) {
      void renderMermaid();
    }
  }

  toggle.addEventListener('click', () => vscode.postMessage({ type: 'toggleTheme' }));

  // ---------- Mermaid ----------

  async function renderMermaid() {
    const blocks = /** @type {HTMLElement[]} */ ([...content.querySelectorAll('pre.mermaid')]);
    if (!blocks.length || typeof mermaid === 'undefined') {
      return;
    }
    const run = ++mermaidRun;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: theme === 'dark' ? 'dark' : 'default',
      fontFamily: getComputedStyle(document.body).fontFamily,
    });
    for (const block of blocks) {
      // Restore the original source so diagrams can be re-rendered (e.g. on theme change).
      block.removeAttribute('data-processed');
      block.textContent = block.dataset.source ?? block.textContent;
      block.classList.remove('mermaid-error');
    }
    for (const block of blocks) {
      if (run !== mermaidRun) {
        return; // a newer render superseded this one
      }
      try {
        await mermaid.run({ nodes: [block] });
      } catch (err) {
        block.classList.add('mermaid-error');
        block.textContent = `Mermaid error: ${err && err.message ? err.message : String(err)}\n\n${block.dataset.source ?? ''}`;
      }
    }
    if (inPageSearch && searchBar && !searchBar.hidden) {
      runSearch(false);
    }
  }

  // ---------- Scroll sync (editor -> preview) ----------

  function scrollToLine(line) {
    const elements = /** @type {HTMLElement[]} */ ([...content.querySelectorAll('[data-line]')]);
    if (!elements.length) {
      return;
    }
    let previous = elements[0];
    let next;
    for (const el of elements) {
      const elLine = Number(el.dataset.line);
      if (elLine <= line) {
        previous = el;
      } else {
        next = el;
        break;
      }
    }
    const prevLine = Number(previous.dataset.line);
    const prevTop = previous.getBoundingClientRect().top + window.scrollY;
    let target = prevTop;
    if (next && line > prevLine) {
      const nextLine = Number(next.dataset.line);
      const nextTop = next.getBoundingClientRect().top + window.scrollY;
      target = prevTop + ((line - prevLine) / (nextLine - prevLine)) * (nextTop - prevTop);
    }
    if (line === 0) {
      target = 0;
    }
    window.scrollTo({ top: Math.max(0, target - 10) });
  }

  // ---------- Links ----------

  document.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    const link = target && target.closest ? target.closest('a') : null;
    if (!link) {
      return;
    }
    const href = link.getAttribute('href');
    if (!href) {
      return;
    }
    event.preventDefault();
    if (href.startsWith('#')) {
      scrollToAnchor(decodeURIComponent(href.slice(1)));
      return;
    }
    vscode.postMessage({ type: 'openLink', href });
  });

  function scrollToAnchor(id) {
    const el =
      document.getElementById(id) ||
      document.getElementById(encodeURIComponent(id)) ||
      document.getElementById(id.toLowerCase());
    if (el) {
      el.scrollIntoView({ block: 'start' });
    }
  }

  // ---------- In-page search (fallback for editors without the native find widget) ----------

  const searchBar = /** @type {HTMLElement} */ (document.getElementById('fm-search'));
  const searchInput = /** @type {HTMLInputElement} */ (document.getElementById('fm-search-input'));
  const searchCount = /** @type {HTMLElement} */ (document.getElementById('fm-search-count'));
  /** @type {HTMLElement[]} */
  let matches = [];
  let current = -1;

  function clearHighlights() {
    for (const mark of content.querySelectorAll('mark.fm-match')) {
      const parent = mark.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parent.normalize();
    }
    for (const el of content.querySelectorAll('.fm-svg-match')) el.classList.remove('fm-svg-match', 'fm-current');
    matches = [];
    current = -1;
  }

  function runSearch(resetIndex = true) {
    const previousIndex = current;
    clearHighlights();
    const query = searchInput.value;
    if (!query) {
      searchCount.textContent = '';
      return;
    }
    const needle = query.toLowerCase();
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || parent.closest('style, script, mark.fm-match')) {
          return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue && node.nodeValue.toLowerCase().includes(needle)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    });
    /** @type {Text[]} */
    const nodes = [];
    while (walker.nextNode()) nodes.push(/** @type {Text} */ (walker.currentNode));

    for (const node of nodes) {
      const text = node.nodeValue || '';
      const lower = text.toLowerCase();
      const isSvg = node.parentElement instanceof SVGElement;
      if (isSvg) {
        // Can't wrap SVG text in <mark>; highlight the whole text element instead.
        const el = /** @type {HTMLElement} */ (/** @type {unknown} */ (node.parentElement));
        el.classList.add('fm-svg-match');
        matches.push(el);
        continue;
      }
      const fragment = document.createDocumentFragment();
      let index = 0;
      let found;
      while ((found = lower.indexOf(needle, index)) !== -1) {
        fragment.appendChild(document.createTextNode(text.slice(index, found)));
        const mark = document.createElement('mark');
        mark.className = 'fm-match';
        mark.textContent = text.slice(found, found + needle.length);
        fragment.appendChild(mark);
        matches.push(mark);
        index = found + needle.length;
      }
      fragment.appendChild(document.createTextNode(text.slice(index)));
      node.parentNode && node.parentNode.replaceChild(fragment, node);
    }
    current = matches.length ? (resetIndex ? 0 : Math.min(Math.max(previousIndex, 0), matches.length - 1)) : -1;
    focusMatch();
  }

  function focusMatch() {
    for (const m of matches) m.classList.remove('fm-current');
    if (current < 0) {
      searchCount.textContent = searchInput.value ? 'No results' : '';
      return;
    }
    const el = matches[current];
    el.classList.add('fm-current');
    el.scrollIntoView({ block: 'center' });
    searchCount.textContent = `${current + 1} of ${matches.length}`;
  }

  function step(delta) {
    if (!matches.length) return;
    current = (current + delta + matches.length) % matches.length;
    focusMatch();
  }

  function openSearch() {
    searchBar.hidden = false;
    const selection = window.getSelection();
    const selected = selection ? selection.toString().trim() : '';
    if (selected && !selected.includes('\n')) {
      searchInput.value = selected;
    }
    searchInput.focus();
    searchInput.select();
    runSearch();
  }

  function closeSearch() {
    searchBar.hidden = true;
    clearHighlights();
    searchCount.textContent = '';
  }

  let searchTimer;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch(), 120);
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
    }
  });
  document.getElementById('fm-search-next')?.addEventListener('click', () => step(1));
  document.getElementById('fm-search-prev')?.addEventListener('click', () => step(-1));
  document.getElementById('fm-search-close')?.addEventListener('click', closeSearch);

  window.addEventListener(
    'keydown',
    (event) => {
      if (!inPageSearch) return;
      const mod = event.metaKey || event.ctrlKey;
      if (mod && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        event.stopPropagation();
        openSearch();
      } else if (mod && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        step(event.shiftKey ? -1 : 1);
      } else if (event.key === 'Escape' && !searchBar.hidden) {
        closeSearch();
      }
    },
    true,
  );


  // ---------- Add to Chat (Cursor-based editors) ----------

  const chatButton = /** @type {HTMLButtonElement} */ (document.getElementById('fm-chat-button'));
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  chatButton.textContent = `Add to Chat  ${isMac ? '⌘L' : 'Ctrl+L'}`;
  let chatAvailable = false;
  /** Block under the pointer at the last right-click, used when nothing is selected. */
  let contextBlock = /** @type {HTMLElement | null} */ (null);

  /** Innermost source-mapped blocks the range touches -> [startLine, endLine) or null. */
  function linesForRange(range) {
    const all = /** @type {HTMLElement[]} */ ([...content.querySelectorAll('[data-line]')]);
    const touched = all.filter((el) => range.intersectsNode(el));
    // Keep only the innermost: drop elements that contain another touched element.
    const innermost = touched.filter((el) => !touched.some((other) => other !== el && el.contains(other)));
    if (!innermost.length) return null;
    let start = Infinity;
    let end = -Infinity;
    for (const el of innermost) {
      const line = Number(el.dataset.line);
      const lineEnd = Number(el.dataset.lineEnd ?? line + 1);
      start = Math.min(start, line);
      end = Math.max(end, lineEnd);
    }
    return Number.isFinite(start) ? [start, end] : null;
  }

  function currentSelectionLines() {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.rangeCount) {
      const range = selection.getRangeAt(0);
      if (content.contains(range.commonAncestorContainer)) {
        return linesForRange(range);
      }
    }
    return null;
  }

  function blockLines(el) {
    const block = el && el.closest ? el.closest('[data-line]') : null;
    if (!block) return null;
    const line = Number(block.dataset.line);
    return [line, Number(block.dataset.lineEnd ?? line + 1)];
  }

  function addToChat(lines) {
    if (!lines) return false;
    vscode.postMessage({ type: 'addToChat', startLine: lines[0], endLine: lines[1] });
    hideChatButton();
    return true;
  }

  function hideChatButton() {
    chatButton.hidden = true;
  }

  function updateChatButton() {
    const selection = window.getSelection();
    if (!chatAvailable || !selection || selection.isCollapsed || !selection.rangeCount || !currentSelectionLines()) {
      hideChatButton();
      return;
    }
    const rect = selection.getRangeAt(selection.rangeCount - 1).getBoundingClientRect();
    chatButton.hidden = false;
    const width = chatButton.offsetWidth;
    const top = Math.min(window.innerHeight - 36, Math.max(6, rect.bottom + 6));
    const left = Math.min(window.innerWidth - width - 10, Math.max(6, rect.right - width));
    chatButton.style.top = `${top}px`;
    chatButton.style.left = `${left}px`;
  }

  chatButton.addEventListener('mousedown', (event) => event.preventDefault()); // keep the selection
  chatButton.addEventListener('click', () => addToChat(currentSelectionLines()));

  let selectionTimer;
  document.addEventListener('selectionchange', () => {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(updateChatButton, 150);
  });
  window.addEventListener('scroll', hideChatButton, { passive: true });

  document.addEventListener(
    'contextmenu',
    (event) => {
      contextBlock = /** @type {HTMLElement} */ (event.target);
    },
    true,
  );

  // Cmd/Ctrl+L adds the selection (or nothing selected: nothing happens) to chat. Handled in the
  // capture phase and stopped so the editor doesn't also toggle its chat panel.
  window.addEventListener(
    'keydown',
    (event) => {
      if (!chatAvailable) return;
      const mod = isMac ? event.metaKey : event.ctrlKey;
      if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'l') {
        const lines = currentSelectionLines();
        if (lines) {
          event.preventDefault();
          event.stopImmediatePropagation();
          addToChat(lines);
        }
      }
    },
    true,
  );

  // ---------- Messages from the extension ----------

  window.addEventListener('message', (event) => {
    const msg = event.data;
    switch (msg.type) {
      case 'update': {
        inPageSearch = !!msg.inPageSearch;
        chatAvailable = !!msg.chatAvailable;
        const searching = inPageSearch && !searchBar.hidden;
        if (searching) clearHighlights();
        content.innerHTML = msg.html;
        applyTheme(msg.theme);
        void renderMermaid();
        if (searching) runSearch(false);
        break;
      }
      case 'theme':
        applyTheme(msg.theme);
        break;
      case 'requestSelection':
        // From the right-click menu: use the selection, else the block that was right-clicked.
        addToChat(currentSelectionLines() || blockLines(contextBlock));
        break;
      case 'scrollToLine':
        scrollToLine(msg.line);
        break;
      case 'scrollToAnchor':
        scrollToAnchor(msg.id);
        break;
    }
  });

  applyTheme(theme);
  vscode.postMessage({ type: 'ready' });
})();

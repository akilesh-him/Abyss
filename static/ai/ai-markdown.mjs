const INLINE_PATTERN = /(`+)(.+?)\1|\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)|(\*\*|__)(.+?)\6|~~(.+?)~~|(?<!\*)\*([^*\n]+)\*(?!\*)/g;
function node(type, values = {}) {
  return { type, ...values };
}

function inlineMarkdown(value) {
  const text = String(value);
  const result = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) result.push(node("text", { text: text.slice(cursor, index) }));
    if (match[1]) {
      result.push(node("code", { text: match[2].replace(/\n/g, " ") }));
    } else if (match[3]) {
      const href = match[4];
      if (safeMarkdownURL(href)) {
        result.push(node("link", {
          href,
          title: match[5] || "",
          children: inlineMarkdown(match[3]),
        }));
      } else {
        result.push(node("text", { text: match[0] }));
      }
    } else if (match[6]) {
      result.push(node("strong", { children: inlineMarkdown(match[7]) }));
    } else if (match[8]) {
      result.push(node("del", { children: inlineMarkdown(match[8]) }));
    } else if (match[9]) {
      result.push(node("em", { children: inlineMarkdown(match[9]) }));
    }
    cursor = index + match[0].length;
  }
  if (cursor < text.length) result.push(node("text", { text: text.slice(cursor) }));
  return result;
}

function safeMarkdownURL(value) {
  const href = String(value || "").trim();
  if (!href || /[\u0000-\u001f\u007f\\]/.test(href)) return false;
  if (/^(?:https?:|mailto:)/i.test(href)) {
    try {
      const url = new URL(href);
      return url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:";
    } catch {
      return false;
    }
  }
  return /^(?:\/(?!\/)|\.{1,2}\/|#)/.test(href);
}

function splitTableRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function isTableDivider(line) {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isBlockStart(lines, index) {
  const line = lines[index] || "";
  return /^\s*(?:```|~~~)/.test(line) ||
    /^\s{0,3}#{1,6}\s/.test(line) ||
    /^\s{0,3}(?:[-*_]\s*){3,}$/.test(line) ||
    /^\s{0,3}>\s?/.test(line) ||
    /^\s{0,3}(?:[-+*]|\d+[.)])\s+/.test(line) ||
    (index + 1 < lines.length && line.includes("|") && isTableDivider(lines[index + 1]));
}

function parseBlocks(lines) {
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
      continue;
    }

    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})\s*([A-Za-z0-9_+-]*)?.*$/);
    if (fence) {
      const marker = fence[1];
      const codeLines = [];
      index++;
      while (index < lines.length) {
        const closing = lines[index].match(/^\s{0,3}(`+|~+)\s*$/);
        if (closing && closing[1][0] === marker[0] && closing[1].length >= marker.length) break;
        codeLines.push(lines[index++]);
      }
      if (index < lines.length) index++;
      blocks.push(node("code", { text: codeLines.join("\n"), language: fence[2] || "" }));
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      blocks.push(node("heading", { level: heading[1].length, children: inlineMarkdown(heading[2]) }));
      index++;
      continue;
    }

    if (/^\s{0,3}(?:[-*_]\s*){3,}$/.test(line)) {
      blocks.push(node("hr"));
      index++;
      continue;
    }

    if (/^\s{0,3}>\s?/.test(line)) {
      const quote = [];
      while (index < lines.length && /^\s{0,3}>\s?/.test(lines[index])) {
        quote.push(lines[index++].replace(/^\s{0,3}>\s?/, ""));
      }
      blocks.push(node("blockquote", { children: parseBlocks(quote) }));
      continue;
    }

    const listItem = line.match(/^\s{0,3}([-+*]|\d+[.)])\s+(.*)$/);
    if (listItem) {
      const ordered = /^\d/.test(listItem[1]);
      const items = [];
      while (index < lines.length) {
        const item = lines[index].match(/^\s{0,3}([-+*]|\d+[.)])\s+(.*)$/);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        const content = [item[2]];
        index++;
        while (index < lines.length && /^\s{2,}\S/.test(lines[index])) {
          content.push(lines[index++].trim());
        }
        items.push(node("list-item", { children: inlineMarkdown(content.join(" ")) }));
      }
      blocks.push(node(ordered ? "ol" : "list", { children: items }));
      continue;
    }

    if (index + 1 < lines.length && line.includes("|") && isTableDivider(lines[index + 1])) {
      const headers = splitTableRow(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitTableRow(lines[index++]));
      }
      blocks.push(node("table", {
        headers: headers.map((cell) => inlineMarkdown(cell)),
        rows: rows.map((row) => row.slice(0, headers.length).map((cell) => inlineMarkdown(cell))),
      }));
      continue;
    }

    const paragraph = [line.trim()];
    index++;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines, index)) {
      paragraph.push(lines[index++].trim());
    }
    blocks.push(node("paragraph", { children: inlineMarkdown(paragraph.join(" ")) }));
  }
  return blocks;
}

export function parseMarkdown(value) {
  return parseBlocks(String(value || "").replace(/\r\n?/g, "\n").split("\n"));
}

function appendInline(document, parent, children) {
  for (const item of children) {
    if (item.type === "text") {
      parent.appendChild(document.createTextNode(item.text));
    } else if (item.type === "code") {
      const code = document.createElement("code");
      code.textContent = item.text;
      parent.appendChild(code);
    } else if (item.type === "link") {
      const link = document.createElement("a");
      link.href = item.href;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      if (item.title) link.title = item.title;
      appendInline(document, link, item.children);
      parent.appendChild(link);
    } else {
      const tag = item.type === "strong" ? "strong" : item.type === "em" ? "em" : "del";
      const element = document.createElement(tag);
      appendInline(document, element, item.children);
      parent.appendChild(element);
    }
  }
}

function appendBlocks(document, parent, blocks) {
  for (const block of blocks) {
    if (block.type === "code") {
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      if (/^[A-Za-z0-9_+-]{1,32}$/.test(block.language)) {
        code.className = "language-" + block.language;
      }
      code.textContent = block.text;
      pre.appendChild(code);
      parent.appendChild(pre);
    } else if (block.type === "hr") {
      parent.appendChild(document.createElement("hr"));
    } else if (block.type === "blockquote") {
      const quote = document.createElement("blockquote");
      appendBlocks(document, quote, block.children);
      parent.appendChild(quote);
    } else if (block.type === "list" || block.type === "ol") {
      const list = document.createElement(block.type === "ol" ? "ol" : "ul");
      for (const item of block.children) {
        const li = document.createElement("li");
        appendInline(document, li, item.children);
        list.appendChild(li);
      }
      parent.appendChild(list);
    } else if (block.type === "table") {
      const table = document.createElement("table");
      const head = document.createElement("thead");
      const headerRow = document.createElement("tr");
      for (const cellContent of block.headers) {
        const cell = document.createElement("th");
        appendInline(document, cell, cellContent);
        headerRow.appendChild(cell);
      }
      head.appendChild(headerRow);
      table.appendChild(head);
      const body = document.createElement("tbody");
      for (const row of block.rows) {
        const tr = document.createElement("tr");
        for (const cellContent of row) {
          const cell = document.createElement("td");
          appendInline(document, cell, cellContent);
          tr.appendChild(cell);
        }
        body.appendChild(tr);
      }
      table.appendChild(body);
      parent.appendChild(table);
    } else if (block.type === "heading") {
      const heading = document.createElement("h" + block.level);
      appendInline(document, heading, block.children);
      parent.appendChild(heading);
    } else {
      const paragraph = document.createElement("p");
      appendInline(document, paragraph, block.children);
      parent.appendChild(paragraph);
    }
  }
}

export function renderMarkdown(document, container, value) {
  container.replaceChildren();
  appendBlocks(document, container, parseMarkdown(value));
}

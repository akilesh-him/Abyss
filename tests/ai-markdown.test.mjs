import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkdown, renderMarkdown } from "../js/ai-markdown.mjs";

class FakeNode {
  constructor(tagName, text = "") {
    this.tagName = tagName;
    this.textContent = text;
    this.children = [];
    this.attributes = {};
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  replaceChildren(...children) {
    this.children = children;
  }
  set href(value) { this.attributes.href = value; }
  set rel(value) { this.attributes.rel = value; }
  set target(value) { this.attributes.target = value; }
  set title(value) { this.attributes.title = value; }
  set className(value) { this.attributes.className = value; }
}

const fakeDocument = {
  createElement: (tag) => new FakeNode(tag),
  createTextNode: (text) => new FakeNode("#text", text),
};

function flatten(node) {
  return [node, ...(node.children || []).flatMap(flatten)];
}

test("AI Markdown parses formatting, lists, tables, quotes, and fenced code", () => {
  const tree = parseMarkdown([
    "# Heading",
    "",
    "**bold** and *italic* with `inline()` and ~~removed~~",
    "",
    "- first",
    "- second",
    "",
    "> quoted",
    "",
    "```js",
    "console.log('<safe>');",
    "```",
    "",
    "| Name | Count |",
    "| --- | ---: |",
    "| Tardigrade | 8 |",
  ].join("\n"));

  assert.deepEqual(tree.map((block) => block.type), [
    "heading",
    "paragraph",
    "list",
    "blockquote",
    "code",
    "table",
  ]);
  assert.equal(tree[0].level, 1);
  assert.deepEqual(tree[1].children.map((item) => item.type), [
    "strong",
    "text",
    "em",
    "text",
    "code",
    "text",
    "del",
  ]);
  assert.equal(tree[2].children.length, 2);
  assert.equal(tree[3].children[0].type, "paragraph");
  assert.equal(tree[4].language, "js");
  assert.equal(tree[4].text, "console.log('<safe>');");
  assert.equal(tree[5].rows[0][0][0].text, "Tardigrade");
});

test("AI Markdown renders as safe DOM and rejects executable URLs and raw HTML", () => {
  const container = new FakeNode("div");
  renderMarkdown(fakeDocument, container, [
    "Click [safe](https://example.com) or [bad](javascript:alert(1)).",
    "",
    "<img src=x onerror=alert(1)>",
    "",
    "```html",
    "<script>alert(1)</script>",
    "```",
  ].join("\n"));

  const nodes = flatten(container);
  assert.ok(nodes.some((item) => item.tagName === "a" && item.attributes.href === "https://example.com"));
  assert.ok(!nodes.some((item) => item.tagName === "script" || item.tagName === "img"));
  assert.ok(nodes.some((item) => item.tagName === "#text" && item.textContent.includes("[bad](javascript:")));
  assert.ok(nodes.some((item) => item.tagName === "#text" && item.textContent.includes("<img src=x")));
  assert.ok(nodes.some((item) => item.tagName === "code" && item.textContent === "<script>alert(1)</script>"));
  assert.ok(nodes.filter((item) => item.tagName === "a").every((item) => item.attributes.rel === "noopener noreferrer"));
});

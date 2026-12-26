// The editor's side of link-definitions.ts: a definition nothing refers to is a paragraph that remembers where it came from.
import { linkSchema, paragraphSchema, remarkInlineLinkPlugin } from '@milkdown/kit/preset/commonmark';
import { $remark } from '@milkdown/kit/utils';
import { keepLastTag } from './line-breaks.js';
import { isDefinitionLine, resolveDefinitions } from './link-definitions.js';
import type { Editor } from '@milkdown/kit/core';
import type { Root } from 'mdast';

const WEB = /^(?:https?:|www\.|mailto:)/i;

const definitionsRemark = $remark('nvDefinitions', () => () => (tree: Root, file) => { resolveDefinitions(tree, String(file)); });

const definitionParagraph = paragraphSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  const writeText = keepLastTag(base.toMarkdown, 'paragraph');
  return {
    ...base,
    attrs: { ...base.attrs, definition: { default: false } },
    parseMarkdown: {
      match: (node) => node.type === 'definitionLine' || base.parseMarkdown.match(node),
      runner: (state, node, type) => {
        if (node.type !== 'definitionLine') { base.parseMarkdown.runner(state, node, type); return; }
        const line = String(node.value), url = String(node.url);
        const at = WEB.test(url) ? line.indexOf(url, line.indexOf(']:')) : -1;
        state.openNode(type, { definition: true });
        if (at < 0) state.addText(line);
        else {
          const link = linkSchema.type(ctx);
          state.addText(line.slice(0, at));
          state.openMark(link, { href: url }).addText(url);
          state.closeMark(link);
          if (at + url.length < line.length) state.addText(line.slice(at + url.length));
        }
        state.closeNode();
      },
    },
    toMarkdown: {
      match: base.toMarkdown.match,
      runner: (state, node) => {
        if (node.attrs.definition && isDefinitionLine(node.textContent)) state.addNode('definitionLine', undefined, node.textContent);
        else writeText.runner(state, node);
      },
    },
  };
});

/** replaces Milkdown's plugin that drops every definition, also those nothing refers to */
export async function useDefinitionLines(editor: Editor): Promise<void> {
  await editor.remove(remarkInlineLinkPlugin);
  editor.use(definitionsRemark).use(definitionParagraph);
}

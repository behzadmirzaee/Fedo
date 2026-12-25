// What stands after the language of a code block (```js title="a.js" {1,3}) is for other programs. Fedo keeps it.
import { codeBlockSchema } from '@milkdown/kit/preset/commonmark';

/** formulas between `$$` are code blocks of this language here */
const isFormula = (language: string): boolean => language.toLowerCase() === 'latex';

/** Milkdown's code block, with one more attribute. It takes the place of the formula feature's own version, so it writes formulas too. */
export const codeWithInfo = codeBlockSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, info: { default: '', validate: 'string' } },
    parseMarkdown: {
      match: base.parseMarkdown.match,
      runner: (state, node, type) => {
        state.openNode(type, { language: typeof node.lang === 'string' ? node.lang : '', info: typeof node.meta === 'string' ? node.meta : '' });
        if (typeof node.value === 'string' && node.value) state.addText(node.value);
        state.closeNode();
      },
    },
    toMarkdown: {
      match: base.toMarkdown.match,
      runner: (state, node) => {
        const { language, info } = node.attrs as { language: string; info: string };
        const text = node.content.firstChild?.text ?? '';
        if (isFormula(language)) state.addNode('math', undefined, text);
        else state.addNode('code', undefined, text, { lang: language, ...(info && language ? { meta: info } : null) });
      },
    },
  };
});

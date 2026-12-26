// The text of an open document, from whichever of its two editors is showing.
import type { Text } from '@codemirror/state';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import { documentMarkdown, getView } from './editor.js';
import type { Tab } from './types.js';

/** the document's text read from the editor itself, whatever it has reported so far */
export const currentText = (t: Tab): string => (t.mode === 'source' && t.cm ? t.cm.state.doc.toString() : documentMarkdown(t.crepe));
/** the document's text as it stands on screen */
export const textOf = (t: Tab): string => (t.mode === 'source' && t.cm ? t.cm.state.doc.toString() : t.md);
export const docOf = (t: Tab): Text | ProseNode => (t.mode === 'source' ? t.cm.state.doc : getView(t.crepe).state.doc);

// Link definitions (`[1]: https://a.com`). Those the text refers to become ordinary links, as Milkdown does it.
// The others are often a list of sources: they stay on the page as lines of text and go back to the file unchanged.
import type { Definition, Image, Link, Node, Parent, Root } from 'mdast';

/** a definition nothing refers to, as it stands in the file */
export interface DefinitionLine {
  type: 'definitionLine';
  value: string;
  url: string;
}

declare module 'mdast' {
  interface RootContentMap { definitionLine: DefinitionLine }
}

const LINE = /^\[(?!\^)((?:\\.|[^[\]\\])+)\]:[ \t]*(?:<[^<>\n]*>|[^\s<]\S*)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?$/;

/** labels are compared without case and with single spaces, as Markdown does */
export const definitionLabel = (label: string): string => label.trim().replace(/\s+/g, ' ').toUpperCase();

/** whether a line of text is a whole link definition */
export const isDefinitionLine = (text: string): boolean => /\S/.test(LINE.exec(text)?.[1] ?? '');

const isParent = (node: Node): node is Parent => 'children' in node && Array.isArray(node.children);

/** every node with children, a parent before what is in it */
export function visitParents(node: Node, run: (parent: Parent) => void): void {
  if (!isParent(node)) return;
  run(node);
  for (const child of node.children) visitParents(child, run);
}

/** labels of the definition lines on the page */
export function labelsOf(tree: Root): Set<string> {
  const labels = new Set<string>();
  visitParents(tree, ({ children }) => {
    for (const child of children) {
      if (child.type !== 'definitionLine') continue;
      const label = LINE.exec(child.value)?.[1];
      if (label) labels.add(definitionLabel(label));
    }
  });
  return labels;
}

const titleOf = ({ title }: Definition): string => (title == null ? '' : ` "${title.replace(/"/g, '\\"')}"`);

/** the definition's own line in the file; one that spans lines is put on one */
function lineOf(definition: Definition, source: string): string {
  const { position } = definition;
  const own = source.slice(position?.start.offset ?? 0, position?.end.offset ?? 0);
  return isDefinitionLine(own) ? own : `[${definition.label ?? definition.identifier}]: <${definition.url}>${titleOf(definition)}`;
}

/** Link references become links; definitions that were not used for one become lines of text. */
export function resolveDefinitions(tree: Root, source: string): void {
  const known = new Map<string, Definition>();
  visitParents(tree, ({ children }) => {
    for (const child of children) {
      if (child.type === 'definition' && !known.has(definitionLabel(child.identifier))) known.set(definitionLabel(child.identifier), child);
    }
  });
  if (!known.size) return;
  const used = new Set<Definition>();
  visitParents(tree, (parent) => {
    parent.children = parent.children.map((child) => {
      if (child.type !== 'linkReference' && child.type !== 'imageReference') return child;
      const definition = known.get(definitionLabel(child.identifier));
      if (!definition) return child;
      used.add(definition);
      const { url, title } = definition;
      const resolved: Link | Image = child.type === 'imageReference'
        ? { type: 'image', url, title: title ?? null, alt: child.alt ?? null }
        : { type: 'link', url, title: title ?? null, children: child.children };
      return resolved;
    });
  });
  visitParents(tree, (parent) => {
    parent.children = parent.children.flatMap((child) => {
      if (child.type !== 'definition') return [child];
      return used.has(child) ? [] : [{ type: 'definitionLine' as const, value: lineOf(child, source), url: child.url }];
    });
  });
}

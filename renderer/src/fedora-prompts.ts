// The person's own prompts and skills: their icons and tokens, and the Markdown file a skill travels in.
// A prompt is a saved instruction; with examples or reference files it becomes a skill.
import type { Prompt, PromptOutput } from './fedora-types.js';
import { t as tr } from './i18n.js';

export const PROMPT_ICONS: Readonly<Record<string, string>> = {
  spark: 'M10.5 4l1.6 4.4L16.5 10l-4.4 1.6L10.5 16l-1.6-4.4L4.5 10l4.4-1.6zM17.5 14.5l.8 2.2l2.2.8l-2.2.8l-.8 2.2l-.8-2.2l-2.2-.8l2.2-.8z',
  mail: 'M17.9 8.85L13.46 12.46C12.62 13.12 11.44 13.12 10.6 12.46L6.12 8.85M16.91 21C19.95 21.01 22 18.51 22 15.44V8.57C22 5.5 19.95 3 16.91 3H7.09C4.05 3 2 5.5 2 8.57V15.44C2 18.51 4.05 21.01 7.09 21H16.91Z',
  doc: 'M14.74 2.76H8.08C6.02 2.75 4.33 4.39 4.28 6.45V17.2C4.24 19.31 5.92 21.06 8.03 21.1H16.04C18.12 21.02 19.77 19.29 19.76 17.2V8.04L14.74 2.76ZM14.47 2.75V5.66C14.47 7.08 15.62 8.23 17.04 8.24H19.79M14.29 15.36H8.89M12.24 11.61H8.89',
  list: 'M8.5 7h11M8.5 12h11M8.5 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
  seo: 'M20.76 11.77a8.99 8.99 0 1 1-17.98 0a8.99 8.99 0 0 1 17.98 0zM18.02 18.49L21.54 22',
  chat: 'M8 10.5h.01M12 10.5h.01M16 10.5h.01M4 7.5C4 5 5.5 4 8 4h8c2.5 0 4 1 4 3.5v5C20 15 18.5 16 16 16h-2.5L9 20v-4H8c-2.5 0-4-1-4-3.5z',
  code: 'M8 7.5L3.5 12L8 16.5M16 7.5L20.5 12L16 16.5M13.5 5l-3 14',
  pen: 'M5 19L15.5 8.5M19.5 4.5C13 4.5 7 9 7 17h4c5.5 0 8.5-6 8.5-12.5zM8.5 15.5h5',
  bulb: 'M9.5 18.5h5M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2v.5h5V16c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z',
};
export const promptIcon = (name: string): string => PROMPT_ICONS[name] ?? PROMPT_ICONS.spark ?? '';
/** what an instruction can name: [the word in the text, its label] */
export const TOKENS = [['selection', 'ai.token.selection'], ['document', 'ai.token.document'], ['filename', 'ai.token.filename']] as const;
export const OUTPUTS = [['replace', 'ai.output.replace'], ['below', 'ai.output.below'], ['tab', 'ai.output.tab']] as const;
export const MAX_FILE = 200 * 1024;
/** how many prompts fit in the toolbar over selected text */
export const MAX_BAR = 3;

const DESC_LENGTH = 70;

export const isSkill = ({ examples = [], files = [] }: Partial<Prompt>): boolean => examples.length > 0 || files.length > 0;
export const tokenLabel = (word: string): string => { const token = TOKENS.find(([name]) => name === word); return token ? tr(token[1]) : word; };
/** its own description, else the start of the instruction */
export const descOf = (p: Prompt): string => p.desc || p.text.replace(/\{\{(\w+)\}\}/g, (_m, word: string) => tokenLabel(word)).replace(/\s+/g, ' ').trim().slice(0, DESC_LENGTH);
export const newPrompt = (): Prompt => ({
  id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
  name: '', desc: '', icon: 'spark', output: 'replace', inBar: false, on: true, text: '', examples: [], files: [],
});
/** a copy to edit; prompts of earlier versions may lack some parts */
export const copyPrompt = (p: Partial<Prompt>): Prompt => ({ ...newPrompt(), ...structuredClone(p) });

// ---------- skill files ----------
const FENCE = '````';
export function skillToMd(p: Prompt): string {
  const head = ['---', `name: ${p.name}`, ...(p.desc ? [`description: ${p.desc}`] : []), `icon: ${p.icon}`, `output: ${p.output}`, `toolbar: ${String(p.inBar)}`, 'fedo-skill: 1', '---', ''];
  const body = [p.text.trim(), ''];
  for (const x of p.examples) body.push(`## Example: ${x.title}`.trim(), '### Input', x.input.trim(), '### Output', x.output.trim(), '');
  for (const f of p.files) body.push(`## Reference: ${f.name}`, FENCE, f.text.replace(/\n$/, ''), FENCE, '');
  return head.join('\n') + body.join('\n');
}
const isOutput = (value: string): value is PromptOutput => OUTPUTS.some(([name]) => name === value);
function readHead(p: Prompt, lines: string): void {
  for (const line of lines.split('\n')) {
    const [, name = '', raw = ''] = /^([\w-]+):\s*(.*)$/.exec(line) ?? [];
    const value = raw.trim().replace(/^["']|["']$/g, '');
    if (name === 'name') p.name = value;
    else if (name === 'description') p.desc = value;
    else if (name === 'icon' && value in PROMPT_ICONS) p.icon = value;
    else if (name === 'output' && isOutput(value)) p.output = value;
    else if (name === 'toolbar') p.inBar = value === 'true';
  }
}
export function skillFromMd(md: string, fileName: string): Prompt {
  const text = md.replace(/\r\n/g, '\n');
  const p = newPrompt();
  const head = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (head) readHead(p, head[1] ?? '');
  const rest = head ? text.slice(head[0].length) : text;
  // sections: «## Example: …» and «## Reference: …»; everything before them is the instruction
  const cuts = [...rest.matchAll(/^## (Example|Reference):[^\S\n]*(.*)$/gm)].map((m) => ({ kind: m[1], title: (m[2] ?? '').trim(), at: m.index, body: m.index + m[0].length }));
  p.text = rest.slice(0, cuts[0]?.at ?? rest.length).trim();
  cuts.forEach((cut, i) => {
    const chunk = rest.slice(cut.body, cuts[i + 1]?.at ?? rest.length).replace(/^\n+|\n+$/g, '');
    if (cut.kind === 'Example') {
      const parts = /^### Input\n([\s\S]*?)\n### Output\n([\s\S]*)$/.exec(chunk);
      if (parts) p.examples.push({ title: cut.title, input: (parts[1] ?? '').trim(), output: (parts[2] ?? '').trim() });
      return;
    }
    const fenced = /^(`{3,})[^\n]*\n([\s\S]*?)\n\1\s*$/.exec(chunk);
    p.files.push({ name: cut.title || 'reference.md', text: fenced?.[2] ?? chunk });
  });
  if (!p.name) p.name = fileName.replace(/^.*[\\/]/, '').replace(/\.(md|markdown|txt)$/i, '') || tr('ai.skill');
  return p;
}

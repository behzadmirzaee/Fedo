// Tab groups (Chrome-style): which tabs belong together, and the group's name in the tab bar with its menu.
import type { DocumentHost } from './document-host.js';
import { GROUP_COLORS, colorOf, groupText, nextColor } from './group-colors.js';
import { t as tr } from './i18n.js';
import { newGroupId } from './ids.js';
import type { GroupId } from './ids.js';
import { markedName } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import type { Tab, TabGroup } from './types.js';
import { ICON, el, fa, showMenu } from './ui.js';

interface GroupActions {
  /** the tabs of the last session are still being opened */
  isRestoring: () => boolean;
  closeTabs: (list: Tab[]) => Promise<void>;
  detachTabs: (list: Tab[], alwaysOnTop: boolean) => Promise<void>;
  /** the name of a group is pressed, and may be dragged */
  startDrag: (e: PointerEvent, members: Tab[], chip: HTMLElement) => void;
}

export interface TabGroups {
  groups: Map<GroupId, TabGroup>;
  /** a group without a name or tabs yet, in a colour of its own */
  makeGroup(): TabGroup;
  normalizeGroups(): void;
  addToNewGroup(t: Tab): void;
  setGroup(t: Tab, gid: GroupId | null): void;
  groupMenuAt(g: TabGroup): void;
  groupChip(g: TabGroup, vertical: boolean): HTMLElement;
}

export function createTabGroups(host: DocumentHost, { isRestoring, closeTabs, detachTabs, startDrag }: GroupActions): TabGroups {
  const groups = new Map<GroupId, TabGroup>();
  const redraw = (): void => { host.renderTabs(); host.saveSessionSoon(); };

  function makeGroup(): TabGroup {
    const g: TabGroup = { id: newGroupId(), name: '', color: nextColor([...groups.values()]), collapsed: false };
    groups.set(g.id, g);
    return g;
  }
  /** keep the tabs of each group next to each other, in their current order */
  function normalizeGroups(): void {
    const tabs = host.tabs();
    const out: Tab[] = [];
    const seen = new Set<GroupId>();
    for (const t of tabs) {
      if (!t.groupId || !groups.has(t.groupId)) { t.groupId = null; out.push(t); continue; }
      if (seen.has(t.groupId)) continue;
      seen.add(t.groupId);
      out.push(...tabs.filter((x) => x.groupId === t.groupId));
    }
    host.orderTabs(out);
    if (isRestoring()) return; // the tabs of a group may still be on their way
    for (const id of [...groups.keys()]) if (!host.tabs().some((t) => t.groupId === id)) groups.delete(id);
  }
  function addToNewGroup(t: Tab): void {
    const g = makeGroup();
    setGroup(t, g.id);
    groupMenuAt(g);
  }
  function setGroup(t: Tab, gid: GroupId | null): void { t.groupId = gid; normalizeGroups(); redraw(); }
  function toggleGroup(g: TabGroup): void {
    g.collapsed = !g.collapsed;
    const a = host.active();
    if (g.collapsed && a && a.groupId === g.id) {
      const other = host.tabs().find((t) => t.groupId !== g.id && !(t.groupId && groups.get(t.groupId)?.collapsed));
      if (other) host.activateTab(other.id); else { void host.newTab({}); return; }
    }
    redraw();
  }
  function groupMenu(g: TabGroup, x: number, y: number): void {
    const members = host.tabs().filter((t) => t.groupId === g.id);
    showMenu([
      { field: { label: tr('group.nameLabel'), value: g.name || '', placeholder: tr('group.namePlaceholder'), focus: true, input: (v: string) => { g.name = v.trim(); redraw(); } } },
      { swatches: { label: tr('editor.toolbar.color'), value: g.color, items: GROUP_COLORS.map((c) => ({ id: c.id, name: c.name, color: c.c })), pick: (id: string) => { g.color = id; redraw(); } } },
      'sep',
      { icon: ICON.plusSquare, label: tr('group.newDoc'), run: async () => { const t = await host.newTab({}); setGroup(t, g.id); } },
      { icon: ICON.window, label: tr('group.moveToNewWindow'), run: () => detachTabs(members, false) },
      { icon: ICON.x, label: tr('group.ungroup'), run: () => { members.forEach((t) => { t.groupId = null; }); groups.delete(g.id); redraw(); } },
      { icon: ICON.trash, label: tr('group.closeAll'), danger: true, run: () => closeTabs(members) },
    ], x, y);
  }
  /** open the group popover next to its chip (or the tab, for a group that was just made) */
  function groupMenuAt(g: TabGroup): void {
    requestAnimationFrame(() => {
      const node = document.querySelector(`[data-gid="${g.id}"]`) || document.querySelector('.tab.active');
      if (!node) return;
      const r = node.getBoundingClientRect();
      groupMenu(g, r.right, r.bottom + 8);
    });
  }
  function groupChip(g: TabGroup, vertical: boolean): HTMLElement {
    const members = (): Tab[] => host.tabs().filter((t) => t.groupId === g.id);
    const chip = el('div', { class: (vertical ? 'vgroup' : 'tgroup') + (g.collapsed ? ' collapsed' : ''), style: `--g:${colorOf(g)};--gt:${groupText(g, String(host.settings().theme))}`, title: g.collapsed ? tr('group.expand') : tr('group.collapse'), 'data-gid': g.id },
      vertical ? el('span', { class: 'vg-chev', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg>' }) : null,
      el('span', { class: 'g-name', dir: dirOfText(g.name || '') || 'auto' }, markedName(g.name) || (vertical ? tr('group.defaultName') : '')),
      (g.collapsed || vertical) ? el('span', { class: 'g-count' }, fa(members().length)) : null);
    chip.addEventListener('pointerdown', (e) => { if (e.button === 0) startDrag(e, members(), chip); });
    chip.addEventListener('click', () => toggleGroup(g));
    chip.addEventListener('contextmenu', (e) => { e.preventDefault(); groupMenu(g, e.clientX, e.clientY); });
    return chip;
  }
  return { groups, makeGroup, normalizeGroups, addToNewGroup, setGroup, groupMenuAt, groupChip };
}

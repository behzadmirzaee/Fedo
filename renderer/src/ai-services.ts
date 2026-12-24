// The AI services the assistant can talk to: where each gets its key, which settings hold its models,
// and what is known about those models.
import CLAUDE_LOGO from './ai-logos/claude-color.svg?raw';
import GEMINI_LOGO from './ai-logos/gemini-color.svg?raw';
import OPENAI_LOGO from './ai-logos/openai.svg?raw';
import { S, assistantHost, cfgOf, errorText } from './fedora.js';
import type { ModelInfo, ModelStatus } from './fedora-types.js';
import { t as tr } from './i18n.js';
import { fa } from './ui.js';

export type ServiceId = 'gemini' | 'anthropic' | 'openai' | 'oai';
type MainModelKey = 'aiModel' | 'aiClaudeModel' | 'aiOpenaiModel' | 'aiOaiModel';
type FallbackModelKey = 'aiFallback' | 'aiClaudeFallback' | 'aiOpenaiFallback' | 'aiOaiFallback';
export interface Service {
  id: ServiceId;
  /** a brand; the rest of the services have a translated name */
  name: string;
  logo: string;
  note: string;
  keyHint: string;
  keyPage: string;
  mainModel: MainModelKey;
  fallbackModel: FallbackModelKey;
  /** the model to start with, among those the service has */
  goodFirst: RegExp;
}
export const SERVICES: readonly Service[] = [
  { id: 'gemini', name: 'Gemini', logo: GEMINI_LOGO, note: 'settings.ai.note.gemini', keyHint: 'settings.ai.keyHint.gemini', keyPage: 'https://aistudio.google.com/apikey', mainModel: 'aiModel', fallbackModel: 'aiFallback', goodFirst: /flash/i },
  { id: 'anthropic', name: 'Claude', logo: CLAUDE_LOGO, note: 'settings.ai.note.none', keyHint: 'settings.ai.keyHint.claude', keyPage: 'https://console.anthropic.com/settings/keys', mainModel: 'aiClaudeModel', fallbackModel: 'aiClaudeFallback', goodFirst: /haiku/i },
  { id: 'openai', name: 'OpenAI', logo: OPENAI_LOGO, note: 'settings.ai.note.none', keyHint: 'settings.ai.keyHint.openai', keyPage: 'https://platform.openai.com/api-keys', mainModel: 'aiOpenaiModel', fallbackModel: 'aiOpenaiFallback', goodFirst: /^(?!.*nano).*mini/i },
  { id: 'oai', name: '', logo: S('M8 7.5L3.5 12L8 16.5M16 7.5L20.5 12L16 16.5M13.5 5l-3 14'), note: 'settings.ai.note.other', keyHint: 'settings.ai.keyHint.other', keyPage: '', mainModel: 'aiOaiModel', fallbackModel: 'aiOaiFallback', goodFirst: /flash|mini|free/i },
];

/** well-known services that speak OpenAI's language; the address stays editable */
export const PRESETS = [
  { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1', keyPage: 'https://openrouter.ai/keys' },
  { name: 'DeepSeek', url: 'https://api.deepseek.com/v1', keyPage: 'https://platform.deepseek.com/api_keys' },
  { name: 'Groq', url: 'https://api.groq.com/openai/v1', keyPage: 'https://console.groq.com/keys' },
  { name: 'Mistral', url: 'https://api.mistral.ai/v1', keyPage: 'https://console.mistral.ai/api-keys' },
  { name: 'xAI', url: 'https://api.x.ai/v1', keyPage: 'https://console.x.ai' },
  { name: 'Together', url: 'https://api.together.xyz/v1', keyPage: 'https://api.together.ai/settings/api-keys' },
  { name: 'AvalAI', url: 'https://api.avalai.ir/v1', keyPage: 'https://avalai.ir' },
  { name: 'Ollama', url: 'http://localhost:11434/v1', keyPage: '' },
] as const;

export const cleanUrl = (typed: string): string => typed.trim().replace(/\/+$/, '');
export const isWebAddress = (url: string): boolean => /^https?:\/\/[^\s/]+/i.test(url);
export const addressNow = (): string => cleanUrl(assistantHost().settings().aiBaseUrl);
export const presetNow = (): (typeof PRESETS)[number] | undefined => PRESETS.find((preset) => preset.url === addressNow());

export function currentService(): Service {
  const { aiProvider } = assistantHost().settings();
  return SERVICES.find((service) => service.id === aiProvider) ?? SERVICES[0];
}
export function serviceName(service: Service): string {
  if (service.name) return service.name;
  const preset = presetNow();
  if (preset) return preset.name;
  try { return new URL(addressNow()).host; } catch { return tr('settings.ai.otherService'); }
}
const configOf = (service: Service): FedoAiService => cfgOf({ ...assistantHost().settings(), aiProvider: service.id });
const NO_KEY: FedoAiKeyInfo = { has: false, mask: '' };
export const keyInfoOf = (service: Service): Promise<FedoAiKeyInfo> => (service.id === 'oai' && !isWebAddress(addressNow())
  ? Promise.resolve(NO_KEY)
  : assistantHost().api.aiKeyInfo(configOf(service)).catch(() => NO_KEY));
export const saveKey = (service: Service, key: string): Promise<unknown> => assistantHost().api.aiKeySet(configOf(service), key);

// ---------- the models of the service in use ----------
/** what a new Gemini key can surely use, before its own list has come */
const GEMINI_FIRST: readonly ModelInfo[] = [{ id: 'gemini-flash-latest' }, { id: 'gemini-flash-lite-latest' }, { id: 'gemini-3.5-flash-lite' }];
const TEST_FRESH_MS = 12 * 3600e3;

const cacheKey = (): string => { const { provider, baseUrl } = cfgOf(); return `${provider}|${baseUrl}`; };
const cachedModels = (): ModelInfo[] => assistantHost().settings().aiModelCache[cacheKey()] ?? [];
export function modelsNow(): readonly ModelInfo[] {
  const known = cachedModels();
  return known.length || currentService().id !== 'gemini' ? known : GEMINI_FIRST;
}
/** each tested model costs one tiny request of its quota, so Gemini's are tested at most twice a day */
export function testIsDue(): boolean {
  const { aiProbedAt = 0 } = assistantHost().settings();
  return currentService().id === 'gemini' && (!cachedModels().some((model) => model.status) || Date.now() - aiProbedAt > TEST_FRESH_MS);
}

export interface ModelTrouble {
  why: Extract<ModelStatus, 'day' | 'busy' | 'gone'>;
  /** the backup model answers in its place */
  backup: string | null;
  /** some model that did answer */
  good: string | null;
}
/** the main model did not answer when it was last tested */
export function modelTrouble(): ModelTrouble | null {
  const list = modelsNow();
  const statusOf = (id: string): ModelStatus | undefined => list.find((model) => model.id === id)?.status;
  const { model, fallback } = cfgOf();
  const why = statusOf(model);
  if (why !== 'day' && why !== 'busy' && why !== 'gone') return null;
  const backupStatus = statusOf(fallback);
  const backup = fallback && (backupStatus === 'ok' || backupStatus === 'minute') ? fallback : null;
  return { why, backup, good: list.find((x) => x.status === 'ok')?.id ?? null };
}
export function useModel(which: 'mainModel' | 'fallbackModel', id: string): void {
  assistantHost().updateSettings({ [currentService()[which]]: id });
}
export function swapModels(): void {
  const { model, fallback } = cfgOf();
  const service = currentService();
  assistantHost().updateSettings({ [service.mainModel]: fallback, [service.fallbackModel]: model });
}

export type CheckResult = { ok: true; text: string } | { ok: false; kind: string; text: string };
/** a plain refresh keeps the last test's answers, and leaves out what that test found missing */
function withLastTest(models: ModelInfo[]): ModelInfo[] {
  const before = new Map(cachedModels().map((model) => [model.id, model]));
  if (currentService().id !== 'gemini' || ![...before.values()].some((model) => model.status)) return models;
  return models.flatMap((model) => (before.has(model.id) ? [{ ...model, status: before.get(model.id)?.status }] : []));
}
/** asks the service in use for its models; `probe` tests them, `key` tries a key that is not saved yet */
export async function checkService({ probe = false, key }: { probe?: boolean; key?: string } = {}): Promise<CheckResult> {
  const host = assistantHost();
  const service = currentService();
  const config = cfgOf();
  const place = cacheKey();
  const answer = await host.api.aiModels(config, { probe, only: [config.model, config.fallback].filter(Boolean), key })
    .catch((e: unknown): FedoAiModels => ({ ok: false, error: { kind: 'offline', message: String(e) } }));
  if (answer.ok === false) return { ok: false, kind: answer.error.kind, text: errorText(answer.error, null)[0] };
  if (cacheKey() !== place) return { ok: true, text: '' };
  const models = probe ? answer.models : withLastTest(answer.models);
  const first = models.find((model) => service.goodFirst.test(model.id)) ?? models[0];
  host.updateSettings({
    aiModelCache: { ...host.settings().aiModelCache, [place]: models },
    ...(probe && answer.probed ? { aiProbedAt: answer.probed } : {}),
    ...(!config.model && first ? { [service.mainModel]: first.id } : {}),
  });
  if (answer.noList) return { ok: true, text: tr('settings.ai.status.connectedNoList') };
  const live = models.filter((model) => model.status === 'ok' || model.status === 'minute').length;
  return { ok: true, text: live ? tr('settings.ai.status.connectedActive', { live: fa(live), total: fa(models.length) }) : tr('settings.ai.status.connectedModels', { count: fa(models.length) }) };
}

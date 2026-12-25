// Shapes used by the assistant (fedora.ts) and its settings.
import type { Settings, ToastKind, ToastOptions } from './types.js';

export interface Character {
  id: string;
  name?: string;
  face?: string;
  full?: string;
  /** the user's own uploaded character */
  own?: boolean;
}

export interface CharacterPatch {
  aiChar: string;
  aiName?: string;
  aiIconCustom?: string | null;
  [imageKey: string]: string | null | undefined;
}

/** the floating assistant card */
export interface Card {
  box: HTMLElement;
  place: () => void;
  view: unknown;
  onClose: (() => unknown) | null;
  close: () => void;
  /** the button that opened it, so a second click closes it */
  anchor?: Element | null;
}

/** where the assistant menu opens */
export interface MenuOptions {
  atButton?: boolean;
  pin?: { top: number; left: number; right: number } | null;
}

export interface AiMessage {
  role: 'user' | 'model';
  text: string;
}

export interface AnswerRequest {
  kind: string;
  level?: string;
  example?: boolean;
  question?: string;
  answer?: string;
  /** the answer above is not whole */
  cut?: boolean;
  system?: string;
  userText?: string;
  name?: string;
}

export interface JobResult {
  text: string;
  model?: string;
  fallback?: boolean;
  /** the answer is not whole: the model reached its length limit, or the service ended it early */
  cut?: 'limit' | 'closed';
}

/** a running request to the AI service */
export interface Job {
  promise: Promise<JobResult>;
  cancel: () => unknown;
}

/** a whole-document run whose suggestions are accepted one by one */
export interface Review {
  cmd: string;
  kind: string;
  hist: string | null;
  accepted: number;
  total: number;
  done: number;
  busy: boolean;
  /** every model is busy: the part is asked for again after a pause */
  waiting: boolean;
  /** the part that could not be done; null: none */
  failedAt: number | null;
  found: number;
  cancel: (() => void) | null;
  job?: Job;
  bar?: HTMLElement;
  /** what went wrong, with a button to go on */
  notice?: HTMLElement;
  paint?: () => void;
  maybeEnd?: () => void;
}

/** progress of a result written into a tab beside the source */
export interface OutputProgress {
  working: boolean;
  waiting?: boolean;
  total: number;
  done: number;
  err?: unknown;
  partial?: boolean;
  resume?: () => unknown;
}

/** how a model answered when it was last tested */
export type ModelStatus = 'ok' | 'minute' | 'busy' | 'day' | 'gone' | 'badkey';
export interface ModelInfo {
  id: string;
  status?: ModelStatus;
  free?: boolean;
}

export type PromptOutput = 'replace' | 'below' | 'tab';
export interface PromptExample {
  title: string;
  input: string;
  output: string;
}
export interface PromptFile {
  name: string;
  text: string;
}
/** a saved instruction; with examples or reference files it is a skill */
export interface Prompt {
  id: string;
  name: string;
  desc: string;
  icon: string;
  output: PromptOutput;
  /** shown in the toolbar over selected text */
  inBar: boolean;
  on: boolean;
  text: string;
  examples: PromptExample[];
  files: PromptFile[];
}

/** the settings, with those that exist only once the assistant has been used */
export type AiSettings = Omit<Settings, 'aiModelCache'> & {
  aiModelCache: Record<string, ModelInfo[]>;
  aiEnabled?: boolean;
  aiShowName?: boolean;
  aiChar?: string;
  aiCharName?: string;
  aiCharFace?: string | null;
  aiCharFull?: string | null;
  aiPrompts?: Prompt[];
  aiBuiltOff?: Record<string, boolean>;
  aiModel?: string;
  aiFallback?: string;
  aiClaudeModel?: string;
  aiClaudeFallback?: string;
  aiOpenaiModel?: string;
  aiOpenaiFallback?: string;
  aiCustomBaseUrl?: string;
  aiProbedAt?: number;
};
/** what the assistant's settings need from the app */
export interface AssistantHost {
  api: Window['api'];
  settings: () => AiSettings;
  updateSettings: (patch: Partial<AiSettings>) => void;
  toast: (text: string, kind: ToastKind, options?: ToastOptions) => unknown;
  refreshViews: () => void;
}

export interface PopElement extends HTMLElement {
  _cleanup?: () => void;
  _onClose?: () => void;
}

export interface MenuElement extends HTMLElement {
  _close?: () => void;
}

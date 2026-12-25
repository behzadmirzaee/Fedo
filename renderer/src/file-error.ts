// Turns what the system says about a file into something a person can act on.
const KNOWN = {
  EBUSY: 'fileError.inUse', EPERM: 'fileError.notAllowed', EACCES: 'fileError.notAllowed', EROFS: 'fileError.notAllowed',
  ENOSPC: 'fileError.noSpace', ENOENT: 'fileError.noFolder', ENAMETOOLONG: 'fileError.nameTooLong', ENOTTEXT: 'fileError.notText',
} as const;

export type FileErrorKey = (typeof KNOWN)[keyof typeof KNOWN];
/** Electron puts this in front of every error that comes from the main process */
const FROM_MAIN = /^Error invoking remote method '[^']*': (?:\w*Error: )?/;

/** the key of a sentence for the errors people meet, else the message itself */
export function fileError(error: unknown): { key: FileErrorKey } | { text: string } {
  const message = (error instanceof Error ? error.message : typeof error === 'string' ? error : '').replace(FROM_MAIN, '');
  const code = /^([A-Z]{4,}):/.exec(message)?.[1] ?? '';
  for (const [known, key] of Object.entries(KNOWN)) if (known === code) return { key };
  return { text: message };
}

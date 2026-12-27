// What a document in Telegram goes by where a file goes by its path: its versions, safe mode, the «recent» list.

const PREFIX = 'telegram:';

export const telegramAddress = (id: string): string => PREFIX + id;
/** the document's id in Telegram; undefined for the path of a file */
export const telegramIdIn = (address: string): string | undefined => (address.startsWith(PREFIX) ? address.slice(PREFIX.length) : undefined);

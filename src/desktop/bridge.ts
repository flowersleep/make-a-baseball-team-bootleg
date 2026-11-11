import type { SaveSummary } from '../save/store';

/** The only desktop capabilities exposed by the isolated Electron preload. */
export interface BaseballDesktopBridge {
  setLocale?(locale: 'ko' | 'en' | 'ja' | 'es'): void;
  save: {
    read(slot: string): Promise<string | null>;
    write(slot: string, text: string): Promise<void>;
    readParts?(slot: string): Promise<string | import('../../desktop/json-parts.mjs').JSONParts | null>;
    writeParts?(slot: string, parts: import('../../desktop/json-parts.mjs').JSONParts): Promise<void>;
    remove(slot: string): Promise<void>;
    list(): Promise<SaveSummary[]>;
    copy(from: string, to: string): Promise<void>;
  };
  lifecycle: {
    onCloseRequested(listener: (requestId: number) => void): () => void;
    finishClose(requestId: number, error: string | null): void;
    ready(): void;
  };
}

declare global {
  interface Window {
    baseballDesktop?: BaseballDesktopBridge;
  }
}

export const desktopBridge = (): BaseballDesktopBridge | undefined =>
  typeof window === 'undefined' ? undefined : window.baseballDesktop;

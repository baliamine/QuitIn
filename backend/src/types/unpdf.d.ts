declare module 'unpdf' {
  export function getDocumentProxy(data: Uint8Array): Promise<{ destroy?: () => Promise<void> }>;
  export function extractText(
    data: unknown,
    options: { mergePages: true },
  ): Promise<{ text: string | string[] }>;
}

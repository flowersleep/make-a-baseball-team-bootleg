/// <reference types="vite/client" />

declare module 'virtual:locale/*' { const decode: () => Promise<Record<string, string>>; export default decode; }

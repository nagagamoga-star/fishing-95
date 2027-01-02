/* just enough of Node for the voice scripts, without pulling in its full types */
declare module 'node:fs' { export function readFileSync(path: string, encoding: 'utf8'): string; export function writeFileSync(path: string, data: string): void; export function statSync(path: string): { size: number } }
declare const process: { env: Record<string, string | undefined> };

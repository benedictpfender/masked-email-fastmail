import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Architecture rule (CLAUDE.md): src/core must stay free of extension APIs so a PWA can reuse it.
const FORBIDDEN = [
  /\bbrowser\./,
  /\bchrome\./,
  /from ['"]wxt/,
  /from ['"]#imports['"]/,
  /from ['"]react/,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('src/core', () => {
  it.each(sourceFiles(import.meta.dirname))('%s has no browser, WXT or React imports', (file) => {
    const text = readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern);
  });
});

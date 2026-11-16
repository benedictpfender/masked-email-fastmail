import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// R94: the background event page must stay small and free of UI code. In particular it must not
// reach `tldts` (the public-suffix list, hundreds of kB) through core/site.ts, which only the
// popup needs. This walks the static value-import graph from the background entry point.

const ROOT = resolve(import.meta.dirname, '../..');
const ENTRY = join(ROOT, 'src/entrypoints/background.ts');
const FORBIDDEN_FILES = [join(ROOT, 'src/core/site.ts'), join(ROOT, 'src/ui') + '/'];
const FORBIDDEN_PACKAGES = [/^tldts(?:-|\/|$)/, /^react(?:-dom)?(?:\/|$)/, /^@radix-ui\//];

// Type-only imports are erased by the compiler, so they are not edges of the graph.
const STATEMENT =
  /(?:^|[\s;])(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;

function specifiers(file: string): string[] {
  const text = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  return [...text.matchAll(STATEMENT)].flatMap((m) => {
    const specifier = m[1] ?? m[2];
    return specifier === undefined ? [] : [specifier];
  });
}

function resolveRelative(from: string, specifier: string): string | null {
  const base = resolve(dirname(from), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ];
  return candidates.find((c) => /\.tsx?$/.test(c) && existsSync(c)) ?? null;
}

/** The first forbidden thing reachable from `entry`, as the chain of files that leads to it. */
function findViolation(entry: string): string[] | null {
  const seen = new Set<string>();
  const visit = (file: string, chain: string[]): string[] | null => {
    if (seen.has(file)) return null;
    seen.add(file);
    const here = [...chain, relative(ROOT, file)];
    if (chain.length > 0 && FORBIDDEN_FILES.some((f) => file.startsWith(f))) return here;
    for (const specifier of specifiers(file)) {
      if (specifier.startsWith('.')) {
        const target = resolveRelative(file, specifier);
        const found = target === null ? null : visit(target, here);
        if (found) return found;
      } else if (FORBIDDEN_PACKAGES.some((p) => p.test(specifier))) {
        return [...here, specifier];
      }
    }
    return null;
  };
  return visit(entry, []);
}

describe('the background import graph (R94)', () => {
  it('never reaches tldts, core/site.ts, React or src/ui', () => {
    const violation = findViolation(ENTRY);
    expect(violation === null ? '' : `reaches ${violation.join(' -> ')}`).toBe('');
  });

  it('actually walks the graph: it reaches the create service, a second-level import and the messages', () => {
    const seen = new Set<string>();
    const walk = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const specifier of specifiers(file)) {
        const target = specifier.startsWith('.') ? resolveRelative(file, specifier) : null;
        if (target !== null) walk(target);
      }
    };
    walk(ENTRY);
    const files = [...seen].map((f) => relative(ROOT, f));
    expect(files).toContain('src/core/create/service.ts');
    expect(files).toContain('src/core/icons/validate.ts');
    expect(files).toContain('src/shell/extension/messages.ts');
  });

  it('flags a forbidden import (the detector itself works)', () => {
    const fixture = join(ROOT, 'src/core/create/domain.ts');
    expect(findViolation(fixture)).toEqual(['src/core/create/domain.ts', 'src/core/site.ts']);
  });
});

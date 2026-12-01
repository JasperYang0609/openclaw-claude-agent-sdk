import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import { basename } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { PINNED_RUNTIME } from './sdk-preflight.js';

describe('installed SDK executable graph', () => {
  it('pins the actual root SDK bytes without requiring a platform-native package', () => {
    const entry = createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk');
    expect(basename(entry)).toBe('sdk.mjs');
    const bytes = readFileSync(entry);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(PINNED_RUNTIME.sdkSha256);
    // 0.3.328 ships a split /core export, but the root is a separate self-contained
    // bundle. If that changes, this guard must grow pins for its executable graph.
    const ast = ts.createSourceFile(entry, bytes.toString('utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const imports: string[] = [];
    const dynamic: string[] = [];
    function visit(node: ts.Node): void {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
        if (!ts.isStringLiteral(node.moduleSpecifier)) throw Error('Nonliteral module specifier');
        imports.push(node.moduleSpecifier.text);
      }
      if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
        const first = node.arguments[0];
        if (first && ts.isStringLiteral(first)) imports.push(first.text);
        else dynamic.push(node.getText(ast));
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.filter(specifier => !isBuiltin(specifier))).toEqual([]);
    expect(dynamic).toEqual([]);
  });
});

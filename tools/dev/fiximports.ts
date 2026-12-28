// Tidies imports after moving code between files with move.ts:
//  - removes imports of names a file declares itself
//  - turns type-only imports into normal ones where the name is used as a value (TypeScript error 1361)
//  - points inline `import('…').Name` types at the module that now declares Name
//  - merges several imports from one module into one
//
//   node test/out/fiximports.mjs <plan.json> [--dynamic]   (the same plan given to move.ts; --dynamic once, right
//   after the move, to repoint import('…') paths in code that changed folder)
import { Project, Node, ts, SyntaxKind } from 'ts-morph';
import { readFileSync } from 'fs';
import { relative, dirname, resolve } from 'path';

const plan: { from: string; to: string; names: string[] }[] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const movedTo = new Map<string, { from: string; to: string }>();
for (const s of plan) for (const n of s.names) movedTo.set(n, s);
const strip = (p: string) => p.replace(/\.ts$/, '');

for (const sf of project.getSourceFiles('src/**/*.ts')) {
  const own = new Set<string>();
  for (const st of sf.getStatements()) {
    if (Node.isVariableStatement(st)) st.getDeclarations().forEach(d => own.add(d.getName()));
    else if (
      (Node.isFunctionDeclaration(st) ||
        Node.isClassDeclaration(st) ||
        Node.isInterfaceDeclaration(st) ||
        Node.isTypeAliasDeclaration(st)) &&
      st.getName()
    )
      own.add(st.getName()!);
  }
  // 1. self-imports
  for (const imp of sf.getImportDeclarations()) {
    for (const ni of imp.getNamedImports()) if (own.has(ni.getAliasNode()?.getText() ?? ni.getName())) ni.remove();
    if (!imp.getNamedImports().length && !imp.getDefaultImport() && !imp.getNamespaceImport()) imp.remove();
  }
  // 3. inline import('…').Name
  sf.forEachDescendant(n => {
    if (!Node.isImportTypeNode(n)) return;
    const name = n.getQualifier()?.getText();
    const hit = name && movedTo.get(name);
    if (!hit) return;
    const spec = n.getArgument().getText().slice(1, -1);
    const target = strip(relative(dirname(sf.getFilePath()), project.getSourceFileOrThrow(hit.to).getFilePath()));
    const fromHere = strip(relative(dirname(sf.getFilePath()), project.getSourceFileOrThrow(hit.from).getFilePath()));
    if (spec === fromHere || spec === './' + fromHere)
      n.getArgument().replaceWithText(`'${target.startsWith('.') ? target : './' + target}'`);
  });
  // 4. merge imports from one module (value imports with value imports, type with type)
  const seen = new Map<string, any>();
  for (const imp of sf.getImportDeclarations()) {
    if (imp.getNamespaceImport() || imp.getDefaultImport()) continue;
    const key = imp.getModuleSpecifierValue() + (imp.isTypeOnly() ? '|type' : '');
    const first = seen.get(key);
    if (!first) {
      seen.set(key, imp);
      continue;
    }
    for (const ni of imp.getNamedImports())
      if (!first.getNamedImports().some((x: any) => x.getText() === ni.getText()))
        first.addNamedImport(ni.getStructure());
    imp.remove();
  }
}
// 5. dynamic import('…') calls and import('…') types in moved code: point them at the same module from the new folder
for (const step of process.argv.includes('--dynamic') ? plan : []) {
  const to = project.getSourceFileOrThrow(step.to),
    fromDir = dirname(project.getSourceFileOrThrow(step.from).getFilePath()),
    toDir = dirname(to.getFilePath());
  if (fromDir === toDir) continue;
  const fix = (lit: Node) => {
    const spec = lit.getText().slice(1, -1);
    if (!spec.startsWith('.')) return;
    const abs = resolve(fromDir, spec);
    let r = relative(toDir, abs);
    if (!r.startsWith('.')) r = './' + r;
    lit.replaceWithText(`'${r}'`);
  };
  to.forEachDescendant(n => {
    if (Node.isCallExpression(n) && n.getExpression().getKind() === SyntaxKind.ImportKeyword) fix(n.getArguments()[0]);
    if (Node.isImportTypeNode(n))
      fix(n.getArgument().getFirstDescendantByKind(SyntaxKind.StringLiteral) ?? n.getArgument());
  });
}
// 2. type-only imports used as values
for (let pass = 0; pass < 3; pass++) {
  const diags = project.getPreEmitDiagnostics().filter(d => d.getCode() === 1361);
  if (!diags.length) break;
  for (const d of diags) {
    const sf = d.getSourceFile()!;
    const name = sf.getDescendantAtPos(d.getStart()!)?.getText();
    for (const imp of sf.getImportDeclarations())
      for (const ni of imp.getNamedImports())
        if ((ni.getAliasNode()?.getText() ?? ni.getName()) === name) {
          if (imp.isTypeOnly()) {
            imp.setIsTypeOnly(false);
            for (const other of imp.getNamedImports())
              if (other !== ni && !other.isTypeOnly()) other.setIsTypeOnly(true);
          } else ni.setIsTypeOnly(false);
        }
  }
}
project.saveSync();
console.log('imports tidied');
void ts;

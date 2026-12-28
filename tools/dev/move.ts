// Moves top-level declarations from one file into another with the TypeScript compiler's own "Move to file"
// refactoring, so every import in the project is rewired. Used to split the large files.
//
//   node test/out/move.mjs <plan.json>
//
// plan.json: [{ "from": "src/shared/sim.ts", "to": "src/shared/sim/values.ts", "names": ["ratedV", "ratedW", ...] }]
// Each move takes the named top-level statements (functions, classes, consts, types, interfaces) together.
import { Project, ts, Node } from 'ts-morph';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';

const plan: { from: string; to: string; names: string[]; header?: string }[] = JSON.parse(
  readFileSync(process.argv[2], 'utf8'),
);
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const fmt: ts.FormatCodeSettings = {
  indentSize: 2,
  convertTabsToSpaces: true,
  semicolons: ts.SemicolonPreference.Insert,
};
const prefs: ts.UserPreferences = {
  quotePreference: 'single',
  importModuleSpecifierPreference: 'relative',
  allowTextChangesInNewFiles: true,
};

function declares(st: Node, name: string): boolean {
  if (Node.isVariableStatement(st)) return st.getDeclarations().some(d => d.getName() === name);
  if (
    Node.isFunctionDeclaration(st) ||
    Node.isClassDeclaration(st) ||
    Node.isInterfaceDeclaration(st) ||
    Node.isTypeAliasDeclaration(st) ||
    Node.isEnumDeclaration(st)
  )
    return st.getName() === name;
  return false;
}
/** Top-level statements that declare one of these names. */
function statementsFor(file: string, names: string[]) {
  const sf = project.getSourceFileOrThrow(file);
  const found = new Set<string>();
  const out = sf.getStatements().filter(st => {
    const declared: string[] = [];
    if (Node.isVariableStatement(st)) declared.push(...st.getDeclarations().map(d => d.getName()));
    else if (
      Node.isFunctionDeclaration(st) ||
      Node.isClassDeclaration(st) ||
      Node.isInterfaceDeclaration(st) ||
      Node.isTypeAliasDeclaration(st) ||
      Node.isEnumDeclaration(st)
    )
      declared.push(st.getName() ?? '');
    const hit = declared.filter(n => names.includes(n));
    hit.forEach(n => found.add(n));
    return hit.length > 0;
  });
  const missing = names.filter(n => !found.has(n));
  if (missing.length) throw new Error(`${file}: not found at top level: ${missing.join(', ')}`);
  return out;
}

for (const step of plan) {
  if (!existsSync(step.to)) {
    mkdirSync(dirname(step.to), { recursive: true });
    writeFileSync(step.to, (step.header ? step.header + '\n' : '') + 'export {};\n');
    project.addSourceFileAtPath(step.to);
  }
  // remember each statement by a name it declares: earlier moves can change its text (adding `export`)
  const firstNames = statementsFor(step.from, step.names).map(st => step.names.find(n => declares(st, n))!);
  const ls = project.getLanguageService().compilerObject;
  // move each statement in turn (the refactoring takes one contiguous range at a time)
  for (const name of firstNames) {
    const sf = project.getSourceFileOrThrow(step.from);
    const fresh = sf.getStatements().find(s => declares(s, name));
    if (!fresh) throw new Error('lost track of a statement');
    const range = { pos: fresh.getStart(true), end: fresh.getEnd() };
    const edits = ls.getEditsForRefactor(sf.getFilePath(), fmt, range, 'Move to file', 'Move to file', prefs, {
      targetFile: project.getSourceFileOrThrow(step.to).getFilePath(),
    });
    if (!edits) throw new Error(`${step.from}: could not move ${fresh.getText().slice(0, 60)}`);
    for (const change of edits.edits) {
      const target = project.getSourceFile(change.fileName) ?? project.createSourceFile(change.fileName, '');
      let text = target.getFullText();
      for (const tc of [...change.textChanges].sort((a, b) => b.span.start - a.span.start))
        text = text.slice(0, tc.span.start) + tc.newText + text.slice(tc.span.start + tc.span.length);
      target.replaceWithText(text);
    }
  }
  // drop the placeholder once the file has real content
  const to = project.getSourceFileOrThrow(step.to);
  for (const s of to.getStatements())
    if (Node.isExportDeclaration(s) && !s.getModuleSpecifier() && !s.getNamedExports().length) s.remove();
  console.log(`${step.from} -> ${step.to}: ${step.names.length} names`);
}
project.saveSync();

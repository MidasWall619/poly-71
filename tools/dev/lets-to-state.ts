// Gathers a module's top-level `let` variables into one exported state object, rewriting every reference, so the
// module's functions can then be split across files that all import the state.
//
//   node test/out/lets-to-state.mjs <file.ts> <stateFile.ts> <objectName> "<doc>"
import { Project, Node, SyntaxKind, VariableDeclarationKind, ts } from 'ts-morph';
import { relative, dirname } from 'path';

const [file, stateFile, name, doc] = process.argv.slice(2);
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const sf = project.getSourceFileOrThrow(file);
const rel = (from: string, to: string) => {
  const r = relative(dirname(from), to).replace(/\.ts$/, '');
  return r.startsWith('.') ? r : './' + r;
};

const fields: { name: string; type: string; init: string; comment: string }[] = [];
const lets = sf.getVariableStatements().filter(s => s.getDeclarationKind() === VariableDeclarationKind.Let);
for (const st of lets) {
  const comment = st
    .getLeadingCommentRanges()
    .map(c => c.getText())
    .join('\n');
  for (const d of st.getDeclarations()) {
    const t =
      d.getTypeNode()?.getText() ?? d.getType().getBaseTypeOfLiteralType().getText(d, ts.TypeFormatFlags.NoTruncation);
    fields.push({ name: d.getName(), type: t, init: d.getInitializer()?.getText() ?? 'undefined', comment });
  }
}
// rewrite references
const names = new Set(fields.map(f => f.name));
const edits: { s: number; e: number; t: string }[] = [];
for (const f of fields) {
  const decl = sf.getVariableDeclarationOrThrow(f.name);
  for (const ref of decl.getNameNode().asKindOrThrow(SyntaxKind.Identifier).findReferencesAsNodes()) {
    if (ref.getSourceFile() !== sf || ref === decl.getNameNode()) continue;
    const parent = ref.getParent();
    if (Node.isShorthandPropertyAssignment(parent))
      edits.push({ s: parent.getStart(), e: parent.getEnd(), t: `${f.name}: ${name}.${f.name}` });
    else edits.push({ s: ref.getStart(), e: ref.getEnd(), t: `${name}.${f.name}` });
  }
}
let text = sf.getFullText();
for (const e of edits.sort((a, b) => b.s - a.s)) text = text.slice(0, e.s) + e.t + text.slice(e.e);
sf.replaceWithText(text);
// remove the let statements (re-found after the rewrite)
for (const st of sf
  .getVariableStatements()
  .filter(
    s =>
      s.getDeclarationKind() === VariableDeclarationKind.Let && s.getDeclarations().every(d => names.has(d.getName())),
  ))
  st.remove();
// the state module
const body = fields
  .map(f => `${f.comment ? '  ' + f.comment.replace(/\n/g, '\n  ') + '\n' : ''}  ${f.name}: ${f.init} as ${f.type},`)
  .join('\n');
project.createSourceFile(stateFile, `${doc}\n\nexport const ${name} = {\n${body}\n};\n`, { overwrite: true });
project.getSourceFileOrThrow(stateFile).fixMissingImports();
sf.addImportDeclaration({ moduleSpecifier: rel(file, stateFile), namedImports: [name] });
project.saveSync();
console.log(`${fields.length} variables gathered into ${name} (${stateFile})`);

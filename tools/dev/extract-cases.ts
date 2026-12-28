// Turns the cases of a big `switch` inside a function or method into separate functions in their own files, each
// given a typed context object holding the locals the cases share. Used to split the simulator's part stamping and
// the 3D part builder. Behaviour is unchanged: `break` out of the switch and `continue` of the enclosing loop become
// `return`, and `this` becomes `host`.
//
//   node test/out/extract-cases.mjs <job.json>
//
// job.json: {
//   "file": "src/shared/sim.ts", "class": "Sim", "method": "build"   (or "function": "geometry"),
//   "switchOn": "p.kind",                    the switch expression to split
//   "context": "PartStamp", "contextFile": "src/shared/sim/stamps/context.ts", "contextDoc": "…",
//   "fnPrefix": "stamp", "returnType": "void",
//   "registry": "STAMPS", "registryFile": "src/shared/sim/stamps/index.ts", "registryDoc": "…",
//   "groups": [{ "file": "src/shared/sim/stamps/passive.ts", "doc": "…", "kinds": ["res", "lamp"] }],
//   "hostType": "Sim", "hostImport": "../../sim"
// }
import { Project, Node, SyntaxKind, ts, type SwitchStatement, type CaseClause } from 'ts-morph';
import { readFileSync, mkdirSync } from 'fs';
import { dirname, relative } from 'path';

const job = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const sf = project.getSourceFileOrThrow(job.file);
const owner = job.class
  ? sf.getClassOrThrow(job.class).getMethodOrThrow(job.method)
  : (sf.getFunction(job.function) ?? sf.getVariableDeclarationOrThrow(job.function).getInitializerOrThrow());
const sw = owner
  .getDescendantsOfKind(SyntaxKind.SwitchStatement)
  .find(s => s.getExpression().getText() === job.switchOn) as SwitchStatement;
if (!sw) throw new Error('switch not found');
const pos = sw.getStart();

// ---- 1. the locals visible at the switch: everything declared in the owner before it, outside the switch
const locals = new Map<string, string>(); // name -> type text
const checker = project.getTypeChecker();
owner.forEachDescendant((n, t) => {
  if (n === sw) return t.skip();
  if (Node.isVariableDeclaration(n) && n.getStart() < pos) {
    // only declarations whose scope contains the switch
    const block = n.getFirstAncestor(
      a =>
        Node.isBlock(a) ||
        Node.isSourceFile(a) ||
        Node.isForOfStatement(a) ||
        Node.isForStatement(a) ||
        Node.isForInStatement(a) ||
        Node.isArrowFunction(a) ||
        Node.isCatchClause(a),
    );
    if (block && block.getStart() <= pos && block.getEnd() >= sw.getEnd()) {
      const nameNode = n.getNameNode();
      const names = Node.isIdentifier(nameNode) ? [nameNode] : nameNode.getDescendantsOfKind(SyntaxKind.Identifier);
      for (const id of names)
        locals.set(id.getText(), checker.getTypeAtLocation(id).getText(undefined, ts.TypeFormatFlags.NoTruncation));
    }
  }
  if (Node.isParameterDeclaration(n) && n.getParentIfKind(SyntaxKind.MethodDeclaration) === owner)
    locals.set(n.getName(), n.getType().getText(undefined, ts.TypeFormatFlags.NoTruncation));
  if (Node.isForOfStatement(n) && n.getStart() < pos && n.getEnd() > sw.getEnd()) {
    const init = n.getInitializer();
    for (const id of init.getDescendantsOfKind(SyntaxKind.Identifier))
      locals.set(id.getText(), checker.getTypeAtLocation(id).getText(undefined, ts.TypeFormatFlags.NoTruncation));
  }
});
// lets that the cases assign to can't be passed by value
const clauses = sw.getCaseBlock().getClauses();
for (const c of clauses)
  c.forEachDescendant(n => {
    if (Node.isBinaryExpression(n) && n.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
      const left = n.getLeft();
      const decl = Node.isIdentifier(left) ? left.getSymbol()?.getDeclarations()?.[0] : undefined;
      if (decl && locals.has(left.getText()) && !(decl.getStart() > c.getStart() && decl.getEnd() < c.getEnd()))
        throw new Error(`a case assigns to the shared local ${left.getText()}; refactor that first`);
    }
  });

// ---- 2. each case group's body
type Group = { kinds: string[]; clause: CaseClause; name: string };
const groups: Group[] = [];
let pending: string[] = [];
for (const c of clauses) {
  if (Node.isDefaultClause(c)) continue;
  pending.push((c as CaseClause).getExpression().getText().replace(/['"]/g, ''));
  if (!c.getStatements().length) continue;
  const kinds = pending;
  pending = [];
  const pascal = kinds[0].replace(/(^|[-_])(\w)/g, (_, __, ch) => ch.toUpperCase());
  groups.push({ kinds, clause: c as CaseClause, name: job.fnPrefix + pascal });
}
const defaultClause = clauses.find(c => Node.isDefaultClause(c));
if (defaultClause && defaultClause.getStatements().some(s => !Node.isBreakStatement(s)))
  throw new Error('the default case does real work; handle it by hand');

const loop = sw.getFirstAncestor(
  a =>
    Node.isForOfStatement(a) ||
    Node.isForStatement(a) ||
    Node.isForInStatement(a) ||
    Node.isWhileStatement(a) ||
    Node.isDoStatement(a),
);
function bodyText(c: CaseClause): { text: string; uses: string[] } {
  const stmts = c.getStatements();
  const inner = stmts.length === 1 && Node.isBlock(stmts[0]) ? stmts[0].getStatements() : stmts;
  const edits: { start: number; end: number; text: string }[] = [];
  const visit = (n: Node) => {
    if (Node.isFunctionDeclaration(n) || Node.isFunctionExpression(n)) {
      // `this` keeps its own meaning inside nested function expressions; arrow functions share it
    }
    if (Node.isBreakStatement(n) && !n.getLabel()) {
      const target = n.getFirstAncestor(a => Node.isSwitchStatement(a) || Node.isIterationStatement(a));
      if (target === sw) edits.push({ start: n.getStart(), end: n.getEnd(), text: 'return;' });
    }
    if (Node.isContinueStatement(n) && !n.getLabel()) {
      const target = n.getFirstAncestor(a => Node.isIterationStatement(a));
      if (target === loop) edits.push({ start: n.getStart(), end: n.getEnd(), text: 'return;' });
    }
    if (n.getKind() === SyntaxKind.ThisKeyword) {
      const fnScope = n.getFirstAncestor(
        a => Node.isFunctionDeclaration(a) || Node.isFunctionExpression(a) || Node.isMethodDeclaration(a),
      );
      if (fnScope === owner) edits.push({ start: n.getStart(), end: n.getEnd(), text: 'host' });
    }
  };
  for (const st of inner) {
    visit(st);
    st.forEachDescendant(n => visit(n));
  }
  const base = inner.length ? inner[0].getFullStart() : c.getEnd();
  let text = inner.map(s => s.getFullText()).join('');
  for (const e of edits.sort((a, b) => b.start - a.start))
    text = text.slice(0, e.start - base) + e.text + text.slice(e.end - base);
  // which shared locals the body reads (identifiers that resolve to the locals, not property names)
  const uses = new Set<string>();
  for (const st of inner)
    for (const id of st.getDescendantsOfKind(SyntaxKind.Identifier)) {
      const name = id.getText();
      if (!locals.has(name)) continue;
      const parent = id.getParent();
      if (Node.isPropertyAccessExpression(parent) && parent.getNameNode() === id) continue;
      if (Node.isPropertyAssignment(parent) && parent.getNameNode() === id) continue;
      const decl = id.getSymbol()?.getDeclarations()?.[0];
      if (decl && decl.getStart() > c.getStart() && decl.getEnd() < c.getEnd()) continue; // declared inside the case
      uses.add(name);
    }
  for (const st of inner)
    for (const sp of st.getDescendantsOfKind(SyntaxKind.ShorthandPropertyAssignment))
      if (locals.has(sp.getName())) uses.add(sp.getName());
  return { text, uses: [...uses].sort() };
}

// ---- 3. the context type
const ctxNames = [...locals.keys()].sort();
const rel = (from: string, to: string) => {
  const r = relative(dirname(from), to).replace(/\.ts$/, '');
  return r.startsWith('.') ? r : './' + r;
};
mkdirSync(dirname(job.contextFile), { recursive: true });
const ctxFile = project.createSourceFile(
  job.contextFile,
  `${job.contextDoc}\nimport type { ${job.hostType} } from '${rel(job.contextFile, job.hostFile ?? job.file)}';\n\n` +
    `/** The locals of ${job.class ? job.class + '.' + job.method : job.function} that every case needs, passed by value. */\n` +
    `export interface ${job.context} {\n  /** The object doing the work (what \`this\` was). */\n  host: ${job.hostType};\n` +
    ctxNames
      .map(
        n =>
          `  ${n}: ${locals.get(n)!.replace(/import\("([^"]+)"\)/g, (_, p) => `import('${rel(job.contextFile, p + '.ts')}')`)};`,
      )
      .join('\n') +
    '\n}\n',
  { overwrite: true },
);

// ---- 4. the group files and the registry
const fileOf = new Map<string, { doc: string; fns: string[] }>();
for (const g of job.groups) fileOf.set(g.file, { doc: g.doc, fns: [] });
const where = new Map<string, string>();
for (const g of groups) {
  const target = job.groups.find((x: any) => g.kinds.some(k => x.kinds.includes(k)));
  if (!target) throw new Error(`no group for ${g.kinds.join(', ')}`);
  const { text, uses } = bodyText(g.clause);
  const names = [...uses, ...(text.includes('host') ? ['host'] : [])].filter((v, i, a) => a.indexOf(v) === i);
  fileOf
    .get(target.file)!
    .fns.push(
      `/** ${g.kinds.map(k => `'${k}'`).join(', ')} */\nexport function ${g.name}(x: ${job.context}): ${job.returnType} {\n  const { ${names.join(', ')} } = x;\n${text}\n}\n`,
    );
  where.set(g.name, target.file);
}
for (const [file, { doc, fns }] of fileOf)
  project.createSourceFile(
    file,
    `${doc}\nimport type { ${job.context} } from '${rel(file, job.contextFile)}';\n\n${fns.join('\n')}`,
    { overwrite: true },
  );
const regLines = groups.map(g => g.kinds.map(k => `  '${k}': ${g.name},`).join('\n')).join('\n');
const imports = [...new Set(where.values())].map(
  f =>
    `import { ${groups
      .filter(g => where.get(g.name) === f)
      .map(g => g.name)
      .join(', ')} } from '${rel(job.registryFile, f)}';`,
);
project.createSourceFile(
  job.registryFile,
  `${job.registryDoc}\nimport type { ${job.context} } from '${rel(job.registryFile, job.contextFile)}';\n${imports.join('\n')}\n\n` +
    `/** Each kind's function, by kind. */\nexport const ${job.registry}: Record<string, (x: ${job.context}) => ${job.returnType}> = {\n${regLines}\n};\n`,
  { overwrite: true },
);

// ---- 5. the switch becomes a lookup
const ctxObj = `{ host: this, ${ctxNames.join(', ')} }`;
const call =
  job.returnType === 'void'
    ? `${job.registry}[${job.switchOn}]?.(${ctxObj} as ${job.context});`
    : `return ${job.registry}[${job.switchOn}]?.(${ctxObj} as ${job.context}) ${job.fallback ?? ''};`;
sw.replaceWithText(call);
sf.addImportDeclaration({ moduleSpecifier: rel(job.file, job.registryFile), namedImports: [job.registry] });
sf.addImportDeclaration({
  moduleSpecifier: rel(job.file, job.contextFile),
  namedImports: [job.context],
  isTypeOnly: true,
});
for (const f of [job.contextFile, ...fileOf.keys()]) project.getSourceFileOrThrow(f).fixMissingImports();
if (job.class) {
  const cls = sf.getClassOrThrow(job.class);
  const used = new Set<string>();
  for (const f of fileOf.keys())
    for (const pa of project.getSourceFileOrThrow(f).getDescendantsOfKind(SyntaxKind.PropertyAccessExpression))
      if (pa.getExpression().getText() === 'host') used.add(pa.getName());
  for (const m of [...cls.getProperties(), ...cls.getMethods()])
    if (used.has(m.getName()) && m.hasModifier(SyntaxKind.PrivateKeyword)) {
      m.toggleModifier('private', false);
      m.addJsDoc?.({
        description: `Used by the ${job.fnPrefix} functions in ${relative(dirname(job.file), dirname(job.registryFile))}.`,
      });
    }
  const ctor = cls.getConstructors()[0];
  for (const p of ctor?.getParameters() ?? [])
    if (used.has(p.getName()) && p.hasModifier(SyntaxKind.PrivateKeyword)) p.toggleModifier('private', false);
}
project.saveSync();
console.log(`${groups.length} cases moved into ${fileOf.size} files`);

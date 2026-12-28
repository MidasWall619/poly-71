// Like extract-cases.ts, for an `if (…) {…} else if (…) {…}` chain: each branch's body becomes a function in a group
// file, and the chain stays in place with each condition calling its function, so the order of the tests (which
// matters when conditions overlap) is untouched. Assignments to shared locals listed in "setters" become calls.
//
//   node test/out/extract-ifchain.mjs <job.json>
// job.json: { "file", "function", "start": "k === 'res'", "context", "contextFile", "contextDoc",
//             "setters": { "tube": "setTube" }, "groups": [{ "file", "doc", "branches": { "k === 'res'": "buildResistor" } }] }
import { Project, Node, SyntaxKind, ts, type IfStatement, type Block } from 'ts-morph';
import { readFileSync, mkdirSync } from 'fs';
import { dirname, relative } from 'path';

const job = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const sf = project.getSourceFileOrThrow(job.file);
const owner = sf.getFunctionOrThrow(job.function);
const first = owner
  .getDescendantsOfKind(SyntaxKind.IfStatement)
  .find(s => s.getExpression().getText() === job.start && !Node.isIfStatement(s.getParent())) as IfStatement;
if (!first) throw new Error('chain not found');
const pos = first.getStart();
const rel = (from: string, to: string) => {
  const r = relative(dirname(from), to).replace(/\.ts$/, '');
  return r.startsWith('.') ? r : './' + r;
};

// ---- the locals in scope at the chain
const locals = new Map<string, string>();
const checker = project.getTypeChecker();
const typeText = (n: Node) => checker.getTypeAtLocation(n).getText(undefined, ts.TypeFormatFlags.NoTruncation);
for (const prm of owner.getParameters()) locals.set(prm.getName(), typeText(prm.getNameNode()));
owner.forEachDescendant((n, t) => {
  if (n === first) return t.skip();
  if (Node.isVariableDeclaration(n) && n.getStart() < pos) {
    const scope = n.getFirstAncestor(
      a =>
        Node.isBlock(a) ||
        Node.isForOfStatement(a) ||
        Node.isForStatement(a) ||
        Node.isArrowFunction(a) ||
        Node.isFunctionDeclaration(a),
    );
    if (scope === owner || scope === owner.getBody())
      for (const id of n
        .getNameNode()
        .getDescendantsOfKind(SyntaxKind.Identifier)
        .concat(Node.isIdentifier(n.getNameNode()) ? [n.getNameNode() as any] : []))
        locals.set(id.getText(), typeText(id));
  }
});

// ---- the branches
const branches: { cond: string; block: Block }[] = [];
let cur: IfStatement | undefined = first;
while (cur) {
  branches.push({ cond: cur.getExpression().getText(), block: cur.getThenStatement() as Block });
  const els = cur.getElseStatement();
  if (els && Node.isIfStatement(els)) cur = els;
  else {
    if (els) throw new Error('the chain ends in a plain else; handle it by hand');
    cur = undefined;
  }
}
const names: Record<string, { name: string; file: string }> = {};
for (const g of job.groups)
  for (const [cond, name] of Object.entries(g.branches as Record<string, string>)) names[cond] = { name, file: g.file };
for (const b of branches) if (!names[b.cond]) throw new Error(`no name for branch: ${b.cond}`);

const setters: Record<string, string> = job.setters ?? {};
function bodyOf(block: Block) {
  const stmts = block.getStatements();
  const edits: { s: number; e: number; t: string }[] = [];
  const uses = new Set<string>();
  const visit = (n: Node) => {
    if (
      Node.isReturnStatement(n) &&
      n.getFirstAncestor(a => Node.isFunctionLikeDeclaration(a) || Node.isArrowFunction(a)) === owner
    )
      throw new Error('a branch returns from the function; handle it by hand');
    if (
      Node.isBinaryExpression(n) &&
      n.getOperatorToken().getKind() === SyntaxKind.EqualsToken &&
      Node.isIdentifier(n.getLeft())
    ) {
      const name = n.getLeft().getText();
      const decl = n.getLeft().getSymbol()?.getDeclarations()?.[0];
      const inside = decl && decl.getStart() > block.getStart() && decl.getEnd() < block.getEnd();
      if (!inside && locals.has(name)) {
        if (!setters[name]) throw new Error(`a branch assigns to the shared local ${name}; add it to "setters"`);
        edits.push({ s: n.getStart(), e: n.getEnd(), t: `${setters[name]}(${n.getRight().getText()})` });
        uses.add(setters[name]);
      }
    }
    if (Node.isIdentifier(n) && locals.has(n.getText())) {
      const parent = n.getParent();
      if (Node.isPropertyAccessExpression(parent) && parent.getNameNode() === n) return;
      if (Node.isPropertyAssignment(parent) && parent.getNameNode() === n) return;
      const decl = n.getSymbol()?.getDeclarations()?.[0];
      if (decl && decl.getStart() > block.getStart() && decl.getEnd() < block.getEnd()) return;
      if (Node.isBinaryExpression(parent) && parent.getLeft() === n && setters[n.getText()]) return;
      uses.add(n.getText());
    }
    if (Node.isShorthandPropertyAssignment(n) && locals.has(n.getName())) uses.add(n.getName());
  };
  for (const st of stmts) {
    visit(st);
    st.forEachDescendant(n => visit(n));
  }
  const base = stmts.length ? stmts[0].getFullStart() : block.getEnd();
  let text = stmts.map(s => s.getFullText()).join('');
  for (const e of edits.sort((a, b) => b.s - a.s)) text = text.slice(0, e.s - base) + e.t + text.slice(e.e - base);
  return { text, uses: [...uses].sort() };
}

// ---- write the group files
const byFile = new Map<string, string[]>();
for (const b of branches) {
  const { name, file } = names[b.cond];
  const { text, uses } = bodyOf(b.block);
  const list = byFile.get(file) ?? [];
  list.push(
    `/** Built when ${b.cond}. */\nexport function ${name}(x: ${job.context}): void {\n  const { ${uses.join(', ')} } = x;\n${text}\n}\n`,
  );
  byFile.set(file, list);
}
for (const g of job.groups) {
  mkdirSync(dirname(g.file), { recursive: true });
  project.createSourceFile(
    g.file,
    `${g.doc}\nimport type { ${job.context} } from '${rel(g.file, job.contextFile)}';\n\n${(byFile.get(g.file) ?? []).join('\n')}`,
    { overwrite: true },
  );
}
// ---- the context type: every local any branch uses, plus the setters
const used = new Set<string>();
for (const b of branches) bodyOf(b.block).uses.forEach(u => used.add(u));
const ctxMembers = [...used].filter(u => locals.has(u)).sort();
const setterMembers = Object.entries(setters).filter(([, s]) => used.has(s));
const fixPaths = (t: string) =>
  t.replace(/import\("([^"]+)"\)/g, (_, p) => `import('${rel(job.contextFile, p + '.ts')}')`);
project.createSourceFile(
  job.contextFile,
  `${job.contextDoc}\n\n/** What ${job.function}() hands each part's builder. */\nexport interface ${job.context} {\n` +
    ctxMembers.map(n => `  ${n}: ${fixPaths(locals.get(n)!)};`).join('\n') +
    '\n' +
    setterMembers
      .map(
        ([local, s]) =>
          `  /** Sets ${job.function}()'s ${local}. */\n  ${s}: (value: ${fixPaths(locals.get(local)!).replace(/ \| undefined$/, '')}) => void;`,
      )
      .join('\n') +
    '\n}\n',
  { overwrite: true },
);
// ---- the chain calls the builders
const ctxObj = `{ ${[...ctxMembers, ...setterMembers.map(([l, s]) => `${s}: (value) => (${l} = value)`)].join(', ')} }`;
const chain = branches
  .map((b, i) => `${i ? 'else ' : ''}if (${b.cond}) ${names[b.cond].name}(partBuild);`)
  .join('\n  ');
first.replaceWithText(`const partBuild: ${job.context} = ${ctxObj};\n  ${chain}`);
sf.addImportDeclaration({
  moduleSpecifier: rel(job.file, job.contextFile),
  namedImports: [job.context],
  isTypeOnly: true,
});
for (const g of job.groups)
  sf.addImportDeclaration({
    moduleSpecifier: rel(job.file, g.file),
    namedImports: Object.values(g.branches as Record<string, string>),
  });
for (const f of [job.contextFile, ...job.groups.map((g: any) => g.file)])
  project.getSourceFileOrThrow(f).fixMissingImports();
project.saveSync();
console.log(`${branches.length} branches moved into ${job.groups.length} files`);

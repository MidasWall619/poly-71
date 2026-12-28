// Moves methods out of a class into functions in another file, taking the instance as their first argument
// (`host`). Public methods stay on the class as one-line calls, so nothing outside changes; private ones move
// entirely. Members the moved code uses lose `private`.
//
//   node test/out/methods-out.mjs <job.json>
// job.json: { "file": "src/shared/sim.ts", "class": "Sim", "to": "src/shared/sim/spice.ts", "doc": "// …",
//             "methods": ["spice", "subckt"] }
import { Project, SyntaxKind, Node } from 'ts-morph';
import { readFileSync, existsSync } from 'fs';
import { relative, dirname } from 'path';

const job = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const sf = project.getSourceFileOrThrow(job.file);
const cls = sf.getClassOrThrow(job.class);
const moving = new Set<string>(job.methods);
const rel = (from: string, to: string) => {
  const r = relative(dirname(from), to).replace(/\.ts$/, '');
  return r.startsWith('.') ? r : './' + r;
};

const out: string[] = [];
const usedMembers = new Set<string>();
for (const name of job.methods) {
  const m = cls.getMethodOrThrow(name);
  const body = m.getBodyOrThrow();
  const edits: { s: number; e: number; t: string }[] = [];
  body.forEachDescendant(n => {
    if (n.getKind() !== SyntaxKind.ThisKeyword) return;
    const scope = n.getFirstAncestor(
      a => Node.isFunctionDeclaration(a) || Node.isFunctionExpression(a) || Node.isMethodDeclaration(a),
    );
    if (scope !== m) return;
    const pa = n.getParentIfKind(SyntaxKind.PropertyAccessExpression);
    const member = pa?.getName();
    const call = pa?.getParentIfKind(SyntaxKind.CallExpression);
    if (member && moving.has(member) && call && call.getExpression() === pa) {
      // this.other(args) -> other(host, args)
      const args = call.getArguments();
      edits.push({
        s: call.getStart(),
        e: call.getEnd(),
        t: `${member}(host${args.length ? ', ' + args.map(a => a.getText()).join(', ') : ''})`,
      });
    } else {
      if (member) usedMembers.add(member);
      edits.push({ s: n.getStart(), e: n.getEnd(), t: 'host' });
    }
  });
  // drop edits nested inside a call we rewrote whole (its arguments were copied as text, so rewrite them too)
  let text = body.getText();
  const base = body.getStart();
  const sorted = edits.sort((a, b) => b.s - a.s);
  const applied: typeof edits = [];
  for (const e of sorted) {
    if (applied.some(x => x.s <= e.s && e.e <= x.e)) continue;
    applied.push(e);
  }
  // nested `this` inside rewritten calls: rewrite inside the replacement text as well
  for (const e of applied.sort((a, b) => b.s - a.s)) {
    const t = e.t.replace(/\bthis\./g, 'host.');
    text = text.slice(0, e.s - base) + t + text.slice(e.e - base);
  }
  const params = m.getParameters().map(p => p.getText());
  const ret = m.getReturnTypeNode()?.getText();
  const docs = m
    .getJsDocs()
    .map(d => d.getText())
    .join('\n');
  const typeParams = m.getTypeParameters().map(t => t.getText());
  out.push(
    `${docs ? docs + '\n' : ''}export function ${name}${typeParams.length ? `<${typeParams.join(', ')}>` : ''}(${['host: ' + job.class, ...params].join(', ')})${ret ? ': ' + ret : ''} ${text}\n`,
  );
  if (m.hasModifier(SyntaxKind.PrivateKeyword)) m.remove();
  else {
    const args = m.getParameters().map(p => (p.isRestParameter() ? '...' : '') + p.getName());
    m.setBodyText(`return ${name}(${['this', ...args].join(', ')});`);
  }
}
const target = existsSync(job.to) ? project.getSourceFileOrThrow(job.to) : project.createSourceFile(job.to, '');
target.replaceWithText(
  `${job.doc}\nimport type { ${job.class} } from '${rel(job.to, job.file)}';\n\n` + out.join('\n'),
);
target.fixMissingImports();
// members the moved code reads must be reachable
for (const mem of [...cls.getProperties(), ...cls.getMethods()])
  if (usedMembers.has(mem.getName()) && mem.hasModifier(SyntaxKind.PrivateKeyword))
    mem.toggleModifier('private', false);
for (const p of cls.getConstructors()[0]?.getParameters() ?? [])
  if (usedMembers.has(p.getName()) && p.hasModifier(SyntaxKind.PrivateKeyword))
    p.replaceWithText(p.getText().replace(/^private /, 'readonly '));
const stillUsed = job.methods.filter((n: string) => cls.getMethod(n));
if (stillUsed.length) sf.addImportDeclaration({ moduleSpecifier: rel(job.file, job.to), namedImports: stillUsed });
project.saveSync();
console.log(`${job.methods.length} methods moved to ${job.to}; members made reachable: ${[...usedMembers].join(', ')}`);

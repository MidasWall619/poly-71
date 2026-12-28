// Renames class members, interfaces and type aliases across the project with the compiler, so every use moves.
//   node test/out/rename-members.mjs <renames.json>
// renames.json: [{ "file": "src/shared/sim.ts", "class": "Sim", "member": "R", "to": "resistors" },
//                { "file": "src/shared/sim/elements.ts", "type": "R", "to": "Resistor" }]
import { Project, SyntaxKind } from 'ts-morph';
import { readFileSync } from 'fs';

const list: {
  file: string;
  class?: string;
  member?: string;
  type?: string;
  fn?: string;
  local?: string;
  to: string;
}[] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const keep = { usePrefixAndSuffixText: true };
for (const r of list) {
  const sf = project.getSourceFileOrThrow(r.file);
  if (r.class && r.member) {
    const cls = sf.getClassOrThrow(r.class);
    const m =
      cls.getProperty(r.member) ??
      cls.getMethod(r.member) ??
      cls.getConstructors()[0]?.getParameter(r.member) ??
      cls.getGetAccessor(r.member);
    if (!m) throw new Error(`${r.class}.${r.member} not found`);
    m.getFirstChildByKindOrThrow(SyntaxKind.Identifier).rename(r.to, keep);
  } else if (r.type) {
    const t = sf.getInterface(r.type) ?? sf.getTypeAlias(r.type) ?? sf.getClass(r.type);
    if (!t) throw new Error(`type ${r.type} not found in ${r.file}`);
    t.getNameNode()!.rename(r.to, keep);
  } else if (r.fn) {
    const f = sf.getFunction(r.fn) ?? sf.getVariableDeclaration(r.fn);
    if (!f) throw new Error(`${r.fn} not found in ${r.file}`);
    f.getNameNode()!.asKindOrThrow(SyntaxKind.Identifier).rename(r.to, keep);
  }
  console.log(`${r.file}: ${r.class ? r.class + '.' + r.member : (r.type ?? r.fn)} -> ${r.to}`);
}
project.saveSync();

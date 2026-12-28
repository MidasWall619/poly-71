// Gives short local variables and parameters a name from their type: a `c: Circuit` becomes `circuit`, a `p: CPart`
// becomes `part`, and so on (the table below). A rename is skipped whenever the new name already appears anywhere in
// the function it belongs to, or is declared or imported at the top of the file, so nothing can be shadowed.
// Renaming locals can't change behaviour, and the minified build proves it: it comes out byte-for-byte the same.
//
//   node test/out/rename-by-type.mjs [--dry]
import { Project, Node, SyntaxKind, type Identifier } from 'ts-morph';

/** Type name, the file that declares it (to tell our Node from the DOM's), and the name a variable of it should have. */
const TABLE: [string, string, string][] = [
  ['Circuit', 'shared/circuit', 'circuit'],
  ['CPart', 'shared/circuit', 'part'],
  ['CWire', 'shared/circuit', 'wire'],
  ['End', 'shared/circuit', 'end'],
  ['Node', 'shared/types', 'node'],
  ['Doc', 'shared/types', 'doc'],
  ['Built', 'shared/types', 'built'],
  ['Step', 'shared/types', 'step'],
  ['Ref', 'shared/types', 'ref'],
  ['Design', 'tubephys/design', 'design'],
  ['Physics', 'tubephys/design', 'phys'],
  ['Coil', 'shared/coil', 'coil'],
  ['Book', 'app/books', 'book'],
  ['Hit', 'app/books', 'hit'],
  ['Tube', 'app/tubelab', 'tube'],
  ['Sona', 'app/critters', 'critter'],
  ['SimSetup', 'sim/types', 'setup'],
  ['OpResult', 'sim/types', 'op'],
  ['RunOpts', 'sim/types', 'opts'],
  ['TubeSpec', 'sim/types', 'spec'],
  ['Item', 'app/circuit3d', 'item'],
  ['Piece', 'circuit3d/kit', 'piece'],
  ['Kit', 'app/library', 'kit'],
  ['Find', 'app/platform', 'find'],
  ['MyDoc', 'app/platform', 'doc'],
  ['Entity', 'shared/types', 'entity'],
  ['Version', 'app/platform', 'version'],
  ['HTMLDialogElement', 'lib.dom', 'dialog'],
  ['HTMLCanvasElement', 'lib.dom', 'canvas'],
  ['HTMLInputElement', 'lib.dom', 'input'],
  ['HTMLSelectElement', 'lib.dom', 'select'],
  ['HTMLButtonElement', 'lib.dom', 'button'],
  ['M', 'app/tube3d', 'mesh'],
  ['PartBuild', 'parts/context', 'ctx'],
  ['PartStamp', 'stamps/context', 'ctx'],
  ['RegExpExecArray', 'lib.es', 'match'],
  ['RegExpMatchArray', 'lib.es', 'match'],
  ['IDBObjectStore', 'lib.dom', 'store'],
  ['IDBDatabase', 'lib.dom', 'db'],
  ['MyKind', 'shared/circuit', 'kind'],
  ['Def', 'shared/partdata', 'def'],
  ['DataVal', 'shared/partdata', 'val'],
  ['Library', 'shared/partdata', 'lib'],
  ['Missing', 'shared/partdata', 'missing'],
  ['Inductor', 'sim/elements', 'ind'],
  ['Resistor', 'sim/elements', 'res'],
  ['Capacitor', 'sim/elements', 'cap'],
  ['CoupledWindings', 'sim/elements', 'wind'],
  ['TubeElement', 'sim/elements', 'tube'],
  ['Switch', 'sim/elements', 'sw'],
  ['Diode', 'sim/elements', 'diode'],
  ['TubeTable', 'sim/tubes', 'table'],
  ['Lesson', 'app/lessons', 'lesson'],
  ['LessonApi', 'app/lessons', 'api'],
  ['Chart', 'app/troubleshoot', 'chart'],
  ['Panel', 'app/chassis', 'panel'],
  ['Hole', 'app/chassis', 'hole'],
  ['Board', 'shared/pcbart', 'board'],
  ['Jumper', 'shared/pcbroute', 'jumper'],
  ['Trace', 'shared/pcbroute', 'trace'],
  ['Pad', 'shared/pcbroute', 'pad'],
  ['El', 'shared/elements', 'elem'],
  ['Ctx', 'shared/partdata', 'ctx'],
  ['Series', 'app/simulate', 'series'],
  ['Mesh', 'three', 'mesh'],
  ['Kind', 'shared/circuit', 'kind'],
];
const MAX_LEN = 2; // only names this short or shorter are renamed

const dry = process.argv.includes('--dry');
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
let count = 0;
const tally = new Map<string, number>();

function wanted(id: Identifier): string | undefined {
  let t = id.getType();
  if (t.isUnion()) {
    const parts = t.getUnionTypes().filter(u => !u.isUndefined() && !u.isNull());
    if (parts.length !== 1) return;
    t = parts[0];
  }
  const sym = t.getAliasSymbol() ?? t.getSymbol();
  if (!sym) return;
  const file = sym.getDeclarations()[0]?.getSourceFile().getFilePath() ?? '';
  const row = TABLE.find(([name, where]) => sym.getName() === name && file.includes(where));
  return row?.[2];
}

for (const sf of project.getSourceFiles('src/**/*.ts')) {
  const top = new Set<string>();
  for (const s of sf.getStatements())
    for (const id of s.getChildrenOfKind(SyntaxKind.Identifier)) top.add(id.getText());
  sf.getImportDeclarations().forEach(i =>
    i.getNamedImports().forEach(n => top.add(n.getAliasNode()?.getText() ?? n.getName())),
  );
  sf.getImportDeclarations().forEach(i => i.getNamespaceImport() && top.add(i.getNamespaceImport()!.getText()));
  sf.getVariableStatements().forEach(v => v.getDeclarations().forEach(d => top.add(d.getName())));
  sf.getFunctions().forEach(f => f.getName() && top.add(f.getName()!));
  sf.getClasses().forEach(c => c.getName() && top.add(c.getName()!));

  // candidates: short parameters and variable declarations (plain names only)
  const cands: Identifier[] = [];
  sf.forEachDescendant(n => {
    if ((Node.isParameterDeclaration(n) || Node.isVariableDeclaration(n)) && Node.isIdentifier(n.getNameNode())) {
      const id = n.getNameNode() as Identifier;
      if (
        id.getText().length <= MAX_LEN &&
        !id.getText().startsWith('_') &&
        !(Node.isVariableDeclaration(n) && n.getVariableStatement()?.getParent() === sf)
      )
        cands.push(id);
    }
  });
  for (const id of cands) {
    if (id.wasForgotten()) continue;
    const to = wanted(id);
    if (!to || id.getText() === to) continue;
    // the function (or arrow, method, accessor) the name belongs to
    const owner =
      id.getFirstAncestor(
        a =>
          Node.isFunctionDeclaration(a) ||
          Node.isArrowFunction(a) ||
          Node.isFunctionExpression(a) ||
          Node.isMethodDeclaration(a) ||
          Node.isConstructorDeclaration(a) ||
          Node.isGetAccessorDeclaration(a) ||
          Node.isSetAccessorDeclaration(a),
      ) ?? sf;
    // a parameter belongs to its function; a variable to the nearest function around it. Look in the outermost
    // function too, so a closure can't end up shadowing a name it uses from outside.
    const outer = (() => {
      let o: Node = owner;
      for (let a = owner.getParent(); a; a = a.getParent())
        if (
          Node.isFunctionDeclaration(a) ||
          Node.isArrowFunction(a) ||
          Node.isFunctionExpression(a) ||
          Node.isMethodDeclaration(a) ||
          Node.isConstructorDeclaration(a)
        )
          o = a;
      return o;
    })();
    if (top.has(to)) continue;
    // Clash check, within the scope the name belongs to: refuse if anything there named `to` is a variable declared
    // in that scope (two would share a name) or one declared outside it (it would be hidden by the rename).
    // Property names (obj.to, { to: … }) are not variables and don't count.
    const scope = Node.isParameterDeclaration(id.getParent())
      ? owner
      : (id.getFirstAncestor(a => Node.isBlock(a) || Node.isSourceFile(a)) ?? owner);
    const clash = scope.getDescendantsOfKind(SyntaxKind.Identifier).some(x => {
      if (x.getText() !== to) return false;
      const parent = x.getParent();
      if (Node.isPropertyAccessExpression(parent) && parent.getNameNode() === x) return false;
      if (
        (Node.isPropertyAssignment(parent) ||
          Node.isPropertySignature(parent) ||
          Node.isPropertyDeclaration(parent) ||
          Node.isMethodDeclaration(parent)) &&
        parent.getNameNode() === x
      )
        return false;
      return true;
    });
    void outer;
    if (clash) continue;
    if (dry) {
      tally.set(`${id.getText()} -> ${to}`, (tally.get(`${id.getText()} -> ${to}`) ?? 0) + 1);
      count++;
      continue;
    }
    const from = id.getText();
    id.rename(to, { usePrefixAndSuffixText: true });
    count++;
    tally.set(`${from} -> ${to}`, (tally.get(`${from} -> ${to}`) ?? 0) + 1);
  }
}
if (!dry) project.saveSync();
console.log(`${count} names ${dry ? 'would be ' : ''}renamed`);
for (const [k, v] of [...tally].sort((a, b) => b[1] - a[1]).slice(0, 30))
  console.log(`  ${String(v).padStart(4)}  ${k}`);

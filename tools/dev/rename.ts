// Project-wide renames done by the TypeScript compiler, so every reference moves together and nothing is missed.
// Run with: npx tsx tools/dev/rename.ts   (or npx esbuild … then node). Kept as a record of the naming clean-up.
import { Project, SyntaxKind } from 'ts-morph';

const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const keep = { usePrefixAndSuffixText: true }; // `{ S }` becomes `{ S: docStore }`, so the test handle window.cub keeps its keys

/** Exported module-level constants: file, old name, new name. */
const exported: [string, string, string][] = [
  ['src/app/store.ts', 'S', 'docStore'],
  ['src/app/store.ts', 'IN', 'inchFactor'],
  ['src/app/view.ts', 'V', 'viewport'],
  ['src/app/actions.ts', 'A', 'actions'],
  ['src/app/commands.ts', 'UI', 'commands'],
  ['src/app/cstore.ts', 'CS', 'circuitStore'],
  ['src/app/sketchmode.ts', 'Sk', 'sketcher'],
  ['src/app/schem.ts', 'G', 'GRID_PX'],
  ['src/shared/circuit.ts', 'K', 'MM_PER_GRID'],
];
for (const [file, from, to] of exported) {
  const decl = project.getSourceFileOrThrow(file).getVariableDeclarationOrThrow(from);
  decl.getNameNode().asKindOrThrow(SyntaxKind.Identifier).rename(to, keep);
  console.log(`${file}: ${from} -> ${to}`);
}

/** Namespace imports: module, old alias, new alias. */
const namespaces: [string, string, string][] = [
  ['./platform', 'F', 'platform'],
  ['./assets', 'X', 'assetStore'],
  ['three', 'T', 'THREE'],
  ['replicad', 'R', 'replicad'],
];
for (const sf of project.getSourceFiles('src/**/*.ts'))
  for (const imp of sf.getImportDeclarations()) {
    const ns = imp.getNamespaceImport();
    const hit = namespaces.find(([m, a]) => imp.getModuleSpecifierValue() === m && ns?.getText() === a);
    if (ns && hit) {
      ns.rename(hit[2], keep);
      console.log(`${sf.getBaseName()}: * as ${hit[1]} -> ${hit[2]}`);
    }
  }
project.saveSync();

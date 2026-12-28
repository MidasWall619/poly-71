import { Project, Node } from 'ts-morph';
const project = new Project({ tsConfigFilePath: 'tsconfig.json' });
const tally = new Map<string, number>();
let total = 0;
const types = new Map<string, Map<string, number>>();
for (const sf of project.getSourceFiles('src/**/*.ts'))
  sf.forEachDescendant(n => {
    if ((Node.isParameterDeclaration(n) || Node.isVariableDeclaration(n)) && Node.isIdentifier(n.getNameNode())) {
      const name = n.getNameNode().getText();
      if (name.length > 2 || name.startsWith('_')) return;
      total++;
      tally.set(name, (tally.get(name) ?? 0) + 1);
      const t = n.getType();
      const tn = (t.getAliasSymbol() ?? t.getSymbol())?.getName() ?? t.getText(undefined).slice(0, 30);
      const m = types.get(name) ?? new Map();
      m.set(tn, (m.get(tn) ?? 0) + 1);
      types.set(name, m);
    }
  });
console.log('total', total);
for (const [k, v] of [...tally].sort((a, b) => b[1] - a[1]).slice(0, 40))
  console.log(
    String(v).padStart(5),
    k,
    [...types.get(k)!]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([t, c]) => `${t}:${c}`)
      .join(' '),
  );

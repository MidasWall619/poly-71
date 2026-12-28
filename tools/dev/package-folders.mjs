// Makes release/FurForm-<version>-win-x64.zip and -linux-x64.zip: a FurForm folder holding the program and an
// empty Books folder beside it (plus the book text, if books-work has it), ready to copy to another computer.
// Run with `npm run package:folders`. Building the Windows one on Linux or a Mac needs no extra tools.
import { execFileSync } from 'child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'fs';
import { join } from 'path';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const pack = join(process.env.BOOKS_WORK || 'books-work', 'FurForm book text.kkbooks');
const run = (c, a, o = {}) => execFileSync(c, a, { stdio: 'inherit', ...o });

run('npm', ['run', 'build']);
run('npx', ['electron-builder', '--win', 'dir', '--linux', 'dir', '--x64']);

const README = `FurForm Books folder
=====================

Put your tube manuals and data sheets (PDF files) in this folder. Subfolders are fine,
for example "RCA manuals" or "Data sheets". FurForm finds them when you open Books,
or when you press Look again in the Books window.

Each PDF is recognised by its exact file size, so you can rename files as you like.
"FurForm book text.kkbooks", if it's here, holds the searchable text of the books.

To give FurForm to someone with the books, copy the whole FurForm folder,
including this Books folder.
`;

for (const os of ['win', 'linux']) {
  const stage = join('release', 'pack', os),
    app = join(stage, 'FurForm');
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(join('release', `${os}-unpacked`), app, { recursive: true });
  mkdirSync(join(app, 'Books'));
  writeFileSync(join(app, 'Books', 'Read me.txt'), os === 'win' ? README.replace(/\n/g, '\r\n') : README);
  if (existsSync(pack)) cpSync(pack, join(app, 'Books', 'FurForm book text.kkbooks'));
  if (os === 'linux') {
    writeFileSync(
      join(app, 'FurForm.sh'),
      `#!/bin/sh
# Starts FurForm from this folder. If Linux says the sandbox helper isn't set up, run this once instead:
#   sudo chown root:root chrome-sandbox && sudo chmod 4755 chrome-sandbox
# or start FurForm with:  ./FurForm.sh --no-sandbox
cd "$(dirname "$0")" && exec ./kittykad "$@"
`,
    );
    chmodSync(join(app, 'FurForm.sh'), 0o755);
  }
  const zip = `FurForm-${version}-${os}-x64.zip`;
  rmSync(join('release', zip), { force: true });
  run('zip', ['-qry', '-9', join('..', '..', zip), 'FurForm'], { cwd: stage });
  console.log(`release/${zip}`);
}

// Desktop shell: a window, native menus, real file dialogs. All the modelling lives in the web app it loads.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, net, shell, session } = require('electron');
const path = require('path'),
  fs = require('fs/promises'),
  { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..', 'dist'),
  mac = process.platform === 'darwin';
protocol.registerSchemesAsPrivileged([
  { scheme: 'cub', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);
// This app used to be called KittyKAD, and before that Cub. If one of their folders is here, keep using it,
// so nobody's saved work goes missing.
try {
  for (const old of ['KittyKAD', 'Cub']) {
    const was = path.join(app.getPath('appData'), old);
    if (require('fs').existsSync(was)) {
      app.setPath('userData', was);
      break;
    }
  }
} catch {
  /* start fresh */
}
let win = null,
  pending = null,
  dirty = false,
  menuLive = false;
const known = new Set(); // only files the person picked may be overwritten without asking

const read = async p => {
  known.add(p);
  const b = await fs.readFile(p);
  return { name: path.basename(p), path: p, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
const openPath = async p => {
  if (!win || !menuLive) {
    pending = p;
    return;
  }
  try {
    win.webContents.send('open', await read(p));
  } catch (e) {
    dialog.showErrorBox("That file couldn't be opened", e.message);
  }
};
const send = c => win?.webContents.send('menu', c);

function menu() {
  const i = (label, cmd, accelerator) => ({ label, accelerator, click: () => send(cmd) });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' }] : []),
      {
        label: 'File',
        submenu: [
          i('New', 'new', 'CmdOrCtrl+N'),
          i('Open or import…', 'open', 'CmdOrCtrl+O'),
          { type: 'separator' },
          i('Save', 'save', 'CmdOrCtrl+S'),
          i('Save as…', 'saveas', 'CmdOrCtrl+Shift+S'),
          { type: 'separator' },
          i('Export STL…', 'export stl', 'CmdOrCtrl+E'),
          i('Export STEP…', 'export step'),
          i('Drawing sheet…', 'drawing'),
          { type: 'separator' },
          mac ? { role: 'close' } : { role: 'quit' },
        ],
      },
      // shortcuts here are shown but handled by the page, so typing in a number box still undoes text
      {
        label: 'Edit',
        submenu: [
          { ...i('Undo', 'undo', 'CmdOrCtrl+Z'), registerAccelerator: false },
          { ...i('Redo', 'redo', mac ? 'Cmd+Shift+Z' : 'Ctrl+Y'), registerAccelerator: false },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
        ],
      },
      {
        label: 'View',
        submenu: [
          i('Zoom to fit', 'fit'),
          i('Home', 'home'),
          i('Top', 'top'),
          i('Front', 'front'),
          i('Right', 'right'),
          { type: 'separator' },
          { role: 'togglefullscreen' },
          { role: 'toggleDevTools' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  );
}
function create() {
  menuLive = false;
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 520,
    backgroundColor: '#d3dcdc',
    title: 'FurForm',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  // USB serial (the Game Boy embroidery bridge): asked for by the page, the port picked here
  const ses = win.webContents.session;
  ses.removeAllListeners('select-serial-port');
  ses.on('select-serial-port', async (e, ports, _wc, pick) => {
    e.preventDefault();
    if (!ports.length) {
      dialog.showMessageBox(win, { type: 'info', message: 'No USB serial device is plugged in.' });
      return pick('');
    }
    const names = ports.map(p => p.displayName || p.portName || p.portId);
    const r = await dialog.showMessageBox(win, {
      type: 'question',
      message: 'Which one is the bridge or machine?',
      buttons: [...names, 'Cancel'],
      cancelId: names.length,
    });
    pick(r.response < ports.length ? ports[r.response].portId : '');
  });
  // a 3Dconnexion SpaceMouse (USB HID): 3Dconnexion's own vendor number and Logitech's, from the years it owned them
  const SPACE = [0x256f, 0x046d];
  ses.removeAllListeners('select-hid-device');
  ses.on('select-hid-device', (e, details, pick) => {
    e.preventDefault();
    const d = details.deviceList.find(x => SPACE.includes(x.vendorId));
    if (!d) dialog.showMessageBox(win, { type: 'info', message: 'No SpaceMouse is plugged in.' });
    pick(d ? d.deviceId : '');
  });
  ses.setDevicePermissionHandler(
    d => d.deviceType === 'serial' || (d.deviceType === 'hid' && SPACE.includes(d.device.vendorId)),
  );
  win.loadURL('cub://app/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (!dirty) return;
    const r = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Close', 'Keep working'],
      defaultId: 1,
      cancelId: 1,
      message: 'This design has changes you have not saved to a file.',
      detail: 'FurForm keeps its own copy and will bring it back next time you open the app.',
    });
    if (r === 1) e.preventDefault();
  });
  win.on('closed', () => {
    win = null;
    dirty = false;
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_, argv) => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
  const f = argv.slice(1).find(a => /\.(furform|kitty|cub|step|stp|stl|obj|3mf)$/i.test(a));
  if (f) openPath(path.resolve(f));
});
app.on('open-file', (e, p) => {
  e.preventDefault();
  if (app.isReady() && !win) create();
  openPath(p);
});
// Offline: Chromium's spell checker downloads dictionaries from Google as soon as a session is made. FurForm has no
// text that needs it, so every session gets it off, no languages, and a download address that stays on this machine.
app.on('session-created', ses => {
  ses.setSpellCheckerEnabled(false);
  ses.setSpellCheckerLanguages?.([]);
  ses.setSpellCheckerDictionaryDownloadURL('http://127.0.0.1:9/');
});
app.whenReady().then(() => {
  // Books: the "Books" folder next to the program (subfolders too), so the whole program folder can be copied with its
  // manuals inside. A build can also carry them in resources/bookfiles, and a dev run reads books-local.
  const near = process.env.APPIMAGE
    ? path.dirname(process.env.APPIMAGE)
    : mac
      ? path.resolve(process.execPath, '../../../..')
      : path.dirname(process.execPath);
  const ROOTS = app.isPackaged
    ? [path.join(near, 'Books'), path.join(process.resourcesPath, 'bookfiles')]
    : [path.join(__dirname, '..', 'Books')];
  if (app.isPackaged) require('fs').mkdir(ROOTS[0], { recursive: true }, () => {});
  const walk = async (dir, rel = '', out = [], depth = 0) => {
    let es = [];
    try {
      es = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return out;
    }
    for (const e of es) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory() && depth < 6) await walk(path.join(dir, e.name), r, out, depth + 1);
      else if (e.isFile() && /\.(pdf|kkbooks)$/i.test(e.name)) {
        try {
          out.push({ p: r, n: e.name, s: (await fs.stat(path.join(dir, e.name))).size });
        } catch {
          /* gone */
        }
      }
    }
    return out;
  };
  ipcMain.on('books', () => {
    shell.openPath(ROOTS[0]);
  });
  const json = x => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
  protocol.handle('cub', async r => {
    const u = decodeURIComponent(new URL(r.url).pathname);
    if (u === '/bookfiles/') {
      const files = [];
      for (const [i, d] of ROOTS.entries()) for (const f of await walk(d)) files.push({ ...f, p: i + '/' + f.p });
      return json({ dir: ROOTS[0], files });
    }
    if (u.startsWith('/bookfiles/')) {
      const m = /^\/bookfiles\/(\d+)\/(.+)$/.exec(u),
        base = m && ROOTS[+m[1]];
      if (!base) return new Response('', { status: 404 });
      const p = path.normalize(path.join(base, m[2]));
      if (!p.startsWith(base + path.sep)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(p).toString());
    }
    const p = path.normalize(path.join(ROOT, decodeURIComponent(new URL(r.url).pathname)));
    if (p !== ROOT && !p.startsWith(ROOT + path.sep)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(p).toString());
  });
  menu();
  const f = process.argv.slice(1).find(a => /\.(furform|kitty|cub|step|stp|stl|obj|3mf)$/i.test(a));
  if (f) pending = path.resolve(f);
  create();
  app.on('activate', () => {
    if (!win) create();
  });
});
app.on('window-all-closed', () => {
  if (!mac) app.quit();
});

// ---------- the finder: a plain browser window for makers' pages. Model files downloaded in it go to the library ----------
let finder = null;
const MODEL = /\.(stl|obj|3mf|zip|step|stp|pdf|djvu)$/i;
function setUpFinder(ses) {
  ses.setPermissionRequestHandler((_, __, ok) => ok(false));
  ses.on('will-download', async (_, item, wc) => {
    const name = path.basename(item.getFilename());
    if (!MODEL.test(name)) return; // anything else asks where to save, as a browser would
    const tmp = path.join(app.getPath('temp'), `furform-${Date.now()}-${Math.random().toString(36).slice(2)}`),
      url = wc?.getURL() || '',
      title = (wc?.getTitle() || '')
        .replace(
          /\s*[|\u00b7\u2022-]\s*(Download free.*|Printables.*|Thingiverse.*|MakerWorld.*|Cults.*|Free 3D.*)$/i,
          '',
        )
        .trim(),
      tell = x => win?.webContents.send('found', { name, url, title, ...x });
    item.setSavePath(tmp);
    tell({ busy: true });
    item.once('done', async (_, how) => {
      try {
        if (how !== 'completed')
          return tell({
            error: how === 'cancelled' ? `${name} was cancelled.` : `${name} didn't finish downloading. Try it again.`,
          });
        if ((await fs.stat(tmp)).size > 1.2e9) return tell({ error: `${name} is too big to open here.` });
        const b = await fs.readFile(tmp);
        tell({ data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) });
        finder?.setTitle(`Got ${name}. It's in your library`);
      } catch (e) {
        tell({ error: e.message });
      } finally {
        fs.unlink(tmp).catch(() => {});
      }
    });
  });
}
ipcMain.on('find', (_, url) => {
  let u;
  try {
    u = new URL(url);
  } catch {
    return;
  }
  if (u.protocol !== 'https:') return;
  if (!finder) {
    const ses = session.fromPartition('persist:finder');
    if (!ses.cubReady) {
      ses.cubReady = true;
      setUpFinder(ses);
    }
    finder = new BrowserWindow({
      width: 1180,
      height: 820,
      title: 'FurForm finder',
      webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    finder.removeMenu?.();
    finder.on('closed', () => {
      finder = null;
    });
    const only = (e, to) => {
      if (!/^https?:|^about:blank$/.test(to)) e.preventDefault();
    };
    finder.webContents.on('will-navigate', only);
    finder.webContents.setWindowOpenHandler(({ url: to }) => {
      if (/^https:/.test(to)) finder?.loadURL(to).catch(() => {});
      return { action: 'deny' };
    });
  }
  finder.loadURL(u.href).catch(() => {});
  finder.show();
  finder.focus();
});

const TYPES = {
  kitty: 'FurForm design',
  cub: 'FurForm design',
  stl: 'STL for 3D printing',
  obj: 'OBJ mesh',
  step: 'STEP solid model',
  dxf: 'DXF drawing',
  svg: 'SVG drawing',
};
ipcMain.handle('save', async (_, name, data, p) => {
  const ext = path.extname(name).slice(1);
  if (!p || !known.has(p)) {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('documents'), path.basename(name)),
      filters: [{ name: TYPES[ext] || ext, extensions: [ext] }],
    });
    if (r.canceled || !r.filePath) return null;
    p = r.filePath;
  }
  const tmp = p + '.part';
  await fs.writeFile(tmp, Buffer.from(data));
  await fs.rename(tmp, p);
  known.add(p);
  return p;
}); // write beside, then swap, so a crash can't leave half a file
ipcMain.handle('open', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [
      { name: 'Designs and parts', extensions: ['furform', 'kitty', 'cub', 'json', 'step', 'stp', 'stl', 'obj', '3mf', 'zip'] },
    ],
  });
  return r.canceled ? null : read(r.filePaths[0]);
});
ipcMain.on('title', (_, t, d) => {
  dirty = !!d;
  win?.setTitle(t);
  if (mac) win?.setDocumentEdited(dirty);
});
ipcMain.on('ready', () => {
  menuLive = true;
  if (pending) {
    const p = pending;
    pending = null;
    openPath(p);
  }
});

const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('cubDesktop', {
  save: (name, data, path) => ipcRenderer.invoke('save', name, data, path),
  open: () => ipcRenderer.invoke('open'),
  title: (t, dirty) => ipcRenderer.send('title', t, dirty),
  onMenu: f => ipcRenderer.on('menu', (_, c) => f(c)),
  onOpen: f => {
    ipcRenderer.on('open', (_, x) => f(x));
  },
  ready: () => ipcRenderer.send('ready'),
  find: url => ipcRenderer.send('find', url),
  openBooks: () => ipcRenderer.send('books'),
  onFound: f => {
    ipcRenderer.on('found', (_, x) => f(x));
  },
});

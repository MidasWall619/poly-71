// A plain modal dialog for the Circuit section's tools.
import { icon } from './icons';
/** Opens a modal dialog with a title, a body (HTML) and optional header buttons. It removes itself when closed. */
export function cdlg(title: string, cls: string, body: string, actions = ''): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = `cdlg ${cls}`;
  dialog.innerHTML = `<header><h2>${title}</h2>${actions}<button class="ib" data-x aria-label="Close">${icon('x')}</button></header><div class="body">${body}</div>`;
  document.body.append(dialog);
  dialog.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-x]') || e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
  return dialog;
}
/** Downloads text or bytes as a file. */
export function saveText(name: string, text: string | ArrayBuffer, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
/** A file name with anything a file system might refuse taken out. */
export const safeName = (s: string) => s.replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'circuit';
/** Prints an HTML document through a hidden frame, so the system print dialog can save a PDF. */
export function printHtml(html: string) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.append(f);
  const w = f.contentWindow!;
  w.document.open();
  w.document.write(html);
  w.document.close();
  const go = () => {
    w.focus();
    w.print();
    setTimeout(() => f.remove(), 2000);
  };
  if (w.document.readyState === 'complete') setTimeout(go, 200);
  else w.addEventListener('load', () => setTimeout(go, 100));
}

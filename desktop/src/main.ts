import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, Menu, session, shell } from 'electron';
import { isGoogleMapsDirections, isOperationsNavigation, operationsURL } from './instance.js';

function configuredEntry(): URL {
  if (!app.isPackaged) return operationsURL(process.env.ZGLOSTO_DESKTOP_ORIGIN, true);
  const config: { origin?: unknown } = JSON.parse(
    readFileSync(join(__dirname, 'instance.json'), 'utf8'),
  );
  return operationsURL(config.origin);
}

// Replaces the default Electron menu, which links to Electron help and developer tools.
function setApplicationMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'reload', label: 'Odśwież' },
          { role: 'close', label: 'Zamknij okno' },
          { type: 'separator' },
          { role: 'quit', label: 'Zakończ' },
        ],
      },
      {
        label: 'Edycja',
        submenu: [
          { role: 'undo', label: 'Cofnij' },
          { role: 'redo', label: 'Ponów' },
          { type: 'separator' },
          { role: 'cut', label: 'Wytnij' },
          { role: 'copy', label: 'Kopiuj' },
          { role: 'paste', label: 'Wklej' },
          { role: 'selectAll', label: 'Zaznacz wszystko' },
        ],
      },
    ]),
  );
}

function openOperationsWindow(entry: URL): BrowserWindow {
  const instance = createHash('sha256').update(entry.origin).digest('hex');
  const profile = session.fromPartition(`persist:zglosto-operations-${instance}`);
  profile.setPermissionCheckHandler(() => false);
  profile.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 720,
    minHeight: 580,
    title: 'ZgłosTO Desktop',
    webPreferences: {
      session: profile,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });

  const contents = window.webContents;
  contents.setWindowOpenHandler((details) => {
    if (isGoogleMapsDirections(details.url)) void shell.openExternal(details.url).catch(() => {});
    return { action: 'deny' };
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame || !isOperationsNavigation(event.url, entry)) event.preventDefault();
  });
  contents.on('will-redirect', (event) => {
    if (!event.isMainFrame || !isOperationsNavigation(event.url, entry)) event.preventDefault();
  });
  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (isMainFrame && !isOperationsNavigation(url, entry)) load();
  });

  let showingError = false;
  async function showConnectionError() {
    if (showingError || window.isDestroyed()) return;
    showingError = true;
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: 'Nie można otworzyć panelu operacyjnego',
      detail: `Sprawdź połączenie z instancją ${entry.host}.`,
      buttons: ['Spróbuj ponownie', 'Zamknij'],
      cancelId: 1,
    });
    showingError = false;
    if (window.isDestroyed()) return;
    if (response === 0) load();
    else window.close();
  }

  function load() {
    void window.loadURL(entry.href).catch(() => {});
  }

  contents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) void showConnectionError();
  });
  contents.on('render-process-gone', () => void showConnectionError());
  load();
  return window;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const showWindow = () => {
    const existing = BrowserWindow.getAllWindows()[0];
    if (existing) {
      if (existing.isMinimized()) existing.restore();
      existing.focus();
      return;
    }
    try {
      openOperationsWindow(configuredEntry());
    } catch (error: unknown) {
      dialog.showErrorBox(
        'ZgłosTO Desktop',
        error instanceof Error ? error.message : 'Nie można odczytać adresu instancji.',
      );
      app.quit();
    }
  };

  // A launch that arrives before Electron is ready is covered by the window start() opens.
  app.on('second-instance', () => {
    if (app.isReady()) showWindow();
  });

  async function start() {
    await app.whenReady();
    setApplicationMenu();
    showWindow();
    app.on('activate', showWindow);
  }

  void start();
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

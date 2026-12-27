import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, Menu, net, protocol } from 'electron'

/** vite のビルド結果。パッケージ後は asar の中を指す */
const DIST = path.join(import.meta.dirname, '../dist')
const ORIGIN = 'app://game'
/** 同梱ファイル以外は読み込ませない。blob: と data: はモデル内のテクスチャが使う */
const CSP = "default-src 'self'; img-src 'self' blob: data:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'"

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

/** app://game/ 以下を dist から返す。dist の外は見せない。 */
async function serve(request: Request): Promise<Response> {
  const { host, pathname } = new URL(request.url)
  const file = path.join(DIST, pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
  if (host !== 'game' || !file.startsWith(DIST + path.sep)) return new Response(null, { status: 404 })
  try {
    const source = await net.fetch(pathToFileURL(file).href)
    const headers = new Headers(source.headers)
    headers.set('Content-Security-Policy', CSP)
    return new Response(source.body, { status: source.status, headers })
  } catch (error) {
    console.error(`${pathname} を読み込めませんでした`, error)
    return new Response(null, { status: 404 })
  }
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1024,
    height: 576,
    minWidth: 960,
    minHeight: 540,
    fullscreen: true,
    show: false,
    backgroundColor: '#000000',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  })
  window.once('ready-to-show', () => window.show())

  // 全画面の切り替え: F11 または Alt+Enter
  window.webContents.on('before-input-event', (event, { type, key, alt, isAutoRepeat }) => {
    if (type !== 'keyDown' || isAutoRepeat) return
    if (key === 'F11' || (alt && key === 'Enter')) {
      event.preventDefault()
      window.setFullScreen(!window.isFullScreen())
    }
  })

  // ゲームの外へは移動させない
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.loadURL(`${ORIGIN}/`).catch((error: unknown) => {
    console.error('ゲームを読み込めませんでした', error)
    app.exit(1)
  })
  return window
}

if (app.requestSingleInstanceLock()) {
  let window: BrowserWindow | null = null
  app.on('second-instance', () => {
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.on('window-all-closed', () => app.quit())
  // ESM では、トップレベルの await で whenReady を待つと起動が進まなくなる
  app
    .whenReady()
    .then(() => {
      Menu.setApplicationMenu(null)
      protocol.handle('app', serve)
      window = createWindow()
      window.on('closed', () => {
        window = null
      })
    })
    .catch((error: unknown) => {
      console.error('起動できませんでした', error)
      app.exit(1)
    })
} else {
  app.quit()
}

import { app, BrowserWindow, ipcMain, Menu, nativeImage, Tray, screen } from 'electron'
import { join } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

let companionWindow: BrowserWindow | null = null
let tray: Tray | null = null
let saveTimer: NodeJS.Timeout | null = null

type SavedBounds = { x?: number; y?: number; width?: number; height?: number }

function boundsPath(): string {
  return join(app.getPath('userData'), 'window-bounds.json')
}

function readBounds(): SavedBounds {
  try {
    return JSON.parse(readFileSync(boundsPath(), 'utf8')) as SavedBounds
  } catch {
    return {}
  }
}

function saveBounds(): void {
  if (!companionWindow || companionWindow.isDestroyed()) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (!companionWindow || companionWindow.isDestroyed()) return
    const bounds = companionWindow.getBounds()
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(boundsPath(), JSON.stringify(bounds, null, 2), 'utf8')
  }, 350)
}

function getInitialBounds(): Electron.Rectangle {
  const saved = readBounds()
  const display = screen.getPrimaryDisplay()
  const area = display.workArea
  const width = Math.min(saved.width ?? 440, area.width)
  const height = Math.min(saved.height ?? 560, area.height)
  const requestedX = saved.x ?? area.x + area.width - width - 32
  const requestedY = saved.y ?? area.y + area.height - height - 32
  const x = Math.min(Math.max(requestedX, area.x), area.x + area.width - width)
  const y = Math.min(Math.max(requestedY, area.y), area.y + area.height - height)
  return { x, y, width, height }
}

function createCompanionWindow(): void {
  const bounds = getInitialBounds()
  companionWindow = new BrowserWindow({
    ...bounds,
    minWidth: 300,
    minHeight: 360,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  companionWindow.setAlwaysOnTop(true, 'floating')
  companionWindow.setMenuBarVisibility(false)

  if (process.env.ELECTRON_RENDERER_URL) {
    void companionWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void companionWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  companionWindow.once('ready-to-show', () => companionWindow?.show())
  companionWindow.on('move', saveBounds)
  companionWindow.on('resize', saveBounds)
  companionWindow.on('closed', () => {
    companionWindow = null
  })

  companionWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  companionWindow.webContents.on('console-message', (_event, level, message) => {
    if (level >= 2) console.error(`[renderer] ${message}`)
  })
  companionWindow.webContents.on('will-navigate', (event, url) => {
    const allowed = process.env.ELECTRON_RENDERER_URL
    if (allowed && url.startsWith(allowed)) return
    event.preventDefault()
  })
}

function createTray(): void {
  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'mochi-tray.png'))
  tray = new Tray(icon)
  tray.setToolTip('Mochi Desktop Companion')
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: 'Show Mochi',
      click: () => {
        if (!companionWindow) createCompanionWindow()
        companionWindow?.show()
        companionWindow?.focus()
      }
    },
    {
      label: 'Hide Mochi',
      click: () => companionWindow?.hide()
    },
    { type: 'separator' },
    {
      label: 'Quit Mochi',
      click: () => app.quit()
    }
  ]))
  tray.on('double-click', () => {
    if (!companionWindow) createCompanionWindow()
    companionWindow?.show()
    companionWindow?.focus()
  })
}

ipcMain.handle('mochi:get-version', () => app.getVersion())
ipcMain.handle('mochi:hide', () => companionWindow?.hide())
ipcMain.handle('mochi:show', () => {
  companionWindow?.show()
  companionWindow?.focus()
})

app.whenReady().then(() => {
  createCompanionWindow()
  createTray()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createCompanionWindow()
  })
})

app.on('before-quit', () => {
  if (saveTimer) clearTimeout(saveTimer)
  if (companionWindow && !companionWindow.isDestroyed()) {
    const bounds = companionWindow.getBounds()
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(boundsPath(), JSON.stringify(bounds, null, 2), 'utf8')
  }
})

app.on('window-all-closed', () => {
  // Intentionally keep the application alive in the system tray on Windows.
  // The tray menu provides the explicit Quit action.
})

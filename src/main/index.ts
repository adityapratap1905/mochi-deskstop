import { app, BrowserWindow, ipcMain, Menu, nativeImage, Tray, screen } from 'electron'
import { join } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { defaultBehaviourSettings, normaliseBehaviourSettings, type BehaviourSettings, type CharacterAction } from '../shared/behaviourSettings'
import type { CharacterHitRegion, DesktopLayout, DesktopPoint } from '../shared/desktop'

let companionWindow: BrowserWindow | null = null
let tray: Tray | null = null
let positionSaveTimer: NodeJS.Timeout | null = null
let quietMode = false
let behaviourSettings = defaultBehaviourSettings
let lastCharacterPosition: { x: number; y: number } | null = null

type CharacterPosition = DesktopPoint
type HitRegion = CharacterHitRegion

function settingsPath(): string { return join(app.getPath('userData'), 'behaviour-settings.json') }
function positionPath(): string { return join(app.getPath('userData'), 'character-position.json') }

function loadBehaviourSettings(): void {
  try { behaviourSettings = normaliseBehaviourSettings(JSON.parse(readFileSync(settingsPath(), 'utf8'))) }
  catch { behaviourSettings = defaultBehaviourSettings }
}

function desktopBounds(): Electron.Rectangle {
  const displays = screen.getAllDisplays()
  const left = Math.min(...displays.map((display) => display.bounds.x))
  const top = Math.min(...displays.map((display) => display.bounds.y))
  const right = Math.max(...displays.map((display) => display.bounds.x + display.bounds.width))
  const bottom = Math.max(...displays.map((display) => display.bounds.y + display.bounds.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function clampCharacterPosition(position: CharacterPosition, bounds = desktopBounds()): CharacterPosition {
  return {
    x: Math.min(Math.max(0, position.x), bounds.width),
    y: Math.min(Math.max(0, position.y), bounds.height)
  }
}

function defaultCharacterPosition(bounds = desktopBounds()): CharacterPosition {
  const primary = screen.getPrimaryDisplay().bounds
  return clampCharacterPosition({
    x: primary.x - bounds.x + primary.width - 150,
    y: primary.y - bounds.y + primary.height - 24
  }, bounds)
}

function readCharacterPosition(): CharacterPosition {
  try {
    const stored = JSON.parse(readFileSync(positionPath(), 'utf8')) as CharacterPosition
    if (Number.isFinite(stored.x) && Number.isFinite(stored.y)) return clampCharacterPosition(stored)
  } catch { /* Use the default location on first launch or invalid data. */ }
  return defaultCharacterPosition()
}

function saveCharacterPosition(position: CharacterPosition): void {
  lastCharacterPosition = clampCharacterPosition(position)
  if (positionSaveTimer) clearTimeout(positionSaveTimer)
  positionSaveTimer = setTimeout(() => {
    if (!lastCharacterPosition) return
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(positionPath(), JSON.stringify(lastCharacterPosition, null, 2), 'utf8')
  }, 300)
}

function applyCharacterHitRegion(region: HitRegion): void {
  if (!companionWindow || companionWindow.isDestroyed()) return
  const bounds = companionWindow.getBounds()
  const x = Math.floor(Math.max(0, Math.min(bounds.width - 1, region.x)))
  const y = Math.floor(Math.max(0, Math.min(bounds.height - 1, region.y)))
  const width = Math.max(1, Math.min(bounds.width - x, Math.ceil(region.width)))
  const height = Math.max(1, Math.min(bounds.height - y, Math.ceil(region.height)))
  companionWindow.setShape([{ x, y, width, height }])
}

function syncDesktopWindowBounds(): void {
  if (!companionWindow || companionWindow.isDestroyed()) return
  const bounds = desktopBounds()
  const current = companionWindow.getBounds()
  if (current.x !== bounds.x || current.y !== bounds.y || current.width !== bounds.width || current.height !== bounds.height) {
    companionWindow.setBounds(bounds)
    companionWindow.setShape([{ x: 0, y: 0, width: 1, height: 1 }])
  }
}

function saveBehaviourSettings(): void {
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(settingsPath(), JSON.stringify(behaviourSettings, null, 2), 'utf8')
  companionWindow?.webContents.send('mochi:behaviour-settings-changed', behaviourSettings)
}

function createCompanionWindow(): void {
  const bounds = desktopBounds()
  companionWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    hasShadow: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  companionWindow.setShape([{ x: 0, y: 0, width: 1, height: 1 }])
  companionWindow.setAlwaysOnTop(true, 'floating')
  companionWindow.setMenuBarVisibility(false)

  if (process.env.ELECTRON_RENDERER_URL) {
    void companionWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void companionWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  companionWindow.once('ready-to-show', () => {
    companionWindow?.show()
    companionWindow?.setBounds(desktopBounds())
    companionWindow?.setAlwaysOnTop(true, 'floating')
  })
  companionWindow.on('closed', () => { companionWindow = null })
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

function updateBehaviourSettings(update: Partial<BehaviourSettings>): void {
  behaviourSettings = normaliseBehaviourSettings({ ...behaviourSettings, ...update })
  saveBehaviourSettings()
  createTray()
}

function requestCharacterAction(action: CharacterAction): void {
  if (!companionWindow || companionWindow.isDestroyed()) createCompanionWindow()
  companionWindow?.show()
  companionWindow?.webContents.send('mochi:action-requested', action)
}

function createTray(): void {
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'mochi-tray.png')))
    tray.setToolTip('Mochi Desktop Companion')
    tray.on('double-click', () => {
      if (!companionWindow) createCompanionWindow()
      companionWindow?.show()
      companionWindow?.focus()
    })
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: 'Show Mochi',
      click: () => {
        if (!companionWindow) createCompanionWindow()
        companionWindow?.show()
        companionWindow?.focus()
      }
    },
    { label: 'Hide Mochi', click: () => companionWindow?.hide() },
    {
      label: 'Character actions',
      submenu: [
        { label: 'Walk across screen', click: () => requestCharacterAction('WALKING') },
        { label: 'Wave', click: () => requestCharacterAction('WAVING') },
        { label: 'Look around', click: () => requestCharacterAction('LOOKING_AROUND') },
        { label: 'Sit', click: () => requestCharacterAction('SITTING') },
        { label: 'Dance', click: () => requestCharacterAction('HAPPY') },
        { label: 'Jump', click: () => requestCharacterAction('JUMPING') },
        { label: 'Greet', click: () => requestCharacterAction('GREETING') }
      ]
    },
    {
      label: 'Settings',
      submenu: [
        { label: 'Autonomous behaviour', type: 'checkbox', checked: behaviourSettings.autonomousEnabled, click: (item) => updateBehaviourSettings({ autonomousEnabled: item.checked }) },
        { label: 'Do Not Disturb', type: 'checkbox', checked: behaviourSettings.doNotDisturb, click: (item) => updateBehaviourSettings({ doNotDisturb: item.checked }) },
        { type: 'separator' },
        { label: 'Animation intensity', submenu: ([['Low', 0.5], ['Normal', 1], ['High', 1.5]] as const).map(([label, value]) => ({ label, type: 'radio' as const, checked: behaviourSettings.animationIntensity === value, click: () => updateBehaviourSettings({ animationIntensity: value }) })) },
        { label: 'Idle activity frequency', submenu: ([['Slow · 45 sec', 45], ['Normal · 20 sec', 20], ['Often · 10 sec', 10]] as const).map(([label, value]) => ({ label, type: 'radio' as const, checked: behaviourSettings.idleActivityFrequencySeconds === value, click: () => updateBehaviourSettings({ idleActivityFrequencySeconds: value }) })) },
        { type: 'separator' },
        { label: 'Quiet mode', type: 'checkbox', checked: quietMode, click: (item) => { quietMode = item.checked } }
      ]
    },
    { type: 'separator' },
    { label: 'Quit Mochi', click: () => app.quit() }
  ]))
}

ipcMain.handle('mochi:get-version', () => app.getVersion())
ipcMain.handle('mochi:hide', () => companionWindow?.hide())
ipcMain.handle('mochi:show', () => {
  companionWindow?.show()
  companionWindow?.focus()
})
ipcMain.handle('mochi:get-behaviour-settings', () => behaviourSettings)
ipcMain.handle('mochi:get-desktop-layout', (): DesktopLayout => ({ bounds: desktopBounds(), characterPosition: lastCharacterPosition ?? readCharacterPosition() }))
ipcMain.handle('mochi:set-character-position', (_event, position: CharacterPosition) => {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return false
  saveCharacterPosition(position)
  return true
})
ipcMain.handle('mochi:set-character-hit-region', (_event, region: HitRegion) => {
  if (!region || ![region.x, region.y, region.width, region.height].every(Number.isFinite) || region.width <= 0 || region.height <= 0) return false
  applyCharacterHitRegion(region)
  return true
})

app.whenReady().then(() => {
  loadBehaviourSettings()
  lastCharacterPosition = readCharacterPosition()
  createCompanionWindow()
  createTray()
  screen.on('display-metrics-changed', syncDesktopWindowBounds)
  screen.on('display-removed', syncDesktopWindowBounds)
  screen.on('display-added', syncDesktopWindowBounds)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createCompanionWindow()
  })
})

app.on('before-quit', () => {
  if (positionSaveTimer) clearTimeout(positionSaveTimer)
  if (lastCharacterPosition) {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(positionPath(), JSON.stringify(lastCharacterPosition, null, 2), 'utf8')
  }
})

app.on('window-all-closed', () => {
  // Intentionally keep the application alive in the system tray on Windows.
})

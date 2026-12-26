import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, session, Tray, screen } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { defaultBehaviourSettings, normaliseBehaviourSettings, type BehaviourSettings, type CharacterAction } from '../shared/behaviourSettings'
import type { CharacterHitRegion, CharacterHitRegions, CharacterHitShape, DesktopLayout, DesktopPoint } from '../shared/desktop'
import { z } from 'zod'
import dotenv from 'dotenv'
import { CognitiveRuntime } from './cognitive/CognitiveRuntime'
import { CognitiveStore } from './cognitive/CognitiveStore'
import { defaultBrainSettings } from './cognitive/types'
import { defaultVoiceSettings, normaliseVoiceSettings, type VoiceSettings } from '../shared/voiceSettings'
import { ElevenLabsTTSProvider } from './voice/ElevenLabsTTSProvider'

let companionWindow: BrowserWindow | null = null
let tray: Tray | null = null
let positionSaveTimer: NodeJS.Timeout | null = null
let pointerPollTimer: NodeJS.Timeout | null = null
let companionHitRegions: CharacterHitRegions = [{ x: 0, y: 0, width: 1, height: 1 }]
let companionVisualOnlyRegions: CharacterHitRegions = []
let companionMouseCaptured = false
let companionIgnoringMouse = true
let loggedInteractiveRegionDiagnostics = false
let shouldQuit = false
let quietMode = false
let behaviourSettings = defaultBehaviourSettings
let lastCharacterPosition: { x: number; y: number } | null = null
let brain: CognitiveRuntime | null = null
let brainDashboard: BrowserWindow | null = null
let quickChatWindow: BrowserWindow | null = null
let voiceSettings: VoiceSettings = defaultVoiceSettings
let elevenLabs: ElevenLabsTTSProvider
const brainSettingsUpdateSchema = z.object({ autonomyLevel: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(), backgroundIntervalSeconds: z.number().int().min(30).max(3600).optional(), minimumAutonomousCooldownMinutes: z.number().int().min(0).max(1440).optional(), maxUnsolicitedPerDay: z.number().int().min(0).max(3).optional(), dnd: z.boolean().optional(), quietHoursStart: z.number().int().min(0).max(23).optional(), quietHoursEnd: z.number().int().min(0).max(23).optional(), maxActiveGoals: z.number().int().min(1).max(20).optional(), localModel: z.string().min(1).max(100).optional(), localEndpoint: z.string().url().refine((value) => new URL(value).hostname === '127.0.0.1' || new URL(value).hostname === 'localhost', 'Local provider must use loopback.').optional() }).strict()

type CharacterPosition = DesktopPoint
type HitRegion = CharacterHitRegion

function settingsPath(): string { return join(app.getPath('userData'), 'behaviour-settings.json') }
function positionPath(): string { return join(app.getPath('userData'), 'character-position.json') }
function voiceSettingsPath(): string { return join(app.getPath('userData'), 'voice-settings.json') }

function loadVoiceSettings(): void {
  try { voiceSettings = normaliseVoiceSettings(JSON.parse(readFileSync(voiceSettingsPath(), 'utf8'))) }
  catch { voiceSettings = defaultVoiceSettings }
}

function saveVoiceSettings(next: unknown): VoiceSettings {
  voiceSettings = normaliseVoiceSettings(next)
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(voiceSettingsPath(), JSON.stringify(voiceSettings, null, 2), 'utf8')
  return voiceSettings
}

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

function applyCharacterHitRegion(input: HitRegion | CharacterHitRegions | CharacterHitShape): void {
  if (!companionWindow || companionWindow.isDestroyed()) return
  const bounds = companionWindow.getBounds()
  const shape = !Array.isArray(input) && 'interactive' in input
    ? input
    : { interactive: Array.isArray(input) ? input : [input], visualOnly: [] }
  const clip = (regions: CharacterHitRegions) => regions.slice(0, 256).flatMap((region) => {
    const x = Math.floor(Math.max(0, Math.min(bounds.width - 1, region.x)))
    const y = Math.floor(Math.max(0, Math.min(bounds.height - 1, region.y)))
    if (x >= bounds.width || y >= bounds.height) return []
    const width = Math.max(1, Math.min(bounds.width - x, Math.ceil(region.width)))
    const height = Math.max(1, Math.min(bounds.height - y, Math.ceil(region.height)))
    return [{ x, y, width, height }]
  })
  const clippedInteractive = clip(shape.interactive)
  const clippedVisualOnly = clip(shape.visualOnly ?? [])
  if (clippedInteractive.length) {
    companionHitRegions = clippedInteractive
    companionVisualOnlyRegions = clippedVisualOnly
    companionWindow.setShape([...clippedInteractive, ...clippedVisualOnly])
    if (!app.isPackaged && !loggedInteractiveRegionDiagnostics) {
      loggedInteractiveRegionDiagnostics = true
      const area = clippedInteractive.reduce((sum, region) => sum + region.width * region.height, 0)
      console.warn('[Mochi native input shape]', JSON.stringify({ interactiveRectangles: clippedInteractive.length, visualOnlyRectangles: clippedVisualOnly.length, coveredViewportFraction: Number((area / (bounds.width * bounds.height)).toFixed(3)) }))
    }
  }
}

function updateCompanionMouseRouting(point: DesktopPoint): void {
  if (!companionWindow || companionWindow.isDestroyed()) return
  const inside = companionMouseCaptured || companionHitRegions.some((region) => point.x >= region.x && point.y >= region.y && point.x < region.x + region.width && point.y < region.y + region.height)
  const shouldIgnore = !inside
  if (shouldIgnore === companionIgnoringMouse) return
  companionIgnoringMouse = shouldIgnore
  if (!app.isPackaged) console.warn('[Mochi mouse routing]', JSON.stringify({ point, shouldIgnore, capture: companionMouseCaptured }))
  companionWindow.setIgnoreMouseEvents(shouldIgnore, shouldIgnore ? { forward: true } : undefined)
}

function syncDesktopWindowBounds(): void {
  if (!companionWindow || companionWindow.isDestroyed()) return
  const bounds = desktopBounds()
  const current = companionWindow.getBounds()
  if (current.x !== bounds.x || current.y !== bounds.y || current.width !== bounds.width || current.height !== bounds.height) {
    companionWindow.setBounds(bounds)
    companionHitRegions = [{ x: 0, y: 0, width: 1, height: 1 }]
    companionWindow.setShape(companionHitRegions)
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
  companionWindow.on('close', (event) => { if (!shouldQuit) event.preventDefault() })

  companionHitRegions = [{ x: 0, y: 0, width: 1, height: 1 }]
  companionWindow.setShape(companionHitRegions)
  companionIgnoringMouse = true
  companionWindow.setIgnoreMouseEvents(true, { forward: true })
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

function createBrainDashboard(): void {
  if (brainDashboard && !brainDashboard.isDestroyed()) { brainDashboard.show(); brainDashboard.focus(); void brain?.snapshot().then((snapshot) => brainDashboard?.webContents.send('mochi:brain:snapshot', snapshot)); return }
  brainDashboard = new BrowserWindow({ width: 960, height: 740, minWidth: 760, minHeight: 560, title: 'Mochi Cognitive Dashboard', backgroundColor: '#10111a', autoHideMenuBar: true, webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } })
  if (process.env.ELECTRON_RENDERER_URL) { const url = new URL(process.env.ELECTRON_RENDERER_URL); url.searchParams.set('view', 'cognitive'); void brainDashboard.loadURL(url.toString()) }
  else void brainDashboard.loadFile(join(__dirname, '../renderer/index.html'), { query: { view: 'cognitive' } })
  brainDashboard.on('closed', () => { brainDashboard = null })
  brainDashboard.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  brainDashboard.webContents.on('will-navigate', (event, url) => { const allowed = process.env.ELECTRON_RENDERER_URL; if (allowed && url.startsWith(allowed)) return; event.preventDefault() })
}

function createQuickChat(): void {
  if (quickChatWindow && !quickChatWindow.isDestroyed()) { quickChatWindow.show(); quickChatWindow.focus(); return }
  const point = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(point)
  const width = 440
  const height = 230
  const x = Math.max(display.workArea.x, display.workArea.x + display.workArea.width - width - 18)
  const y = Math.max(display.workArea.y, display.workArea.y + display.workArea.height - height - 18)
  quickChatWindow = new BrowserWindow({ x, y, width, height, minWidth: 360, minHeight: 210, resizable: true, title: 'Chat with Mochi', backgroundColor: '#11121a', autoHideMenuBar: true, show: false, alwaysOnTop: true, webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } })
  if (process.env.ELECTRON_RENDERER_URL) { const url = new URL(process.env.ELECTRON_RENDERER_URL); url.searchParams.set('view', 'chat'); void quickChatWindow.loadURL(url.toString()) }
  else void quickChatWindow.loadFile(join(__dirname, '../renderer/index.html'), { query: { view: 'chat' } })
  quickChatWindow.once('ready-to-show', () => { quickChatWindow?.show(); quickChatWindow?.focus() })
  quickChatWindow.on('closed', () => { quickChatWindow = null })
  quickChatWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  quickChatWindow.webContents.on('will-navigate', (event, url) => { const allowed = process.env.ELECTRON_RENDERER_URL; if (allowed && url.startsWith(allowed)) return; event.preventDefault() })
}

function updateBehaviourSettings(update: Partial<BehaviourSettings>): void {
  behaviourSettings = normaliseBehaviourSettings({ ...behaviourSettings, ...update })
  void brain?.configure({ dnd: behaviourSettings.doNotDisturb, autonomyLevel: behaviourSettings.autonomousEnabled ? 'HIGH' : 'LOW' })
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
    { label: 'Chat with Mochi…  (Ctrl+Shift+M)', click: createQuickChat },
    { label: 'Cognitive dashboard', click: createBrainDashboard },
    {
      label: 'Character actions',
      submenu: [
        { label: 'Walk across screen', click: () => requestCharacterAction('WALKING') },
        { label: 'Wave', click: () => requestCharacterAction('WAVING') },
        { label: 'Look around', click: () => requestCharacterAction('LOOKING_AROUND') },
        { label: 'Sit', click: () => requestCharacterAction('SITTING') },
        { label: 'Dance', click: () => requestCharacterAction('HAPPY') },
        { label: 'Get excited', click: () => requestCharacterAction('EXCITED') },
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
ipcMain.handle('mochi:voice:get-settings', () => ({ ...voiceSettings, apiKeyConfigured: Boolean(process.env.ELEVENLABS_API_KEY) }))
ipcMain.handle('mochi:voice:set-settings', (_event, value: unknown) => saveVoiceSettings(value))
ipcMain.handle('mochi:voice:list', async () => elevenLabs.listMyVoices())
ipcMain.handle('mochi:voice:synthesize', async (_event, value: unknown) => {
  const text = z.string().trim().min(1).max(3000).parse(value)
  return elevenLabs.synthesize(text, voiceSettings)
})
ipcMain.handle('mochi:get-desktop-layout', (): DesktopLayout => ({ bounds: desktopBounds(), characterPosition: lastCharacterPosition ?? readCharacterPosition() }))
ipcMain.handle('mochi:set-character-position', (_event, position: CharacterPosition) => {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return false
  saveCharacterPosition(position)
  return true
})
ipcMain.handle('mochi:set-character-hit-region', (_event, value: unknown) => {
  const regionSchema = z.object({ x: z.number().finite(), y: z.number().finite(), width: z.number().finite().positive(), height: z.number().finite().positive() }).strict()
  const regionsSchema = z.array(regionSchema).max(256)
  const shapeSchema = z.object({ interactive: regionsSchema.min(1), visualOnly: regionsSchema.optional() }).strict()
  const parsed = z.union([regionSchema, regionsSchema.min(1), shapeSchema]).safeParse(value)
  if (!parsed.success) return false
  applyCharacterHitRegion(parsed.data)
  return true
})
ipcMain.handle('mochi:set-mouse-capture', (_event, value: unknown) => {
  if (typeof value !== 'boolean') return false
  companionMouseCaptured = value
  const bounds = companionWindow?.getBounds()
  if (bounds) updateCompanionMouseRouting({ x: screen.getCursorScreenPoint().x - bounds.x, y: screen.getCursorScreenPoint().y - bounds.y })
  return true
})

ipcMain.handle('mochi:brain:snapshot', async () => { if (!brain) throw new Error('Cognitive runtime is not ready.'); return brain.snapshot() })
ipcMain.handle('mochi:brain:message', async (_event, value: unknown) => { if (!brain) throw new Error('Cognitive runtime is not ready.'); const text = z.string().trim().min(1).max(2000).parse(value); return brain.sendMessage(text) })
ipcMain.handle('mochi:brain:configure', async (_event, value: unknown) => {
  if (!brain) throw new Error('Cognitive runtime is not ready.')
  const settings = brainSettingsUpdateSchema.parse(value)
  await brain.configure(settings)
  const behaviourUpdate: Partial<BehaviourSettings> = {}
  if (settings.autonomyLevel) behaviourUpdate.autonomousEnabled = settings.autonomyLevel !== 'LOW'
  if (settings.dnd !== undefined) behaviourUpdate.doNotDisturb = settings.dnd
  if (Object.keys(behaviourUpdate).length) { behaviourSettings = normaliseBehaviourSettings({ ...behaviourSettings, ...behaviourUpdate }); saveBehaviourSettings(); createTray() }
})
ipcMain.handle('mochi:brain:memory:create', async (_event, value: unknown) => { if (!brain) throw new Error('Cognitive runtime is not ready.'); const input = z.object({ category: z.enum(['EPISODIC', 'SEMANTIC']), content: z.string().trim().min(1).max(1000), tags: z.array(z.string().max(32)).max(8).optional() }).strict().parse(value); await brain.createMemory(input) })
ipcMain.handle('mochi:brain:memory:delete', async (_event, value: unknown) => { if (!brain) throw new Error('Cognitive runtime is not ready.'); const id = z.string().uuid().parse(value); await brain.deleteMemory(id) })
ipcMain.handle('mochi:brain:goal:complete', async (_event, id: unknown, status: unknown) => { if (!brain) throw new Error('Cognitive runtime is not ready.'); await brain.completeGoal(z.string().uuid().parse(id), z.enum(['COMPLETED', 'CANCELLED', 'FAILED']).parse(status)) })
ipcMain.handle('mochi:brain:event', async (_event, value: unknown) => { if (!brain) throw new Error('Cognitive runtime is not ready.'); const type = z.enum(['USER_INTERACTION', 'CHARACTER_CLICKED', 'CHARACTER_DRAGGED']).parse(value); await brain.handleEvent({ id: randomUUID(), type, at: Date.now(), payload: {} }) })
ipcMain.handle('mochi:brain:cycle', async () => { if (!brain) throw new Error('Cognitive runtime is not ready.'); return brain.handleEvent({ id: randomUUID(), type: 'AUTONOMOUS_CYCLE_DUE', at: Date.now(), payload: {} }) })
ipcMain.handle('mochi:brain:close', () => brainDashboard?.close())
ipcMain.handle('mochi:chat:close', () => quickChatWindow?.close())

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const url = details.requestingUrl || webContents.getURL()
    const isLocalApp = url.startsWith('file://') || (() => { try { const parsed = new URL(url); return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') } catch { return false } })()
    const mediaTypes = permission === 'media' ? (details as Electron.MediaAccessPermissionRequest).mediaTypes : undefined
    const audioOnly = mediaTypes?.length === 1 && mediaTypes[0] === 'audio'
    callback(isLocalApp && audioOnly)
  })
  loadBehaviourSettings()
  loadVoiceSettings()
  elevenLabs = new ElevenLabsTTSProvider(() => process.env.ELEVENLABS_API_KEY)
  // Keep the existing character activity controls and the cognitive scheduler on one preference source.
  lastCharacterPosition = readCharacterPosition()
  createCompanionWindow()
  createTray()
  globalShortcut.register('Control+Shift+M', createQuickChat)
  let lastPointer = ''
  pointerPollTimer = setInterval(() => {
    if (!companionWindow || companionWindow.isDestroyed() || companionWindow.isMinimized()) return
    const cursor = screen.getCursorScreenPoint()
    const bounds = companionWindow.getBounds()
    const point = { x: cursor.x - bounds.x, y: cursor.y - bounds.y }
    updateCompanionMouseRouting(point)
    const current = `${point.x},${point.y}`
    if (current === lastPointer) return
    lastPointer = current
    companionWindow.webContents.send('mochi:pointer-position', point)
  }, 12)
  dotenv.config({ path: join(app.getAppPath(), '.env') })
  dotenv.config({ path: join(app.getPath('userData'), '.env'), override: false })
  const brainStore = new CognitiveStore(join(app.getPath('userData'), 'mochi-brain.sqlite'))
  brain = new CognitiveRuntime(brainStore, () => process.env.GEMINI_API_KEY, (action) => requestCharacterAction(action as CharacterAction))
  void brain.start(companionWindow!).then(() => brain?.configure({ dnd: behaviourSettings.doNotDisturb, autonomyLevel: behaviourSettings.autonomousEnabled ? 'HIGH' : 'LOW' }))
  screen.on('display-metrics-changed', syncDesktopWindowBounds)
  screen.on('display-removed', syncDesktopWindowBounds)
  screen.on('display-added', syncDesktopWindowBounds)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createCompanionWindow()
  })
})

app.on('before-quit', () => {
  shouldQuit = true
  globalShortcut.unregisterAll()
  if (pointerPollTimer) clearInterval(pointerPollTimer)
  void brain?.stop()
  if (positionSaveTimer) clearTimeout(positionSaveTimer)
  if (lastCharacterPosition) {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(positionPath(), JSON.stringify(lastCharacterPosition, null, 2), 'utf8')
  }
})

app.on('window-all-closed', () => {
  // Intentionally keep the application alive in the system tray on Windows.
})

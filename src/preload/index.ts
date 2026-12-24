import { contextBridge, ipcRenderer } from 'electron'

const mochiApi = {
  getVersion: (): Promise<string> => ipcRenderer.invoke('mochi:get-version'),
  hide: (): Promise<void> => ipcRenderer.invoke('mochi:hide'),
  show: (): Promise<void> => ipcRenderer.invoke('mochi:show')
}

contextBridge.exposeInMainWorld('mochi', mochiApi)

export type MochiApi = typeof mochiApi

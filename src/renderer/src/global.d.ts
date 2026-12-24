export {}

declare global {
  interface Window {
    mochi: {
      getVersion: () => Promise<string>
      hide: () => Promise<void>
      show: () => Promise<void>
    }
  }
}

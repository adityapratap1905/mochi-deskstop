export type DesktopPoint = { x: number; y: number }
export type DesktopBounds = { x: number; y: number; width: number; height: number }
export type CharacterHitRegion = { x: number; y: number; width: number; height: number }
export type CharacterHitRegions = CharacterHitRegion[]
export type CharacterHitShape = { interactive: CharacterHitRegions; visualOnly?: CharacterHitRegions }
export type DesktopLayout = { bounds: DesktopBounds; characterPosition: DesktopPoint }

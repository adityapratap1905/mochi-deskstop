import { animationNames, type AnimationName } from './AnimationTypes'

const ANIMATION_ROOT = '/mixamo/'
const ANIMATION_FILE: Record<AnimationName, string> = {
  idle: 'idle.fbx',
  walk: 'walk.fbx',
  wave: 'wave.fbx',
  sitting: 'sitting.fbx',
  dance: 'dance.fbx',
  jump: 'jump.fbx',
  excited: 'Excited.fbx'
}

export const animationAssetRegistry: Readonly<Record<AnimationName, string>> = Object.freeze(
  Object.fromEntries(animationNames.map((name) => [name, `${ANIMATION_ROOT}${ANIMATION_FILE[name]}`])) as Record<AnimationName, string>
)

/** Only app-bundled animation files are loadable. Reject absolute, remote, and traversal paths. */
export function resolveAnimationAssetPath(
  path: string,
  origin = typeof window === 'undefined' ? 'file:///mochi/index.html' : window.location.href
): string {
  if (!path.startsWith(ANIMATION_ROOT) || path.includes('..') || path.includes('\\') || path.includes('?') || path.includes('#')) {
    throw new Error(`Animation path must be inside ${ANIMATION_ROOT}`)
  }
  const fileName = path.slice(ANIMATION_ROOT.length)
  if (!animationNames.some((name) => ANIMATION_FILE[name] === fileName)) {
    throw new Error(`Animation file is not registered: ${fileName}`)
  }
  return new URL(path.slice(1), origin).toString()
}


import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader, useThree, type ThreeEvent } from '@react-three/fiber'
import { Box3, Euler, Quaternion, Vector3 } from 'three'
import type { OrthographicCamera } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMUtils, type VRM } from '@pixiv/three-vrm'
import type { CharacterConfig } from './characterConfig'
import { CharacterAnimationController } from './CharacterAnimationController'
import { AnimationManager } from './AnimationManager'
import { animationForBehaviour, isOneShotAnimation } from './AnimationStateMap'
import { approachAngle, calculateWalkPlaybackRate, calculateWalkSpeed } from './CharacterMovement'
import type { AnimationName } from './AnimationTypes'
import type { CharacterInteractionController } from './CharacterInteractionController'

type Props = { vrm: VRM; config: CharacterConfig; interaction: CharacterInteractionController; getSpeechElement: () => HTMLDivElement | null; getChatElement: () => HTMLDivElement | null; includeChatHitRegion: boolean }
type Point = { x: number; y: number }

const SHAPE_PADDING = 86
const SCREEN_PADDING = 14
const HIT_SAMPLE_WIDTH = 160
const HIT_SAMPLE_HEIGHT = 90

function sampleCharacterHitRegions(canvas: HTMLCanvasElement, viewportWidth: number, viewportHeight: number, sampler: HTMLCanvasElement): Array<{ x: number; y: number; width: number; height: number }> {
  const context = sampler.getContext('2d', { willReadFrequently: true })
  if (!context || viewportWidth <= 0 || viewportHeight <= 0) return []
  context.clearRect(0, 0, HIT_SAMPLE_WIDTH, HIT_SAMPLE_HEIGHT)
  context.drawImage(canvas, 0, 0, HIT_SAMPLE_WIDTH, HIT_SAMPLE_HEIGHT)
  const pixels = context.getImageData(0, 0, HIT_SAMPLE_WIDTH, HIT_SAMPLE_HEIGHT).data
  const open = new Map<string, { x: number; y: number; width: number; height: number }>()
  const complete: Array<{ x: number; y: number; width: number; height: number }> = []
  const sx = viewportWidth / HIT_SAMPLE_WIDTH
  const sy = viewportHeight / HIT_SAMPLE_HEIGHT
  for (let row = 0; row < HIT_SAMPLE_HEIGHT; row += 1) {
    const spans: Array<[number, number]> = []
    let start = -1
    for (let column = 0; column < HIT_SAMPLE_WIDTH; column += 1) {
      const alpha = pixels[(row * HIT_SAMPLE_WIDTH + column) * 4 + 3]
      if (alpha >= 20 && start < 0) start = column
      if ((alpha < 20 || column === HIT_SAMPLE_WIDTH - 1) && start >= 0) {
        const end = alpha >= 20 && column === HIT_SAMPLE_WIDTH - 1 ? column + 1 : column
        spans.push([start, end])
        start = -1
      }
    }
    const keys = new Set(spans.map(([left, right]) => `${left}:${right}`))
    for (const [key, region] of open) if (!keys.has(key)) { complete.push(region); open.delete(key) }
    for (const [left, right] of spans) {
      const key = `${left}:${right}`
      const region = open.get(key)
      if (region) region.height += sy
      else open.set(key, { x: left * sx, y: row * sy, width: (right - left) * sx, height: sy })
    }
  }
  complete.push(...open.values())
  return complete.slice(0, 240)
}

export function VRMCharacter({ vrm, config, interaction, getSpeechElement, getChatElement, includeChatHitRegion }: Props) {
  const controller = useMemo(() => new CharacterAnimationController(vrm, config), [vrm, config])
  const animationManager = useMemo(() => new AnimationManager(vrm), [vrm])
  const fittedSize = useRef(new Vector3(config.referenceHeight * config.scale, config.referenceHeight * config.scale, 0))
  const fittedCenter = useRef(new Vector3(0, config.referenceHeight * config.scale * 0.5, 0))
  const screenPosition = useRef<Point | null>(null)
  const walkTarget = useRef<Point | null>(null)
  const walkVelocity = useRef(0)
  const cursorPosition = useRef<Point | null>(null)
  const headRest = useRef<Quaternion | null>(null)
  const previousState = useRef('IDLE')
  const lastAnimationState = useRef<string | null>(null)
  const facingYaw = useRef(0)
  const hitRegionElapsed = useRef(0)
  const hitSampler = useRef<HTMLCanvasElement | null>(null)
  const hitShapeDiagnosed = useRef(false)
  const drag = useRef({ active: false, moved: false, offsetX: 0, offsetY: 0, startX: 0, startY: 0 })
  const vrmDisposalTimer = useRef<number | null>(null)
  const animationDisposalTimer = useRef<number | null>(null)
  const { camera, size: viewport } = useThree()

  useLayoutEffect(() => {
    if (vrmDisposalTimer.current !== null) {
      window.clearTimeout(vrmDisposalTimer.current)
      vrmDisposalTimer.current = null
    }
    controller.applyRestPose(config)
    vrm.scene.position.set(0, 0, 0)
    const originalBounds = new Box3().setFromObject(vrm.scene)
    const originalSize = originalBounds.getSize(new Vector3())
    const targetHeight = config.referenceHeight * config.scale
    const scale = originalSize.y > 0 ? targetHeight / originalSize.y : 1

    vrm.scene.scale.setScalar(scale)
    vrm.scene.updateMatrixWorld(true)
    const scaledBounds = new Box3().setFromObject(vrm.scene)
    const scaledCenter = scaledBounds.getCenter(new Vector3())
    vrm.scene.position.set(-scaledCenter.x, -scaledBounds.min.y, -scaledCenter.z)
    vrm.scene.updateMatrixWorld(true)
    const fittedBounds = new Box3().setFromObject(vrm.scene)
    fittedBounds.getSize(fittedSize.current)
    fittedBounds.getCenter(fittedCenter.current)
    controller.captureRootRestTransform()
    const head = vrm.humanoid?.getNormalizedBoneNode('head')
    if (head) headRest.current = head.quaternion.clone()

    return () => {
      // React StrictMode replays effects in development. Defer disposal one task
      // so its immediate setup replay can cancel it and reuse the live VRM safely.
      vrmDisposalTimer.current = window.setTimeout(() => {
        VRMUtils.deepDispose(vrm.scene)
        useLoader.clear(GLTFLoader, config.modelUrl)
        vrmDisposalTimer.current = null
      }, 0)
    }
  }, [camera, config, controller, vrm])

  useEffect(() => {
    if (animationDisposalTimer.current !== null) {
      window.clearTimeout(animationDisposalTimer.current)
      animationDisposalTimer.current = null
    }
    let active = true
    void window.mochi.getDesktopLayout().then((layout) => {
      if (active) screenPosition.current = layout.characterPosition
    }).catch((error: unknown) => console.error('Mochi desktop layout could not be loaded:', error))
    return () => { active = false }
  }, [])

  useEffect(() => window.mochi.onPointerPosition((point) => { cursorPosition.current = point }), [])

  useEffect(() => {
    let active = true
    void animationManager.loadConfiguredAnimations().then(() => {
      if (!active) return
      const loaded = animationManager.getLoadedCount()
      if (window.location.protocol === 'http:') {
        console.warn('[Mochi animation diagnostics]', JSON.stringify({
          loadedCount: loaded,
          animations: animationManager.getDiagnostics()
        }))
      }
      if (loaded > 0) {
        controller.restoreProceduralRestPose()
        animationManager.crossFadeTo('idle', 0.35)
      }
    })
    return () => {
      active = false
      animationDisposalTimer.current = window.setTimeout(() => {
        animationManager.dispose()
        animationDisposalTimer.current = null
      }, 0)
    }
  }, [animationManager, controller])

  useEffect(() => {
    if (!('isOrthographicCamera' in camera) || !(camera as OrthographicCamera).isOrthographicCamera) return
    const orthographicCamera = camera as OrthographicCamera
    const availableWidth = Math.max(1, viewport.width - config.camera.safePadding * 2)
    const availableHeight = Math.max(1, viewport.height - config.camera.safePadding * 2)
    const fitWidth = fittedSize.current.x > 0 ? availableWidth / fittedSize.current.x : config.camera.maxZoom
    const fitHeight = fittedSize.current.y > 0 ? availableHeight / fittedSize.current.y : config.camera.maxZoom
    orthographicCamera.zoom = Math.min(config.camera.maxZoom, fitWidth * 0.88, fitHeight * 0.88)
    orthographicCamera.position.set(fittedCenter.current.x, fittedCenter.current.y, fittedCenter.current.z + config.camera.distance)
    orthographicCamera.lookAt(fittedCenter.current)
    orthographicCamera.updateProjectionMatrix()
  }, [camera, config, viewport.height, viewport.width])

  const clampPosition = (point: Point, zoom: number): Point => {
    const halfWidth = fittedSize.current.x * zoom * 0.5 + SCREEN_PADDING
    const characterHeight = fittedSize.current.y * zoom
    return {
      x: Math.min(Math.max(halfWidth, point.x), Math.max(halfWidth, viewport.width - halfWidth)),
      y: Math.min(Math.max(characterHeight + SCREEN_PADDING, point.y), Math.max(characterHeight + SCREEN_PADDING, viewport.height - SCREEN_PADDING))
    }
  }

  const chooseWalkTarget = (position: Point, zoom: number): Point => {
    const halfWidth = fittedSize.current.x * zoom * 0.5 + SCREEN_PADDING
    const characterHeight = fittedSize.current.y * zoom
    const left = halfWidth
    const right = Math.max(left, viewport.width - halfWidth)
    return { x: position.x < viewport.width * 0.5 ? right : left, y: position.y }
  }

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const position = screenPosition.current
    if (!position) return
    const pointerTarget = event.target as (EventTarget & { setPointerCapture: (pointerId: number) => void }) | null
    pointerTarget?.setPointerCapture(event.pointerId)
    void window.mochi.setMouseCapture(true)
    drag.current = {
      active: true,
      moved: false,
      offsetX: position.x - event.nativeEvent.clientX,
      offsetY: position.y - event.nativeEvent.clientY,
      startX: event.nativeEvent.clientX,
      startY: event.nativeEvent.clientY
    }
    walkTarget.current = null
    interaction.onUserInteraction()
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (!drag.current.active) return
    const dx = event.nativeEvent.clientX - drag.current.startX
    const dy = event.nativeEvent.clientY - drag.current.startY
    if (Math.hypot(dx, dy) > 5) drag.current.moved = true
    const zoom = 'zoom' in camera ? Number(camera.zoom) : 1
    screenPosition.current = clampPosition({
      x: event.nativeEvent.clientX + drag.current.offsetX,
      y: event.nativeEvent.clientY + drag.current.offsetY
    }, zoom)
  }

  const onPointerUp = (event: ThreeEvent<PointerEvent>) => {
    if (!drag.current.active) return
    void window.mochi.setMouseCapture(false)
    drag.current.active = false
    const pointerTarget = event.target as (EventTarget & { releasePointerCapture: (pointerId: number) => void }) | null
    pointerTarget?.releasePointerCapture(event.pointerId)
    const position = screenPosition.current
    if (position) void window.mochi.setCharacterPosition(position)
    if (!drag.current.moved) interaction.onCharacterClicked()
    else interaction.onCharacterDragged()
  }

  useFrame((_, delta) => {
    const safeDelta = Math.min(delta, 1 / 15)
    const snapshot = interaction.update(safeDelta)
    const orthographicCamera = camera as OrthographicCamera
    const zoom = orthographicCamera.zoom || 1
    const position = screenPosition.current ?? clampPosition({
      x: viewport.width - fittedSize.current.x * zoom * 0.5 - SCREEN_PADDING,
      y: viewport.height - SCREEN_PADDING
    }, zoom)
    screenPosition.current = position

    if (!drag.current.active && snapshot.to === 'WALKING' && previousState.current !== 'WALKING') {
      walkTarget.current = chooseWalkTarget(position, zoom)
      walkVelocity.current = 0
    }
    if (drag.current.active) {
      walkTarget.current = null
      walkVelocity.current = 0
    } else if (snapshot.to === 'WALKING' && walkTarget.current) {
      const dx = walkTarget.current.x - position.x
      const dy = walkTarget.current.y - position.y
      const distance = Math.hypot(dx, dy)
      const cycleDuration = animationManager.getClipDuration('walk')
      const cruiseSpeed = calculateWalkSpeed(fittedSize.current.y * zoom, cycleDuration)
      const brakingDistance = Math.max(90, fittedSize.current.y * zoom * 0.28)
      const targetSpeed = cruiseSpeed * Math.min(1, distance / brakingDistance)
      walkVelocity.current += (targetSpeed - walkVelocity.current) * (1 - Math.exp(-4.5 * safeDelta))
      const step = walkVelocity.current * safeDelta
      if (distance <= step) {
        position.x = walkTarget.current.x
        position.y = walkTarget.current.y
        walkTarget.current = null
        walkVelocity.current = 0
        interaction.onWalkCompleted()
      } else {
        position.x += dx / distance * step
        position.y += dy / distance * step
      }
    } else if (previousState.current === 'WALKING' && snapshot.to !== 'WALKING') {
      walkTarget.current = null
      walkVelocity.current = 0
      void window.mochi.setCharacterPosition(position)
    }

    previousState.current = snapshot.to
    const desiredAnimation = animationForBehaviour(snapshot.to)
    const isOneShot = isOneShotAnimation(desiredAnimation)
    const characterHeightPixels = fittedSize.current.y * zoom
    const walkCycleDuration = animationManager.getClipDuration('walk')
    const walkTravelSpeed = calculateWalkSpeed(characterHeightPixels, walkCycleDuration)
    const walkPlaybackRate = calculateWalkPlaybackRate(characterHeightPixels, walkCycleDuration, walkTravelSpeed)
    if (snapshot.to !== lastAnimationState.current) {
      lastAnimationState.current = snapshot.to
      const hadFullBodyAnimation = animationManager.getCurrentAnimation() !== null
      const started = isOneShot
        ? animationManager.playOnce(desiredAnimation)
        : animationManager.crossFadeTo(desiredAnimation, 0.35)
      if (window.location.protocol === 'http:') {
        console.warn('[Mochi animation state]', JSON.stringify({
          behaviour: snapshot.to,
          animation: desiredAnimation,
          started,
          clipDuration: animationManager.getClipDuration(desiredAnimation) ?? null,
          loadedCount: animationManager.getLoadedCount()
        }))
      }
      if (started) {
        if (!hadFullBodyAnimation) controller.restoreProceduralRestPose()
        if (desiredAnimation === 'walk') animationManager.setPlaybackRate('walk', walkPlaybackRate)
      } else if (desiredAnimation !== 'idle') {
        // Missing action assets keep the existing tested procedural action available.
        animationManager.stopAnimation()
      }
    }
    if (snapshot.to === 'WALKING' && animationManager.getCurrentAnimation() === 'walk') {
      animationManager.setPlaybackRate('walk', walkPlaybackRate)
    }

    const fullBodyAnimationActive = animationManager.getCurrentAnimation() !== null
    controller.update(safeDelta, snapshot, interaction.animationIntensity, fullBodyAnimationActive)
    animationManager.update(safeDelta)
    const directionX = walkTarget.current ? walkTarget.current.x - position.x : 0
    const targetYaw = snapshot.to === 'WALKING' && Math.abs(directionX) > 0.5
      ? Math.sign(directionX) * Math.PI * 0.5
      : 0
    facingYaw.current = approachAngle(facingYaw.current, targetYaw, safeDelta)
    controller.applyScreenOffset(
      (position.x - viewport.width * 0.5) / zoom,
      fittedCenter.current.y + (viewport.height * 0.5 - position.y) / zoom,
      facingYaw.current
    )
    const head = vrm.humanoid?.getNormalizedBoneNode('head')
    const cursor = cursorPosition.current
    if (head && headRest.current) {
      const headScreen = { x: position.x, y: position.y - fittedSize.current.y * zoom * 0.82 }
      const dx = cursor ? cursor.x - headScreen.x : 0
      const dy = cursor ? cursor.y - headScreen.y : 0
      const distance = Math.hypot(dx, dy)
      const influence = cursor ? Math.max(0, Math.min(1, 1 - Math.max(0, distance - 70) / 500)) : 0
      const yaw = Math.max(-0.42, Math.min(0.42, dx / 420)) * influence
      const pitch = Math.max(-0.25, Math.min(0.25, dy / 360)) * influence
      const target = headRest.current.clone().multiply(new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ')))
      head.quaternion.slerp(target, 1 - Math.exp(-7 * safeDelta))
    }
    vrm.update(safeDelta)

    hitRegionElapsed.current += safeDelta
    if (hitRegionElapsed.current >= 0.1) {
      hitRegionElapsed.current = 0
      const regionWidth = fittedSize.current.x * zoom + SHAPE_PADDING * 2
      const regionHeight = fittedSize.current.y * zoom + SHAPE_PADDING * 2
      const characterX = position.x - regionWidth * 0.5
      const characterY = position.y - fittedSize.current.y * zoom - SHAPE_PADDING
      const bubble = getSpeechElement()
      let visualOnlyRegions: Array<{ x: number; y: number; width: number; height: number }> = []
      if (bubble) {
        const bubbleWidth = Math.min(260, viewport.width * 0.34)
        const bubbleHeight = Math.min(190, viewport.height * 0.34)
        const bubbleX = characterX + regionWidth + 12 + bubbleWidth <= viewport.width ? characterX + regionWidth + 12 : Math.max(0, characterX - bubbleWidth - 12)
        const bubbleY = Math.max(0, Math.min(viewport.height - bubbleHeight, characterY + 30))
        bubble.style.left = `${bubbleX}px`
        bubble.style.top = `${bubbleY}px`
        bubble.style.width = `${bubbleWidth}px`
        const bubbleBounds = bubble.getBoundingClientRect()
        if (bubbleBounds.width > 0 && bubbleBounds.height > 0) visualOnlyRegions = [{ x: bubbleBounds.left, y: bubbleBounds.top, width: bubbleBounds.width, height: bubbleBounds.height }]
      }
      const chat = getChatElement()
      let regions: Array<{ x: number; y: number; width: number; height: number }> = []
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.character-canvas')
      if (canvas) {
        if (!hitSampler.current) {
          hitSampler.current = document.createElement('canvas')
          hitSampler.current.width = HIT_SAMPLE_WIDTH
          hitSampler.current.height = HIT_SAMPLE_HEIGHT
        }
        try { regions = sampleCharacterHitRegions(canvas, viewport.width, viewport.height, hitSampler.current) } catch { regions = [] }
      }
      if (regions.length === 0) regions = [{ x: characterX, y: characterY, width: regionWidth, height: regionHeight }]
      if (!hitShapeDiagnosed.current && canvas && canvas.width > 0 && canvas.height > 0) {
        hitShapeDiagnosed.current = true
        const covered = regions.reduce((sum, region) => sum + region.width * region.height, 0) / Math.max(1, viewport.width * viewport.height)
        console.warn('[Mochi hit-shape diagnostic]', JSON.stringify({ canvasWidth: canvas?.width ?? 0, canvasHeight: canvas?.height ?? 0, regionCount: regions.length, coveredViewportFraction: Number(covered.toFixed(3)) }))
      }
      if (includeChatHitRegion && chat) {
        const chatWidth = Math.min(420, viewport.width - 24)
        const chatHeight = 56
        chat.style.width = `${chatWidth}px`
        if (chat.dataset.positioned !== 'true') {
          const chatX = Math.max(12, Math.min(viewport.width - chatWidth - 12, position.x - chatWidth * 0.5))
          const belowCharacter = position.y + 12
          const chatY = belowCharacter + chatHeight <= viewport.height - 8
            ? belowCharacter
            : Math.max(8, position.y - chatHeight - 16)
          chat.style.left = `${chatX}px`
          chat.style.top = `${chatY}px`
          chat.dataset.positioned = 'true'
        }
        const chatX = Number.parseFloat(chat.style.left) || 0
        const chatY = Number.parseFloat(chat.style.top) || 0
        regions.push({ x: chatX, y: chatY, width: chatWidth, height: chatHeight })
      }
      if (chat?.dataset.dragging !== 'true') {
        void window.mochi.setCharacterHitRegion({ interactive: regions, visualOnly: visualOnlyRegions })
      }
    }
  })

  return (
    <primitive
      object={vrm.scene}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  )
}

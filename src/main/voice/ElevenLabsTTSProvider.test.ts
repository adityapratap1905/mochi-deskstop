import { describe, expect, it } from 'vitest'
import { formatElevenLabsError } from './ElevenLabsTTSProvider'

describe('ElevenLabs API errors', () => {
  it('explains the free-plan Voice Library restriction and gives an account voice path', () => {
    expect(formatElevenLabsError(402, '{"code":"paid_plan_required","message":"Free users cannot use library voices via the API"}').message).toMatch(/Voice Library.*current API plan|current API plan.*Voice Library/i)
  })

  it('distinguishes an invalid key, a missing voice, and exhausted usage', () => {
    expect(formatElevenLabsError(401, 'unauthorized').message).toMatch(/API key/)
    expect(formatElevenLabsError(404, 'not found').message).toMatch(/voice ID/)
    expect(formatElevenLabsError(429, 'quota').message).toMatch(/quota/)
  })
})

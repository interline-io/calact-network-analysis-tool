import { describe, expect, it } from 'vitest'
import { fitAssetName, USER_ASSET_NAME_MAX } from './user-asset'

describe('fitAssetName', () => {
  it('cuts a long name to the limit without splitting a two-unit character', () => {
    // The emoji's two code units straddle the limit, so the whole emoji goes
    const name = `${'a'.repeat(USER_ASSET_NAME_MAX - 1)}🚌 and more`
    const fit = fitAssetName(name)
    expect(fit).toBe('a'.repeat(USER_ASSET_NAME_MAX - 1))
    expect(fit.length).toBeLessThanOrEqual(USER_ASSET_NAME_MAX)
  })

  it('keeps a name within the limit, trimmed', () => {
    expect(fitAssetName('  Portland 🚌 ')).toBe('Portland 🚌')
  })
})

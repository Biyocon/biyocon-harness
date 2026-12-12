import { describe, expect, it } from 'vitest'
import { PREPARED_READ_ONLY_BOOT_MODE, resolvePreparedReadOnly } from '../src/profile-boot.ts'

describe('resolvePreparedReadOnly', () => {
  it('keeps the ordinary boot when DSH_PROFILE_BOOT_MODE is unset or empty', () => {
    expect(resolvePreparedReadOnly(undefined)).toBe(false)
    expect(resolvePreparedReadOnly('')).toBe(false)
  })

  it('selects the prepared read-only boot only for its exact value', () => {
    expect(PREPARED_READ_ONLY_BOOT_MODE).toBe('prepared-read-only')
    expect(resolvePreparedReadOnly('prepared-read-only')).toBe(true)
  })

  it('rejects any other value instead of falling back to a mutable boot', () => {
    for (const value of ['prepared-readonly', 'Prepared-Read-Only', ' prepared-read-only', '1', 'true']) {
      expect(() => resolvePreparedReadOnly(value)).toThrow(`unsupported DSH_PROFILE_BOOT_MODE ${JSON.stringify(value)}`)
    }
  })
})

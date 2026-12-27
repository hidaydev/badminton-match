import { describe, expect, it } from 'vitest'
import { initials } from './initials'

describe('initials', () => {
  it('reads the base name and skips a parenthesised note', () => {
    expect(initials('Surya (Dika)')).toBe('SU')
    expect(initials('Budi Santoso (temen)')).toBe('BS')
  })

  it('keeps two initials for names without a note', () => {
    expect(initials('Bowo')).toBe('BO')
    expect(initials('Andi Wijaya')).toBe('AW')
  })

  it('returns ? when no name is left once the note is removed', () => {
    expect(initials('   ')).toBe('?')
    expect(initials('(Dika)')).toBe('?')
  })
})

import { describe, expect, it } from 'vitest'
import { TEXTS, money, pickLang, price } from '../src/i18n'

describe('texts', () => {
  it('has every text in both languages', () => {
    expect(Object.keys(TEXTS.en).sort()).toEqual(Object.keys(TEXTS.fr).sort())
    for (const lang of ['fr', 'en'] as const)
      for (const v of Object.values(TEXTS[lang])) if (typeof v === 'string') expect(v.trim()).not.toBe('')
  })
  it('follows the saved choice, then the browser, then English', () => {
    expect(pickLang('en', ['fr-FR'])).toBe('en')
    expect(pickLang(null, ['de-DE', 'fr-CA'])).toBe('fr')
    expect(pickLang('xx', ['de-DE'])).toBe('en')
  })
  it('writes amounts the local way', () => {
    expect(money('fr', 48.4)).toMatch(/^\+48\s€$/)
    expect(money('en', -1200)).toBe('−€1,200')
    expect(price('fr', 8740)).toBe('87,40')
  })
})

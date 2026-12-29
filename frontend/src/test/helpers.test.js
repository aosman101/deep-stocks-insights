import { describe, expect, it } from 'vitest'
import { bestEdge } from '../components/predict/DirectionCheckTable'
import { searchSite } from '../components/layout/CommandPalette'
import { clampWindow, MIN_POINTS } from '../lib/chart'
import { errorText } from '../lib/errorText'
import { passwordStrength } from '../lib/password'
import { QUIZ } from '../lib/quiz'
import { insightText } from '../lib/scan'

describe('clampWindow', () => {
  it('puts a backwards drag in order', () => expect(clampWindow(50, 20, 100)).toEqual([20, 50]))
  it('never gets narrower than the minimum', () => {
    const [start, end] = clampWindow(50, 51, 100)
    expect(end - start + 1).toBe(MIN_POINTS)
  })
  it('stays inside the data at both ends', () => {
    expect(clampWindow(-30, 20, 100)).toEqual([0, 50])
    expect(clampWindow(80, 130, 100)).toEqual([49, 99])
    expect(clampWindow(-50, 500, 100)).toEqual([0, 99])
  })
  it('shows everything when there is little data', () => {
    expect(clampWindow(2, 3, 5)).toEqual([0, 4])
    expect(clampWindow(0, 0, 0)).toEqual([0, 0])
  })
})

describe('searchSite', () => {
  const pages = [{ to: '/', label: 'Home', hint: 'Market pulse' }, { to: '/world', label: 'World', hint: 'Bitcoin and headlines' }]
  const assets = [{ symbol: 'BTC', name: 'Bitcoin' }, { symbol: 'WBTC', name: 'Wrapped Bitcoin' }, { symbol: 'TSLA', name: 'Tesla' }]

  it('lists only pages before anything is typed', () => expect(searchSite('', pages, assets).map((item) => item.to)).toEqual(['/', '/world']))
  it('puts an exact symbol first, with forecast and chart', () => {
    expect(searchSite('btc', pages, assets).slice(0, 2).map((item) => item.to)).toEqual(['/markets?asset=BTC', '/markets?asset=BTC&view=chart'])
  })
  it('finds assets by name', () => expect(searchSite('tesla', pages, assets)[0].label).toBe('TSLA'))
  it('returns nothing for nonsense', () => expect(searchSite('zzzz', pages, assets)).toEqual([]))
})

describe('bestEdge', () => {
  it('ranks models with no result last', () => expect(bestEdge({})).toBe(-Infinity))
})

describe('passwordStrength', () => {
  it('counts what is still missing', () => expect(passwordStrength('abcdefg')).toMatchObject({ score: 0, tip: '1 more character needed' }))
  it('marks common and repeated passwords weak', () => {
    expect(passwordStrength('Password2026!!!!!').score).toBe(1)
    expect(passwordStrength('aaaaaaaaaaaaaaaaaaaa').score).toBe(1)
  })
  it('rewards length', () => {
    expect(passwordStrength('orchid-tram-velvet-9').score).toBe(4)
    expect(passwordStrength('orchidtram').score).toBeLessThan(passwordStrength('orchidtramvelvet').score)
  })
})

describe('errorText', () => {
  const withDetail = (detail) => ({ response: { data: { detail } } })
  it('passes plain messages through', () => expect(errorText(withDetail('Taken'), 'x')).toBe('Taken'))
  it('turns rejected fields into words', () => expect(errorText(withDetail([{ loc: ['body', 'full_name'], msg: 'too long' }]), 'x')).toBe('Full name: too long'))
  it('falls back when there is no message', () => expect(errorText(new Error('boom'), 'Try again')).toBe('Try again'))
})

describe('quiz questions', () => {
  it('each have a valid answer and different options', () => {
    QUIZ.forEach((item) => {
      expect(item.options[item.answer]).toBeTruthy()
      expect(new Set(item.options).size).toBe(item.options.length)
    })
  })
})

describe('insightText', () => {
  const insight = 'Shopify is currently priced at $175.81. The LightGBM model forecasts a fall of 0.00% to approximately $157.61 in the next session. Rsi at 65 is neutral.'
  it('drops the forecast sentence when no model is trained', () => {
    expect(insightText({ insight, model_used: 'indicators' })).toBe('Shopify is currently priced at $175.81. Rsi at 65 is neutral.')
  })
  it('keeps the text of a real forecast', () => expect(insightText({ insight, model_used: 'lightgbm' })).toBe(insight))
})

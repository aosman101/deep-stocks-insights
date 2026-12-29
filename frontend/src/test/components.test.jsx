import { useState } from 'react'
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CommandPalette from '../components/layout/CommandPalette'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import RiskPlanner from '../components/predict/RiskPlanner'
import PasswordField from '../components/ui/PasswordField'
import Quiz from '../components/ui/Quiz'
import { useChartZoom } from '../hooks/useChartZoom'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'user' } }) }))
vi.mock('../services/api', () => ({
  scannerApi: { getAssets: () => Promise.resolve({ data: { crypto: [{ symbol: 'BTC', name: 'Bitcoin' }], stocks: [{ symbol: 'TSLA', name: 'Tesla' }] } }) },
}))

beforeEach(() => localStorage.clear())

describe('AnimatedNumber', () => {
  it('shows a price at once and a dash when it is missing', () => {
    const { container, rerender } = render(<AnimatedNumber value={1234} />)
    expect(container).toHaveTextContent('1,234')
    rerender(<AnimatedNumber value={null} />)
    expect(container).toHaveTextContent('—')
  })
  it('ends exactly on the new value', async () => {
    const { container, rerender } = render(<AnimatedNumber value={10} duration={0.05} />)
    rerender(<AnimatedNumber value={250} duration={0.05} />)
    await waitFor(() => expect(container.textContent).toBe('250'))
  })
})

describe('useChartZoom', () => {
  const data = Array.from({ length: 100 }, (_, index) => index)
  it('zooms to a selection, moves, and resets', () => {
    const { result } = renderHook(() => useChartZoom(data, 'BTC'))
    expect(result.current.zoomed).toBe(false)
    act(() => result.current.select(20, 39))
    expect([result.current.visible[0], result.current.visible.at(-1)]).toEqual([20, 39])
    act(() => result.current.forward())
    expect(result.current.visible[0]).toBe(30)
    act(() => result.current.select(5, 14))   // counted from what is on screen
    expect(result.current.visible[0]).toBe(35)
    act(() => result.current.reset())
    expect(result.current.visible).toHaveLength(100)
  })
  it('starts again for a new asset', () => {
    const { result, rerender } = renderHook(({ asset }) => useChartZoom(data, asset), { initialProps: { asset: 'BTC' } })
    act(() => result.current.select(20, 39))
    rerender({ asset: 'ETH' })
    expect(result.current.zoomed).toBe(false)
  })
})

describe('CommandPalette', () => {
  it('opens an asset from the keyboard', async () => {
    const onClose = vi.fn()
    render(
      <MemoryRouter>
        <CommandPalette open onClose={onClose} />
        <Routes><Route path="/predict" element={<p>Forecast page</p>} /><Route path="*" element={null} /></Routes>
      </MemoryRouter>,
    )
    await userEvent.type(screen.getByRole('combobox'), 'tsla')
    const first = (await screen.findAllByRole('option', { name: /TSLA/ }))[0]
    expect(first).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{Enter}')
    expect(screen.getByText('Forecast page')).toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })
  it('hides the admin page from ordinary users', () => {
    render(<MemoryRouter><CommandPalette open onClose={() => {}} /></MemoryRouter>)
    expect(screen.queryByRole('option', { name: /admin/i })).not.toBeInTheDocument()
  })
})

describe('RiskPlanner', () => {
  const data = {
    asset: 'BTC', current_price: 100,
    horizons: ['1d', '3d', '7d'].map((horizon) => ({
      horizon, stops: [{ name: 'normal', label: 'Normal', long_stop: 95, short_stop: 105, distance_pct: 5, close_beyond_pct: 10 }],
    })),
  }
  it('works out the position from the money at risk', async () => {
    render(<RiskPlanner data={data} />)
    // 1% of 10,000 is 100; a stop 5 away gives 20 units, worth 2,000 = 20% of the account
    expect(within(screen.getByRole('table')).getByText('20')).toBeInTheDocument()
    expect(screen.getByText('20% of account')).toBeInTheDocument()
    const risk = screen.getByLabelText('Risk per trade')
    await userEvent.clear(risk)
    expect(screen.getByText(/Enter an account size/)).toBeInTheDocument()
    await userEvent.type(risk, '10')
    expect(screen.getByText('200% of account, needs borrowing')).toBeInTheDocument()
  })
})

describe('Quiz', () => {
  const questions = [
    { question: 'One?', options: ['yes', 'no'], answer: 0, why: 'Because one.' },
    { question: 'Two?', options: ['left', 'right'], answer: 1, why: 'Because two.' },
  ]
  it('explains each answer, adds up the score and starts again', async () => {
    render(<Quiz questions={questions} />)
    await userEvent.click(screen.getByRole('button', { name: 'yes' }))
    expect(await screen.findByText(/Because one/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Next/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'left' }))
    expect(await screen.findByText('Not quite.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /See my score/ }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1/2'), { timeout: 3000 })
    await userEvent.click(screen.getByRole('button', { name: /Start again/ }))
    expect(await screen.findByText('One?')).toBeInTheDocument()
  })
})

describe('PasswordField', () => {
  function Field() {
    const [value, setValue] = useState('')
    return <PasswordField label="Password" value={value} onChange={(event) => setValue(event.target.value)} strength />
  }
  it('shows strength while typing and can reveal the text', async () => {
    render(<Field />)
    const input = screen.getByLabelText('Password')
    await userEvent.type(input, 'abc')
    expect(screen.getByText(/5 more characters needed/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(input).toHaveAttribute('type', 'text')
  })
})

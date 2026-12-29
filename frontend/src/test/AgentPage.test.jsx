import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { ToastProvider } from '../context/ToastContext'
import AgentPage from '../pages/AgentPage'
import { agentApi } from '../services/api'

vi.mock('../services/api', () => ({
  agentApi: { getSessions: vi.fn(), createSession: vi.fn(), deleteSession: vi.fn(), updateSession: vi.fn() },
  marketApi: {},
}))

const saved = {
  id: 7, name: 'First agent', status: 'paused', assets: ['BTC'], initial_capital: 10000, current_capital: 10000,
  risk_per_trade: 0.02, max_open_trades: 5, created_at: '2026-01-01T00:00:00Z',
}

beforeEach(() => vi.resetAllMocks())

const open = () => render(<ToastProvider><MemoryRouter><AgentPage /></MemoryRouter></ToastProvider>)

it('creates a session, says so and closes the window', async () => {
  agentApi.getSessions.mockResolvedValueOnce({ data: [] }).mockResolvedValue({ data: [saved] })
  agentApi.createSession.mockResolvedValue({ data: saved })
  open()
  await userEvent.click((await screen.findAllByRole('button', { name: /New Session|Create/ }))[0])
  const name = screen.getByLabelText('Session Name')
  await userEvent.clear(name)
  await userEvent.type(name, 'First agent')
  await userEvent.click(screen.getAllByRole('button', { name: /Create/ }).at(-1))

  expect(await screen.findByText('Session created')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  const sent = agentApi.createSession.mock.calls[0][0]
  expect(sent).toMatchObject({ name: 'First agent', risk_per_trade: 0.02 })
  expect(sent).not.toHaveProperty('risk_pct')
})

it('keeps the window open and explains when the server refuses', async () => {
  agentApi.getSessions.mockResolvedValue({ data: [] })
  agentApi.createSession.mockRejectedValue({ response: { data: { detail: [{ loc: ['body', 'assets'], msg: 'not known' }] } } })
  open()
  await userEvent.click((await screen.findAllByRole('button', { name: /New Session|Create/ }))[0])
  await userEvent.type(screen.getByLabelText('Session Name'), 'x')
  await userEvent.click(screen.getAllByRole('button', { name: /Create/ }).at(-1))
  expect(await screen.findByText('Assets: not known')).toBeInTheDocument()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('deletes a session only after a second click', async () => {
  agentApi.getSessions.mockResolvedValue({ data: [saved] })
  agentApi.deleteSession.mockResolvedValue({})
  open()
  await screen.findByText('First agent')
  await userEvent.click(screen.getByRole('button', { name: /Delete/ }))
  expect(agentApi.deleteSession).not.toHaveBeenCalled()
  await userEvent.click(await screen.findByRole('button', { name: 'Delete session' }))
  await waitFor(() => expect(agentApi.deleteSession).toHaveBeenCalledWith(7))
})

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import AuthLayout, { FormError } from '../components/layout/AuthLayout'
import PasswordField from '../components/ui/PasswordField'
import { errorText } from '../lib/errorText'

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  const handleChange = (event) => setForm((old) => ({ ...old, [event.target.name]: event.target.value }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(form.email, form.password)
      navigate('/')
    } catch (err) {
      setError(err.response ? errorText(err, 'Invalid email or password') : 'The server is not answering. Check that it is running.')
      setLoading(false)
    }
  }

  return (
    <AuthLayout tag="Credentials" title="Sign in." subtitle={<>Enter the terminal. <span className="caret" /></>}>
      <FormError message={error} />
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="login-email" className="eyebrow mb-2 block">Email</label>
          <input
            id="login-email" name="email" type="email" value={form.email} onChange={handleChange} required
            autoComplete="email" className="input" placeholder="you@example.com"
          />
        </div>
        <PasswordField label="Password" name="password" value={form.password} onChange={handleChange} required autoComplete="current-password" />
        <button type="submit" disabled={loading} className="btn-primary group w-full">
          {loading ? <><span className="h-1.5 w-1.5 animate-pulse bg-surface" /> Signing in…</> : (
            <>Enter Terminal <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" /></>
          )}
        </button>
      </form>
      <div className="mt-10 flex items-center gap-3">
        <div className="h-px flex-1 bg-surface-border" /><span className="eyebrow">New here?</span><div className="h-px flex-1 bg-surface-border" />
      </div>
      <Link to="/register" className="btn-ghost group mt-6 w-full">
        Create an account <ArrowRight className="h-3.5 w-3.5 opacity-60 transition-all group-hover:translate-x-1 group-hover:opacity-100" />
      </Link>
    </AuthLayout>
  )
}

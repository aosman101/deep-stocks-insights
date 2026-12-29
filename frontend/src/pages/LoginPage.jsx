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
    <AuthLayout title="Welcome back" subtitle="Sign in to continue.">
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
          {loading ? <><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-surface" /> Signing in…</> : (
            <>Sign in <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" /></>
          )}
        </button>
      </form>
      <p className="mt-8 text-center text-sm text-parchment-muted">
        New here? <Link to="/register" className="link-underline font-medium">Create an account</Link>
      </p>
    </AuthLayout>
  )
}

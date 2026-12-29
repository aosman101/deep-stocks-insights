import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import api from '../services/api'
import AuthLayout, { FormError } from '../components/layout/AuthLayout'
import PasswordField from '../components/ui/PasswordField'
import { errorText } from '../lib/errorText'

const FIELDS = [
  { name: 'username', label: 'Username', required: true, autoComplete: 'username' },
  { name: 'email', label: 'Email', type: 'email', required: true, autoComplete: 'email', placeholder: 'you@example.com' },
  { name: 'full_name', label: 'Full name (optional)', autoComplete: 'name' },
  { name: 'institution', label: 'Institution (optional)', autoComplete: 'organization' },
]

export default function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '', confirm: '', full_name: '', institution: '' })
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  const handleChange = (event) => setForm((old) => ({ ...old, [event.target.name]: event.target.value }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    if (form.password !== form.confirm) return setError('Passwords do not match')
    if (form.password.length < 8) return setError('Password must be at least 8 characters')
    setLoading(true)
    try {
      await api.post('/api/auth/register', {
        username: form.username,
        email: form.email,
        password: form.password,
        full_name: form.full_name || undefined,
        institution: form.institution || undefined,
      })
      setSuccess(true)
      setTimeout(() => navigate('/login'), 2200)
    } catch (err) {
      setError(errorText(err, 'Registration failed. Try a different username or email.'))
    } finally {
      setLoading(false)
    }
    return undefined
  }

  if (success) {
    return (
      <AuthLayout tag="Welcome" title="You're in." subtitle="Account created. Taking you to sign in…">
        <svg viewBox="0 0 64 64" className="h-20 w-20" fill="none" stroke="#10b981" strokeWidth="2.5" aria-hidden="true">
          <motion.rect x="3" y="3" width="58" height="58" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7 }} />
          <motion.path d="M18 33 L28 43 L47 22" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, delay: 0.6 }} />
        </svg>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout tag="New account" title="Join the desk." subtitle="It takes less than a minute.">
      <FormError message={error} />
      <form onSubmit={handleSubmit} className="space-y-5">
        {FIELDS.map(({ name, label, type = 'text', ...rest }) => (
          <div key={name}>
            <label htmlFor={`register-${name}`} className="eyebrow mb-2 block">{label}</label>
            <input id={`register-${name}`} name={name} type={type} value={form[name]} onChange={handleChange} className="input" {...rest} />
          </div>
        ))}
        <PasswordField label="Password" name="password" value={form.password} onChange={handleChange} required autoComplete="new-password" placeholder="At least 8 characters" strength />
        <PasswordField label="Confirm password" name="confirm" value={form.confirm} onChange={handleChange} required autoComplete="new-password" matches={form.password} />
        <button type="submit" disabled={loading} className="btn-primary w-full">{loading ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="mt-8 text-center text-sm text-parchment-muted">
        Already have an account? <Link to="/login" className="link-underline font-medium">Sign in</Link>
      </p>
    </AuthLayout>
  )
}

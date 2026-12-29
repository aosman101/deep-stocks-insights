import { useState, useEffect } from 'react'
import { profileApi } from '../services/api'
import { useToast } from '../context/ToastContext'
import { Reveal, Stagger, StaggerItem } from '../components/motion/Reveal'
import PageHeader from '../components/ui/PageHeader'
import PasswordField from '../components/ui/PasswordField'
import { PageSkeleton } from '../components/ui/Skeleton'
import { errorText } from '../lib/errorText'
import {
  User, Mail, Building2, FileText, Shield, Calendar,
  Save, Lock,
} from 'lucide-react'

export default function ProfilePage() {
  const toast = useToast()

  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ full_name: '', institution: '', bio: '' })

  // Password change
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm: '' })
  const [pwSaving, setPwSaving] = useState(false)

  useEffect(() => {
    profileApi.getMe()
      .then(r => {
        setProfile(r.data)
        setForm({
          full_name: r.data.full_name ?? '',
          institution: r.data.institution ?? '',
          bio: r.data.bio ?? '',
        })
      })
      .catch(() => toast.error('Failed to load profile'))
      .finally(() => setLoading(false))
  }, [])

  const handleProfileSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await profileApi.updateProfile(form)
      setProfile(res.data)
      toast.success('Profile updated successfully')
    } catch (err) {
      toast.error(errorText(err, 'Failed to update profile'))
    } finally {
      setSaving(false)
    }
  }

  const handlePasswordChange = async (e) => {
    e.preventDefault()
    if (pwForm.new_password !== pwForm.confirm) {
      toast.error('Passwords do not match')
      return
    }
    if (pwForm.new_password.length < 8) {
      toast.error('New password must be at least 8 characters')
      return
    }
    setPwSaving(true)
    try {
      await profileApi.changePassword({
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      })
      toast.success('Password changed successfully')
      setPwForm({ current_password: '', new_password: '', confirm: '' })
    } catch (err) {
      toast.error(errorText(err, 'Failed to change password'))
    } finally {
      setPwSaving(false)
    }
  }

  if (loading) return <PageSkeleton />

  const unchanged = profile && ['full_name', 'institution', 'bio'].every((key) => form[key] === (profile[key] ?? ''))

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <PageHeader eyebrow="Your account" icon={User} title="Your" accent="profile" description="Your details and password." />

      {/* Account info (read-only) */}
      <div className="card">
        <h2 className="text-sm font-semibold text-white mb-4">Account Information</h2>
        <Stagger className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <StaggerItem className="panel-hover flex items-center gap-3 px-4 py-3">
            <User className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <div>
              <p className="text-xs text-gray-500">Username</p>
              <p className="text-sm text-white font-medium">{profile?.username}</p>
            </div>
          </StaggerItem>
          <StaggerItem className="panel-hover flex items-center gap-3 px-4 py-3">
            <Mail className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <div>
              <p className="text-xs text-gray-500">Email</p>
              <p className="text-sm text-white font-medium">{profile?.email}</p>
            </div>
          </StaggerItem>
          <StaggerItem className="panel-hover flex items-center gap-3 px-4 py-3">
            <Shield className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <div>
              <p className="text-xs text-gray-500">Role</p>
              <p className="text-sm text-white font-medium capitalize">{profile?.role}</p>
            </div>
          </StaggerItem>
          <StaggerItem className="panel-hover flex items-center gap-3 px-4 py-3">
            <Calendar className="w-4 h-4 text-gray-400 flex-shrink-0" />
            <div>
              <p className="text-xs text-gray-500">Member since</p>
              <p className="text-sm text-white font-medium">
                {profile?.created_at ? new Date(profile.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
              </p>
            </div>
          </StaggerItem>
        </Stagger>
      </div>

      {/* Edit profile */}
      <Reveal><form onSubmit={handleProfileSave} className="card space-y-4">
        <h2 className="text-sm font-semibold text-white">Edit Profile</h2>

        <div>
          <label htmlFor="profile-name" className="flex items-center gap-2 text-xs text-gray-400 mb-1 font-medium">
            <User className="w-3.5 h-3.5" /> Full Name
          </label>
          <input
            id="profile-name"
            value={form.full_name}
            onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))}
            className="input"
            placeholder="Your full name"
          />
        </div>

        <div>
          <label htmlFor="profile-institution" className="flex items-center gap-2 text-xs text-gray-400 mb-1 font-medium">
            <Building2 className="w-3.5 h-3.5" /> Institution
          </label>
          <input
            id="profile-institution"
            value={form.institution}
            onChange={e => setForm(f => ({ ...f, institution: e.target.value }))}
            className="input"
            placeholder="University or company"
          />
        </div>

        <div>
          <label htmlFor="profile-bio" className="flex items-center gap-2 text-xs text-gray-400 mb-1 font-medium">
            <FileText className="w-3.5 h-3.5" /> Bio
          </label>
          <textarea
            id="profile-bio"
            value={form.bio}
            onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
            rows={3}
            className="input resize-none"
            placeholder="Tell us about yourself or your research interests"
          />
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving || unchanged} className="btn-primary text-sm">
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : unchanged ? 'Saved' : 'Save Profile'}
          </button>
        </div>
      </form></Reveal>

      {/* Change password */}
      <Reveal><form onSubmit={handlePasswordChange} className="card space-y-4">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Lock className="w-4 h-4 text-yellow-400" />
          Change Password
        </h2>

        <PasswordField
          label="Current password" value={pwForm.current_password} required autoComplete="current-password"
          onChange={(event) => setPwForm((old) => ({ ...old, current_password: event.target.value }))}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <PasswordField
            label="New password" value={pwForm.new_password} required autoComplete="new-password" placeholder="At least 8 characters" strength
            onChange={(event) => setPwForm((old) => ({ ...old, new_password: event.target.value }))}
          />
          <PasswordField
            label="Confirm new password" value={pwForm.confirm} required autoComplete="new-password" matches={pwForm.new_password}
            onChange={(event) => setPwForm((old) => ({ ...old, confirm: event.target.value }))}
          />
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={pwSaving} className="btn-ghost text-sm border border-yellow-500/30 text-yellow-400 hover:bg-yellow-500/10">
            <Lock className="w-4 h-4" />
            {pwSaving ? 'Changing...' : 'Change Password'}
          </button>
        </div>
      </form></Reveal>
    </div>
  )
}

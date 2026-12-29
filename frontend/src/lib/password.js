const COMMON = ['password', '12345678', 'qwerty', 'letmein', 'iloveyou', 'admin', 'welcome']
const LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong']

/** A rough strength guide from 0 to 4. Length counts most. */
export function passwordStrength(password) {
  if (password.length < 8) return { score: 0, label: LABELS[0], tip: `${8 - password.length} more character${password.length === 7 ? '' : 's'} needed` }
  if (COMMON.some((word) => password.toLowerCase().includes(word)) || new Set(password).size < 5) {
    return { score: 1, label: LABELS[1], tip: 'Easy to guess. Try a few unrelated words' }
  }
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((kind) => kind.test(password)).length
  const score = Math.min(4, 1 + (password.length >= 12) + (password.length >= 16) + (kinds >= 3))
  return { score, label: LABELS[score], tip: score < 4 ? 'Longer is stronger' : 'Hard to guess' }
}

/**
 * The server's message as plain text. Rejected form fields arrive as a list of objects,
 * which would break the page if shown as they are.
 */
export function errorText(error, fallback) {
  const detail = error?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length) {
    return detail.map((item) => {
      const field = String(item.loc?.[item.loc.length - 1] ?? '').replace(/_/g, ' ')
      return `${field ? `${field[0].toUpperCase()}${field.slice(1)}: ` : ''}${item.msg ?? 'not valid'}`
    }).join('. ')
  }
  return fallback
}

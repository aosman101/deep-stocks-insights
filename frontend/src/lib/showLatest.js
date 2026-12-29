/**
 * Hands `apply` the last saved answer straight away, if there is one, then the new answer.
 * A failed refresh keeps what is already on screen instead of replacing it with an error.
 */
export function showLatest(request, apply, fail = () => {}) {
  const saved = request.last
  if (saved) apply(saved)
  return request.then(
    (res) => { if (res !== saved) apply(res) },
    (error) => { if (!saved) fail(error) },
  )
}

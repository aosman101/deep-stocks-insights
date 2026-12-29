import Modal from './Modal'

/** Asks before something that cannot be undone. `request` is null, or { title, body, action, onConfirm }. */
export default function ConfirmDialog({ request, onClose }) {
  return (
    <Modal open={Boolean(request)} onClose={onClose} title={request?.title ?? ''} description={request?.body} width="max-w-md">
      <div className="flex justify-end gap-3">
        <button type="button" data-autofocus className="btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-danger" onClick={() => { request.onConfirm(); onClose() }}>{request?.action ?? 'Confirm'}</button>
      </div>
    </Modal>
  )
}

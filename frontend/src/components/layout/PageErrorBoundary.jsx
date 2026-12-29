import { Component } from 'react'

/** Keeps the menu usable when a page fails to render. Give it a new `key` per page to reset it. */
export default class PageErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    console.error('Page failed to render', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="card mx-auto max-w-xl py-12 text-center">
        <h2 className="font-display font-semibold text-xl text-parchment">This page hit a problem</h2>
        <p className="mt-2 text-sm text-parchment-muted">The rest of the site still works. Reload to try this page again.</p>
        <button onClick={() => window.location.reload()} className="btn-primary mx-auto mt-5">Reload</button>
      </div>
    )
  }
}

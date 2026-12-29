// Before the page is painted: the reader's choice, or the system's. A file and
// not an inline script, for hosts with a strict content policy.
(() => {
  let theme = null
  try { theme = localStorage.getItem('sixty.theme') } catch { /* private mode */ }
  if (theme !== 'dark' && theme !== 'light') theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
})()

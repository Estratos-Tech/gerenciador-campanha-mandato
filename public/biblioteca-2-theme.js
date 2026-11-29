// Public pages share the panel preference; no new storage key or network call.
try { document.documentElement.classList.toggle('dark', localStorage.getItem('gc-theme') === 'dark'); } catch { /* Keep the default light theme when storage is unavailable. */ }

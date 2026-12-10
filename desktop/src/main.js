// The setup page: the only page with access to the app (see capabilities/setup.json).
const { invoke } = window.__TAURI__.core

const form = document.getElementById('connect-form')
const input = document.getElementById('server-url')
const button = document.getElementById('connect')
const error = document.getElementById('error')
const back = document.getElementById('back')

const showError = (message) => {
    error.textContent = message
    error.hidden = !message
    input.setAttribute('aria-invalid', String(Boolean(message)))
}

const setBusy = (busy) => {
    button.disabled = busy
    input.disabled = busy
    button.textContent = busy ? 'Connecting…' : 'Connect'
}

// Coming from "Change server…": prefill the current server and offer the way back.
invoke('current_server').then((server) => {
    if (!server) return
    input.value = server
    input.select()
    document.getElementById('back-server').textContent = server
    back.hidden = false
    back.addEventListener('click', (event) => {
        event.preventDefault()
        form.requestSubmit()
    })
})

input.addEventListener('input', () => showError(''))

form.addEventListener('submit', async (event) => {
    event.preventDefault()
    showError('')
    setBusy(true)
    try {
        // On success the window switches to the server's web UI.
        await invoke('connect', { url: input.value })
    } catch (message) {
        showError(String(message))
        setBusy(false)
        input.focus()
    }
})

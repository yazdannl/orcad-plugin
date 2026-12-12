// Projection is an explicit viewport choice, independent of HID availability.
// A new viewport starts in perspective; disabling SpaceMouse restores it.
export function mountProjectionChoice(el, onChange) {
  let orthographic = false
  const button = document.createElement('button')
  button.type = 'button'
  button.style.cssText = 'position:absolute;bottom:40px;right:12px;z-index:20;padding:7px 10px;background:#102b32;color:#9ff5e8;border:1px solid #289e96;border-radius:6px;cursor:pointer;font:12px sans-serif'
  const update = () => {
    button.textContent = orthographic ? 'Orthographic' : 'Perspective'
    button.title = orthographic ? 'Switch to perspective projection' : 'Switch to orthographic projection'
    button.setAttribute('aria-pressed', String(orthographic))
  }
  const select = next => {
    if (next === orthographic) return
    onChange(next)
    orthographic = next
    update()
  }
  button.onclick = () => select(!orthographic)
  update()
  el.appendChild(button)
  return {
    onSpaceMouseEnabledChange(enabled) { if (!enabled) select(false) },
    dispose() { button.remove() },
  }
}

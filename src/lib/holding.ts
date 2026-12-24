/** A button that repeats while it is held: once at the press, after a pause again and again */
export function holding() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => clearTimeout(timer)
  const start = (action: () => void) => {
    stop()
    const again = () => {
      action()
      timer = setTimeout(again, 90)
    }
    action()
    timer = setTimeout(again, 420)
  }
  return { start, stop }
}

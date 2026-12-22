/** Runs only the last of the tasks that pile up before the timers get their turn. */
export function lastOnly(): (task: () => void) => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  return (task) => {
    clearTimeout(timer)
    timer = setTimeout(task)
  }
}

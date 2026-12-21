// ohmtools/design: shadcn/src/lib/ohmtools/bottom-bar-height.ts (copied by `ohmtools-design add`, do not edit)

const bars = new Set<HTMLElement>();
let observer: ResizeObserver | undefined;

function publish() {
  let height = 0;
  for (const bar of bars) height += bar.offsetHeight;
  document.documentElement.style.setProperty("--bottom-bar", `${height}px`);
}

export function bottomBar(element: HTMLElement | null) {
  if (!element) return;
  observer ??= new ResizeObserver(publish);
  bars.add(element);
  observer.observe(element, { box: "border-box" });
  publish();
  return () => {
    bars.delete(element);
    observer?.unobserve(element);
    publish();
  };
}

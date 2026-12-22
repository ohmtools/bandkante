// ohmtools/design: shadcn/src/lib/ohmtools/bottom-bar-height.ts (copied by `ohmtools-design add`, do not edit)

const bars = new Set<HTMLElement>();
let observer: ResizeObserver | undefined;

// Again whenever a page covers a bar or no longer does.
export function publishBarHeight() {
  let height = 0;
  for (const bar of bars) if (!bar.closest("[inert]")) height += bar.offsetHeight;
  document.documentElement.style.setProperty("--bottom-bar", `${height}px`);
}

export function bottomBar(element: HTMLElement | null) {
  if (!element) return;
  observer ??= new ResizeObserver(publishBarHeight);
  bars.add(element);
  observer.observe(element, { box: "border-box" });
  publishBarHeight();
  return () => {
    bars.delete(element);
    observer?.unobserve(element);
    publishBarHeight();
  };
}

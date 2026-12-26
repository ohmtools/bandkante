import { centeredToast } from "~/lib/ohmtools/toasts";

/** A toast about a control, in the half of the screen where that is not: the next one of its `id` replaces it. */
export function tellAbout(
  control: Element | undefined,
  title: string,
  options: { id: string; description?: string },
) {
  const { top, bottom } = centeredToast;
  const { y, height } = control?.getBoundingClientRect() ?? new DOMRect();
  const [here, elsewhere] =
    y + height / 2 > innerHeight / 2 ? [top, bottom] : [bottom, top];
  elsewhere.dismiss(options.id);
  here(title, options);
}

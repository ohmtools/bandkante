import { makeEventListener } from "@solid-primitives/event-listener";
import { debounce } from "@solid-primitives/scheduled";
import { type Accessor, createEffect } from "solid-js";

import { type Link, readLink } from "~/lib/link";

/** Safari throws after 100 calls within some seconds. */
const PAUSE = 250;

/**
 * The address says what is shown. It replaces only what it has written or opened itself: a link pasted
 * meanwhile stays.
 */
export function createAddress(options: {
  link: Accessor<string>;
  onLink: (link: Link) => void;
}) {
  let known = location.hash;
  const write = debounce(() => {
    const link = options.link();
    if (location.hash !== known || link === known) return;
    try {
      history.replaceState(history.state, "", link);
      known = link;
    } catch {
      // The next change writes.
    }
  }, PAUSE);
  createEffect(options.link, () => void write());
  makeEventListener(window, "hashchange", () => {
    if (location.hash === known) return;
    known = location.hash;
    const link = readLink(known);
    if (link) options.onLink(link);
    void write();
  });
}

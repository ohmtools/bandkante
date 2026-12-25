import type { JSX } from "@solidjs/web";
import { render } from "@solidjs/testing-library";

import { AppContext, type AppState, createApp } from "~/state/app";
import { chooseLanguage } from "~/state/language";

/** A part of the app, with the state that this address and an empty storage give */
export function renderInApp(hash: string, part: () => JSX.Element): AppState {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("bandkante:intro", "true");
  chooseLanguage("de");
  history.replaceState(null, "", hash || " ");
  let app!: AppState;
  render(() => {
    app = createApp();
    return <AppContext value={app}>{part()}</AppContext>;
  });
  return app;
}

// ohmtools/design: solid/src/components/ohmtools/view-controls.tsx (copied by `ohmtools-design add`, do not edit)
import { type JSX, Portal } from "@solidjs/web";
import { Show, useContext } from "solid-js";
import { ShellContext } from "./shell-context";

/** Controls of the view, beside its tabs, on phones below them. `order` puts one before the tabs. */
export function ViewControls(props: { children: JSX.Element }) {
  const { views } = useContext(ShellContext);
  return (
    <Show when={views()}>
      {(host) => <Portal mount={host()}>{props.children}</Portal>}
    </Show>
  );
}

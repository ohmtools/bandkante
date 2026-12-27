// ohmtools/design: solid/src/components/ohmtools/icon-button.tsx (copied by `ohmtools-design add`, do not edit)
import { createMediaQuery } from "@solid-primitives/media";
import { Dynamic, type JSX } from "@solidjs/web";
import { createSignal, merge, omit } from "solid-js";
import { Button, type ButtonProps } from "~/components/ui/button";
import { late } from "~/lib/ohmtools/late";
import { QUERIES } from "~/lib/ohmtools/steps";
import { LatePlace } from "./late-place";

const parts = late(() => import("./icon-button-tip"));

export type IconButtonProps = Omit<
  ButtonProps,
  "children" | "aria-label" | "size" | "style"
> & {
  name: string;
  /** Says more than the name, such as the key that does the same */
  tip?: string;
  children: JSX.Element;
};

/** A button that is only an icon, with its name as a tooltip where there is a mouse */
export function IconButton(props: IconButtonProps) {
  const button = merge(omit(props, "name", "tip", "children", "disabled"), {
    get "aria-disabled"() {
      return props.disabled ? "true" : props["aria-disabled"];
    },
  });
  const hover = createMediaQuery(QUERIES.hover);
  const [tipped, setTipped] = createSignal<ButtonProps>(
    {},
    { ownedWrite: true },
  );
  const both = merge(button, () => tipped(), {
    get ref() {
      return [props.ref, tipped().ref];
    },
    // The tooltip's own is always "button".
    get type() {
      return props.type ?? "button";
    },
    get "aria-describedby"() {
      const saysMore = props.tip !== undefined && props.tip !== props.name;
      const ids = [
        props["aria-describedby"],
        saysMore && tipped()["aria-describedby"],
      ];
      return ids.filter(Boolean).join(" ") || undefined;
    },
  });
  // UI SDK hands on only the `ref` that is there as the tooltip comes, and a popup's comes later.
  const forTip = omit(button, "ref", "aria-describedby");
  return (
    <>
      <Button {...both} aria-label={props.name} size="icon">
        {props.children}
      </Button>
      <LatePlace>
        <Dynamic
          component={hover() ? parts()?.Tip : undefined}
          {...forTip}
          tip={props.tip ?? props.name}
          renderTrigger={(trigger: ButtonProps) =>
            void setTipped(() => trigger)
          }
        />
      </LatePlace>
    </>
  );
}

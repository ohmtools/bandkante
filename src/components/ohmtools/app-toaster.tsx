// ohmtools/design: shadcn/src/components/ohmtools/app-toaster.tsx (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps } from "react";
import { Toaster } from "@/components/ui/sonner";
import { useStep } from "@/lib/ohmtools/steps";

const inset = (side: "bottom" | "left" | "right") => `env(safe-area-inset-${side}, 0px)`;

const ABOVE_BARS = `max(var(--bottom-bar, 0px) + 16px, ${inset("bottom")})`;
// Sonner takes the left one for both sides of a phone.
const MOBILE_SIDE = `max(16px, ${inset("left")}, ${inset("right")})`;

export function AppToaster(props: ComponentProps<typeof Toaster>) {
  const narrow = useStep() === "narrow";
  const bottom = (distance: string) =>
    narrow ? ABOVE_BARS : `max(${distance}, ${inset("bottom")})`;
  return (
    <Toaster
      position="bottom-right"
      offset={{ bottom: bottom("24px"), right: `max(24px, ${inset("right")})` }}
      mobileOffset={{ bottom: bottom("16px"), left: MOBILE_SIDE, right: MOBILE_SIDE }}
      {...props}
    />
  );
}

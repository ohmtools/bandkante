// ohmtools/design: shadcn/src/components/ui/sonner.tsx (copied by `ohmtools-design add`, do not edit)
import { Toaster as Sonner, type ToasterProps } from "sonner";
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      // Sonner follows the device by itself: no `next-themes` as in shadcn's.
      theme="system"
      // `!` here and below: Sonner's own font and 13px are in no layer and would win.
      className="toaster group font-sans!"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          // The glass and its edge once more: Sonner's own ground and border win over the class.
          "--normal-bg": "color-mix(in oklab, var(--popover) 72%, transparent)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "color-mix(in oklab, var(--foreground) 30%, transparent)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "rounded-2xl popup-glass text-sm!",
          description: "text-xs!",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

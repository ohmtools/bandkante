// ohmtools/design: shadcn/src/components/ohmtools/expand.tsx (copied by `ohmtools-design add`, do not edit)
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export function Expand({
  title,
  icon,
  defaultOpen = false,
  className,
  children,
}: {
  title: ReactNode;
  icon?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className={cn("flex flex-col", className)}>
      <CollapsibleTrigger
        render={<Button variant="ghost" className="-ml-2.5 self-start text-muted-foreground" />}
      >
        {icon}
        {title}
        <ChevronDown
          data-icon="inline-end"
          className={cn(
            "transition-transform duration-400 ease-[cubic-bezier(0.2,0,0,1)]",
            open && "rotate-180",
          )}
        />
      </CollapsibleTrigger>
      {/* Base UI warns when the panel has a transition duration beside its animation, even the one reduced motion sets. */}
      <CollapsibleContent className="data-open:animate-in pt-2 duration-560 [transition-duration:0s]! ease-[cubic-bezier(0.2,0,0,1)] fade-in-0 slide-in-from-top-2">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

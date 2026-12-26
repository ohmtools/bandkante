import { Link2, RotateCcw } from "@lucide/solid";

import { IconButton } from "~/components/ohmtools/icon-button";
import { toast } from "~/lib/ohmtools/toasts";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

const SIZE = "size-11 compact:size-10 short:size-11";

export function Links() {
  const app = useApp();
  async function copy() {
    const link = new URL(app.link(), location.href).href;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      prompt(text("linkPrompt"), link);
      return;
    }
    toast(text("linkCopied"), {
      id: "link",
      description: text("linkCopiedText"),
    });
  }
  return (
    <div class="flex gap-1 narrow:order-last narrow:-ml-3.5 wide:justify-center short:-ml-3.5 short:justify-start">
      <IconButton
        name={text("copyLink")}
        variant="ghost"
        class={SIZE}
        onClick={() => void copy()}
      >
        <Link2 />
      </IconButton>
      <IconButton
        name={text("resetTip")}
        variant="ghost"
        class={SIZE}
        onClick={() => app.reset()}
      >
        <RotateCcw />
      </IconButton>
    </div>
  );
}

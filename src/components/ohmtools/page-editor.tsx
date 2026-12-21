// ohmtools/design: shadcn/src/components/ohmtools/page-editor.tsx (copied by `ohmtools-design add`, do not edit)
import { useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditorSheet } from "@/components/ohmtools/editor-sheet";
import { useStep } from "@/lib/ohmtools/steps";

export function PageEditor({
  fits,
  title,
  summary,
  editLabel,
  closeLabel = "Close",
  children,
}: {
  fits?: boolean;
  title: string;
  summary: ReactNode;
  editLabel: string;
  closeLabel?: string;
  children: ReactNode;
}) {
  const step = useStep();
  const [open, setOpen] = useState(false);
  if (fits ?? step === "wide") return children;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">{summary}</div>
        <Button variant="outline" className="h-10 compact:h-9" onClick={() => setOpen(true)}>
          <Pencil data-icon="inline-start" />
          {editLabel}
        </Button>
      </div>
      <EditorSheet open={open} onOpenChange={setOpen} title={title} closeLabel={closeLabel}>
        {children}
      </EditorSheet>
    </>
  );
}

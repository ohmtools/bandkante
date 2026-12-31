import { createRAF } from "@solid-primitives/raf";
import { createEffect, createUniqueId, flush, Show } from "solid-js";

import { Input } from "~/components/ui/input";
import { createDraft } from "~/state/draft";
import { text } from "~/state/language";

import { putBeside } from "./beside-field";
import { isMoving } from "./moving";

export type Mistake = "notANumber" | "outOfRange";

/** A value that turns into a field to type in */
export function ValueField(props: {
  name: string;
  /** "500 mV" */
  written: string;
  /** What the field begins with: "0,5" */
  typed: string;
  /** "Bereich −16,0 V bis 1,00 V" */
  range: string;
  /** Takes over what is typed, or says why not */
  onType: (text: string) => Mistake | undefined;
  /** Before it opens */
  onOpen?: () => void;
  /** Called when it opens; what it returns takes back all that was typed. */
  remember: () => () => void;
}) {
  const about = createUniqueId();
  const draft = createDraft({
    onType: (text) => props.onType(text),
    remember: () => props.remember(),
  });
  const isOpen = () => draft.text() !== undefined;
  // Set by functions below: with a plain `ref={button}` each new element would hold the one before.
  let button!: HTMLButtonElement;
  let input!: HTMLInputElement;
  let range!: HTMLSpanElement;

  const placeRange = () => putBeside(range, input);
  // Scrolling moves the field, and so do the keyboard, a drawer and what else changes: each frame looks anew.
  const [, follow, rest] = createRAF(placeRange);
  createEffect(isOpen, (isOpen) => {
    if (isOpen) follow();
    else rest();
  });

  /** All within the tap, or iOS shows no keyboard */
  function open() {
    props.onOpen?.();
    flush();
    draft.begin(props.typed);
    flush();
    input.focus();
    input.select();
  }
  function close() {
    draft.end();
    flush();
    button.focus();
  }

  return (
    <Show
      when={isOpen()}
      fallback={
        <button
          ref={(element) => (button = element)}
          type="button"
          aria-label={text("enterValue", {
            name: props.name,
            value: props.written,
          })}
          // Else the field in use closes and moves this value away from the press.
          onMouseDown={(event) => event.preventDefault()}
          onClick={open}
          onKeyDown={(event) => {
            // The press of Enter that closed the field
            if (event.repeat && event.key === "Enter") event.preventDefault();
          }}
          class="relative h-6 shrink-0 cursor-text rounded-sm border bg-muted px-[7px] font-mono text-xs font-medium whitespace-nowrap text-foreground outline-none before:absolute before:-inset-2.5 before:-z-1 hover:border-ring focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {props.written}
        </button>
      }
    >
      <span class="flex min-w-0">
        <Input
          ref={(element) => (input = element)}
          value={draft.text() ?? ""}
          onValueChange={draft.type}
          aria-label={props.name}
          aria-describedby={about}
          aria-invalid={draft.mistake() ? "true" : undefined}
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck={false}
          enterkeyhint="done"
          onFocus={() => {
            range.showPopover();
            placeRange();
          }}
          onBlur={() => {
            if (isMoving() || !isOpen()) return;
            if (document.hasFocus()) draft.end();
            else close();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== "Escape") return;
            // An input method's own; in Safari only 229 still tells.
            if (event.isComposing || event.keyCode === 229) return;
            if (event.key === "Escape") draft.takeBack();
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
          class="h-6 min-h-6 w-28 min-w-0 bg-background px-1.5 font-mono shadow-none compact:text-xs md:text-xs short:text-base"
        />
        <span
          ref={(element) => (range = element)}
          id={about}
          popover="manual"
          class="fixed inset-auto w-56 max-w-[calc(100vw-16px)] rounded-md border bg-popover px-2 py-1.5 text-left font-sans text-xs text-muted-foreground shadow-md"
        >
          {props.range}{" "}
          <Show when={draft.mistake()}>
            {(mistake) => (
              <span role="alert" class="block text-destructive">
                {text(mistake())}
              </span>
            )}
          </Show>
        </span>
      </span>
    </Show>
  );
}

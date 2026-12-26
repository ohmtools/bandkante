import { createSignal, createUniqueId, flush, Show } from "solid-js";

import { Input } from "~/components/ui/input";
import { text } from "~/state/language";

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
  /** Called when it opens; what it returns takes back all that was typed. */
  remember: () => () => void;
}) {
  const about = createUniqueId();
  const [draft, setDraft] = createSignal<string>();
  const [mistake, setMistake] = createSignal<Mistake>();
  const isOpen = () => draft() !== undefined;
  let button!: HTMLButtonElement;
  let input!: HTMLInputElement;
  let range!: HTMLSpanElement;
  let undo = () => {};
  let hasTaken = false;

  /** All within the tap, or iOS shows no keyboard */
  function open() {
    undo = props.remember();
    hasTaken = false;
    setMistake(undefined);
    setDraft(props.typed);
    flush();
    input.focus();
    input.select();
  }
  function close() {
    setDraft(undefined);
    flush();
    button.focus();
  }
  function type(text: string) {
    setDraft(text);
    const mistake = props.onType(text);
    setMistake(mistake);
    // Once: from then on the value belongs to the slider again.
    if (mistake && hasTaken) undo();
    hasTaken = !mistake;
  }

  return (
    <Show
      when={isOpen()}
      fallback={
        <button
          ref={button}
          type="button"
          aria-label={text("enterValue", {
            name: props.name,
            value: props.written,
          })}
          onClick={open}
          onKeyDown={(event) => {
            // The press of Enter that closed the field
            if (event.repeat) event.preventDefault();
          }}
          class="relative h-6 shrink-0 cursor-text rounded-sm border bg-muted px-[7px] font-mono text-xs font-medium whitespace-nowrap text-foreground outline-none before:absolute before:-inset-2.5 before:-z-1 hover:border-ring focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {props.written}
        </button>
      }
    >
      <span class="flex min-w-0">
        <Input
          ref={input}
          value={draft() ?? ""}
          onValueChange={type}
          aria-label={props.name}
          aria-describedby={about}
          aria-invalid={mistake() ? "true" : undefined}
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck={false}
          enterkeyhint="done"
          onFocus={() => range.showPopover()}
          onBlur={() => {
            if (isMoving() || !isOpen()) return;
            if (document.hasFocus()) setDraft(undefined);
            else close();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== "Escape") return;
            // An input method's own; in Safari only 229 still tells.
            if (event.isComposing || event.keyCode === 229) return;
            if (event.key === "Escape" && hasTaken) undo();
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
          class="h-6 min-h-6 w-28 min-w-0 bg-background px-1.5 font-mono shadow-none [anchor-name:--typed] compact:text-xs md:text-xs short:text-base"
        />
        <span
          ref={range}
          id={about}
          popover="manual"
          class="typed-range w-56 rounded-md border bg-popover px-2 py-1.5 text-left font-sans text-xs text-muted-foreground shadow-md"
        >
          {props.range}{" "}
          <Show when={mistake()}>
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

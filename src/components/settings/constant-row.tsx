import { RotateCcw } from "@lucide/solid";
import { createMemo, createSignal, createUniqueId, Show } from "solid-js";

import { Subscripted, Tex } from "~/components/formula";
import { IconButton } from "~/components/ohmtools/icon-button";
import { Input } from "~/components/ui/input";
import {
  type Constant,
  CONSTANT_KINDS,
  CONSTANTS,
  DEFAULTS,
  readConstant,
  shownConstant,
  warningOf,
} from "~/lib/constants";
import { withoutSubscripts } from "~/lib/subscripts";
import { writtenReference } from "~/lib/texts/references";
import { readNumber } from "~/lib/typing";
import { cn } from "~/lib/utils";
import { useApp } from "~/state/app";
import { inLanguage, language, text } from "~/state/language";

const WITHOUT_PAGE = {
  literature: "sourceLit",
  model: "sourceModel",
} as const;

/** What speaks against the value, in words */
function createWarning(key: () => Constant) {
  const { constants } = useApp();
  return createMemo(() => {
    const { trust, unit, kind } = CONSTANTS[key()];
    switch (warningOf(key(), constants.all())) {
      case "trust":
        return text(unit ? "trustWarning" : "trustWarningNoUnit", {
          min: shownConstant(key(), trust[0]),
          max: shownConstant(key(), trust[1]),
          unit,
          why: inLanguage(CONSTANT_KINDS[kind]),
        });
      case "order":
        return text("orderWarning");
      case "mobility":
        return text("mobilityWarning");
      default:
        return undefined;
    }
  });
}

/** A constant with its field: what is typed counts at once, if it can be read and is possible. */
export function ConstantRow(props: { constant: Constant }) {
  const { constants } = useApp();
  const entry = () => CONSTANTS[props.constant];
  const value = createMemo(() => constants.all()[props.constant]);
  const isChanged = () => props.constant in constants.changed();
  const warning = createWarning(() => props.constant);

  const [draft, setDraft] = createSignal<string>();
  const [error, setError] = createSignal<"notANumber" | "limitError">();
  const [errorId, warningId] = [createUniqueId(), createUniqueId()];
  let row!: HTMLDivElement;
  let before = 0;
  let hasTaken = false;

  function type(typed: string) {
    if (draft() === undefined) {
      before = value();
      hasTaken = false;
    }
    setDraft(typed);
    const read = readConstant(props.constant, typed);
    if ("value" in read) {
      hasTaken = true;
      setError(undefined);
      constants.set(props.constant, read.value);
      return;
    }
    setError(read.error);
    // Once: what counts after that can come from elsewhere.
    if (hasTaken) constants.set(props.constant, before);
    hasTaken = false;
  }
  function leave() {
    setDraft(undefined);
    setError(undefined);
  }

  const source = () => {
    const { source } = entry();
    return source in WITHOUT_PAGE
      ? text(WITHOUT_PAGE[source as keyof typeof WITHOUT_PAGE])
      : writtenReference({ pages: source }, language());
  };
  /** The typed prefix stands in the place of its own. */
  const unit = () =>
    readNumber(draft() ?? "", entry().unit)?.unitBeside ?? entry().unit;
  return (
    <div
      ref={row}
      role="group"
      aria-label={withoutSubscripts(inLanguage(entry()))}
      tabindex={-1}
      data-constant={props.constant}
      class="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t py-2 outline-none focus:bg-accent"
    >
      <span class="w-20 shrink-0 whitespace-nowrap">
        <Tex tex={entry().tex} />
      </span>
      <div class="min-w-40 flex-1">
        <p>
          <Subscripted text={inLanguage(entry())} />
        </p>
        <p class="text-xs text-muted-foreground">
          {source()}
          <Show when={isChanged()}>
            {" "}
            <span class="text-foreground">{`· ${text("changedMark")}`}</span>
          </Show>
        </p>
      </div>
      <div class="ml-auto flex items-center gap-2">
        <Input
          value={draft() ?? shownConstant(props.constant, value())}
          onValueChange={type}
          onBlur={leave}
          aria-label={withoutSubscripts(inLanguage(entry()))}
          aria-describedby={
            [error() && errorId, warning() && warningId]
              .filter(Boolean)
              .join(" ") || undefined
          }
          aria-invalid={error() ? "true" : undefined}
          inputmode="text"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck={false}
          class={cn(
            "w-36 text-right font-mono narrow:w-40 short:w-40 short:text-base",
            isChanged() && "border-foreground/40",
            warning() && "border-warning",
          )}
        />
        <span class="w-20 text-xs text-muted-foreground">{unit()}</span>
        <span class="size-9">
          <Show when={isChanged()}>
            <IconButton
              name={text("resetToDefault", {
                value: shownConstant(props.constant, DEFAULTS[props.constant]),
              })}
              variant="ghost"
              onClick={() => {
                // Not the field: no keyboard comes up.
                row.focus();
                constants.reset(props.constant);
              }}
            >
              <RotateCcw />
            </IconButton>
          </Show>
        </span>
      </div>
      <Show when={error()}>
        {(error) => (
          <p
            id={errorId}
            role="alert"
            class="basis-full text-xs text-destructive"
          >
            {text(error(), {
              min: shownConstant(props.constant, entry().min),
              max: shownConstant(props.constant, entry().max),
            })}
          </p>
        )}
      </Show>
      <Show when={warning()}>
        {(warning) => (
          <p
            id={warningId}
            role={draft() === undefined ? undefined : "alert"}
            class="basis-full text-xs text-warning"
          >
            <Subscripted text={warning()} />
          </p>
        )}
      </Show>
    </div>
  );
}

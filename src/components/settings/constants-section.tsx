import { ChevronDown, RotateCcw, TriangleAlert } from "@lucide/solid";
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  flush,
  For,
  Show,
} from "solid-js";

import { Subscripted } from "~/components/formula";
import {
  PopupChoice,
  PopupMenu,
  PopupOption,
} from "~/components/ohmtools/popup-menu";
import { PopupQuestion } from "~/components/ohmtools/popup-question";
import { Button } from "~/components/ui/button";
import {
  type Constant,
  CONSTANT_GROUPS,
  type ConstantGroup,
  CONSTANTS,
  constantsOf,
  warningOf,
} from "~/lib/constants";
import { writtenChoice } from "~/lib/names";
import { PARAMETERS } from "~/lib/parameters";
import type { Material } from "~/lib/settings";
import { useApp } from "~/state/app";
import { inLanguage, text } from "~/state/language";

import { ConstantRow } from "./constant-row";
import { GroupHeading } from "./group-heading";

const GROUPS = Object.keys(CONSTANT_GROUPS) as ConstantGroup[];
const MATERIALS = PARAMETERS.crystal.material.choices as readonly Material[];

/** Each way to a constant is gone once. */
let followed: object | null = null;

/** `scrollIntoView` would move the page around it, too, which is still coming in. */
function centre(row: Element, scroller: Element) {
  const [box, around] = [row, scroller].map((one) =>
    one.getBoundingClientRect(),
  );
  scroller.scrollTop +=
    box.top + box.height / 2 - (around.top + around.height / 2);
}

/** The constants that all simulations compute with, in groups that open and close */
export default function ConstantsSection() {
  const { dialog } = useApp();
  let section!: HTMLDivElement;
  const [open, setOpen] = createSignal<readonly ConstantGroup[]>([]);
  const [material, setMaterial] = createSignal<Material>("Si");

  createEffect(dialog.constant, (asked) => {
    if (!asked || asked === followed) return;
    followed = asked;
    const { group, material } = CONSTANTS[asked.constant];
    // After the settings have given the focus to what they show first
    const frame = requestAnimationFrame(() => {
      setOpen((open) => [...open, group]);
      if (material) setMaterial(material);
      flush();
      const row = section.querySelector<HTMLElement>(
        `[data-constant="${asked.constant}"]`,
      )!;
      row.focus({ preventScroll: true });
      centre(row, section.parentElement!);
    });
    return () => cancelAnimationFrame(frame);
  });

  const toggle = (group: ConstantGroup) =>
    setOpen((open) =>
      open.includes(group)
        ? open.filter((one) => one !== group)
        : [...open, group],
    );
  return (
    <div ref={section} class="flex flex-col gap-3 py-6 narrow:py-4">
      <p class="text-muted-foreground">{text("constantsHint")}</p>
      <Violated />
      <ResetAll />
      <div class="border-b">
        <For each={GROUPS}>
          {(group) => (
            <Group
              group={group}
              isOpen={open().includes(group)}
              onToggle={() => toggle(group)}
              material={material()}
              onMaterial={setMaterial}
            />
          )}
        </For>
      </div>
    </div>
  );
}

function Violated() {
  const { status } = useApp();
  const nameOf = (key: Constant) => {
    const { material } = CONSTANTS[key];
    const name = inLanguage(CONSTANTS[key]);
    return material ? `${name} (${writtenChoice(material)})` : name;
  };
  return (
    <For each={status.violated()} keyed={({ assumption }) => assumption}>
      {(violated) => (
        <p class="flex gap-2 rounded-md border border-warning/50 p-2 text-xs text-warning">
          <TriangleAlert class="mt-px size-3.5 shrink-0" />
          <span>
            {text("modelWarningTitle")}
            {": "}
            <Subscripted
              text={text(`assumptions.${violated().assumption}`)}
            />{" "}
            <Subscripted
              text={text("affects", {
                constants: violated().constants.map(nameOf).join(", "),
              })}
            />
          </span>
        </p>
      )}
    </For>
  );
}

function ResetAll() {
  const { constants } = useApp();
  const [isAsking, setAsking] = createSignal(false);
  return (
    <>
      <Button
        variant="outline"
        class="self-start"
        aria-disabled={
          Object.keys(constants.changed()).length ? undefined : "true"
        }
        onClick={() => setAsking(true)}
      >
        <RotateCcw />
        {text("constantsResetAll")}
      </Button>
      <PopupQuestion
        open={isAsking()}
        title={text("constantsResetAllQuestion")}
        description={text("constantsResetAllText")}
        action={text("constantsResetAll")}
        onAction={() => {
          constants.reset();
          setAsking(false);
        }}
        cancel={text("cancel")}
        onCancel={() => setAsking(false)}
        destructive
      />
    </>
  );
}

function Group(props: {
  group: ConstantGroup;
  isOpen: boolean;
  onToggle: () => void;
  material: Material;
  onMaterial: (material: Material) => void;
}) {
  const { constants } = useApp();
  const content = createUniqueId();
  const keys = () => constantsOf(props.group);
  const rows = createMemo(() =>
    keys().filter((key) => {
      const { material } = CONSTANTS[key];
      return !material || material === props.material;
    }),
  );
  const warnings = createMemo(
    () => keys().filter((key) => warningOf(key, constants.all())).length,
  );
  const isChanged = createMemo(() =>
    keys().some((key) => key in constants.changed()),
  );
  return (
    <section class="border-t">
      <GroupHeading>
        <button
          type="button"
          aria-expanded={props.isOpen ? "true" : "false"}
          aria-controls={content}
          onClick={() => props.onToggle()}
          class="group flex min-h-11 w-full items-center gap-2 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span class="flex-1 font-semibold">
            {inLanguage(CONSTANT_GROUPS[props.group])}
          </span>
          <Show
            when={warnings()}
            fallback={
              <Show when={isChanged()}>
                <span class="text-xs text-muted-foreground">
                  {text("changedMark")}
                </span>
              </Show>
            }
          >
            <span class="flex items-center gap-1 text-xs text-warning">
              <TriangleAlert class="size-3.5" />
              {warnings() === 1
                ? text("warningsOne")
                : text("warnings", { n: String(warnings()) })}
            </span>
          </Show>
          <ChevronDown class="size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-out) ease-move group-aria-expanded:rotate-180" />
        </button>
      </GroupHeading>
      <div id={content}>
        <Show when={props.isOpen}>
          <Show when={props.group === "material"}>
            <MaterialMenu
              material={props.material}
              onChange={(material) => props.onMaterial(material)}
            />
          </Show>
          <For each={rows()}>{(key) => <ConstantRow constant={key} />}</For>
        </Show>
      </div>
    </section>
  );
}

const MaterialMenu = (props: {
  material: Material;
  onChange: (material: Material) => void;
}) => (
  <div class="flex items-center gap-2 pb-2">
    <span aria-hidden="true">{text("materialOf")}</span>
    <PopupMenu
      title={text("materialChoose")}
      trigger={(trigger) => (
        <Button
          {...trigger}
          variant="outline"
          size="sm"
          aria-label={`${text("materialOf")} ${writtenChoice(props.material)}`}
        >
          {writtenChoice(props.material)}
          <ChevronDown class="text-muted-foreground" />
        </Button>
      )}
    >
      <PopupChoice
        value={props.material}
        onValueChange={(material) => props.onChange(material as Material)}
      >
        <For each={MATERIALS}>
          {(material) => (
            <PopupOption value={material}>
              {writtenChoice(material)}
            </PopupOption>
          )}
        </For>
      </PopupChoice>
    </PopupMenu>
  </div>
);

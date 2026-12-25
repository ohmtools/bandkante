// ohmtools/design: solid/src/components/ohmtools/language-tabs.tsx (copied by `ohmtools-design add`, do not edit)
import { For } from "solid-js";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { languageName } from "~/lib/ohmtools/language-name";

/** The languages of an app, each named in itself */
export function LanguageTabs<Locale extends string>(props: {
  /** For screen readers */
  label: string;
  locales: readonly Locale[];
  value: Locale;
  onValueChange: (locale: Locale) => void;
}) {
  return (
    <Tabs value={props.value} onValueChange={props.onValueChange}>
      <TabsList aria-label={props.label} class="w-full">
        <For each={props.locales}>
          {(locale) => (
            <TabsTrigger value={locale} lang={locale}>
              {languageName(locale)}
            </TabsTrigger>
          )}
        </For>
      </TabsList>
    </Tabs>
  );
}

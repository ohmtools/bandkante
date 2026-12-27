import { Download, Info, Settings2, Sigma } from "@lucide/solid";
import { lazy, Show } from "solid-js";

import { Logo } from "~/components/header/brand";
import { Area } from "~/components/ohmtools/area";
import { GitHubLink } from "~/components/ohmtools/github-link";
import { LanguageTabs } from "~/components/ohmtools/language-tabs";
import { Button } from "~/components/ui/button";
import {
  install,
  isInstalledByHand,
  isOffered,
} from "~/lib/ohmtools/installing";
import { LANGUAGES } from "~/lib/ohmtools/language";
import { languageName } from "~/lib/ohmtools/language-name";
import { untilLoaded } from "~/lib/ohmtools/late";
import { useApp } from "~/state/app";
import { chooseLanguage, language, text } from "~/state/language";

import { version } from "../../../package.json";
import { GroupHeading } from "./group-heading";

const ConstantsSection = lazy(() =>
  untilLoaded(() => import("./constants-section")),
);

const GROUP = "flex flex-col gap-2 py-6 narrow:py-4";

const Installing = () => (
  <div class={[GROUP, "items-start"]}>
    <GroupHeading class="text-base font-semibold">
      {text("installTitle")}
    </GroupHeading>
    <p>{text("installDescription")}</p>
    <Show
      when={isOffered()}
      fallback={
        <ol class="list-decimal pl-5">
          <li>{text("iosStep1")}</li>
          <li>{text("iosStep2")}</li>
        </ol>
      }
    >
      <Button
        variant="outline"
        class="narrow:h-10 pointer-coarse:h-10"
        onClick={install}
      >
        <Download />
        {text("installApp")}
      </Button>
    </Show>
  </div>
);

const General = () => (
  <>
    <div class={GROUP}>
      {/* The tabs say it themselves. */}
      <p aria-hidden="true" class="font-medium">
        {text("language")}
      </p>
      <LanguageTabs
        label={text("language")}
        locales={LANGUAGES}
        value={language()}
        onValueChange={chooseLanguage}
      />
      <p class="text-xs text-muted-foreground">{text("themeHint")}</p>
    </div>
    <Show when={isOffered() || isInstalledByHand()}>
      <Installing />
    </Show>
  </>
);

const About = () => (
  <div class={GROUP}>
    <div class="flex items-center gap-2">
      <Logo />
      <span class="text-base font-semibold">Bandkante</span>
      <span class="font-mono text-xs text-muted-foreground">{`v${version}`}</span>
      <GitHubLink
        href="https://github.com/ohmtools/bandkante"
        label={text("sourceCode")}
      />
    </div>
    <p>{text("aboutText")}</p>
    <p>{text("footerNote")}</p>
    <p class="text-xs text-muted-foreground">{text("credits")}</p>
  </div>
);

export function Settings() {
  const { dialog, status } = useApp();
  /** What the changed constants do to the results */
  const noteOnConstants = () => {
    const kind = status.kind();
    if (!kind) return undefined;
    if (kind === "changed") return text("constantsChanged");
    return <span class="text-warning">{text("unreliable")}</span>;
  };
  return (
    <Area
      {...dialog.area}
      title={text("settings")}
      sections={[
        {
          value: "general",
          icon: Settings2,
          label: text("settingsGeneral"),
          note: languageName(language()),
          content: General,
        },
        {
          value: "constants",
          icon: Sigma,
          label: text("constants"),
          note: noteOnConstants(),
          content: ConstantsSection,
        },
        {
          value: "about",
          icon: Info,
          label: text("about"),
          note: <span class="font-mono">{`v${version}`}</span>,
          content: About,
        },
      ]}
    />
  );
}

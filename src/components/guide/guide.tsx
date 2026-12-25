import { useApp } from "~/state/app";
import { inLanguage } from "~/state/language";

/** Stands in until the guide is there: this in the sidebar, below 64rem a card in the bench. */
export default function Guide() {
  const { guide } = useApp();
  return <h3 class="font-semibold">{inLanguage(guide.step().title)}</h3>;
}

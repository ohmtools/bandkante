import { useApp } from "~/state/app";

/** Stands in until the bench is there. */
export default function Bench() {
  const app = useApp();
  return (
    <pre class="p-4 text-xs whitespace-pre-wrap">
      {JSON.stringify(app.settings(), null, 1)}
    </pre>
  );
}

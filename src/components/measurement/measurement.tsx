import { useApp } from "~/state/app";

/** Stands in until the measurement is there. */
export default function Measurement() {
  const app = useApp();
  return (
    <pre class="text-xs whitespace-pre-wrap">
      {JSON.stringify(app.numbers().values, null, 1)}
    </pre>
  );
}

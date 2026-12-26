import type { Paper } from "~/components/canvas/paper";
import { widthOf } from "~/components/canvas/text";
import { Subscripted } from "~/components/formula";
import type { Axis } from "~/lib/map/axes";
import { language } from "~/state/language";

/** "Spannung U in V" */
export const titleOf = (axis: Axis) =>
  `${axis.name(language())} in ${axis.unit}`;

const GAP = 8;

/** Beside the map, for eyes only: the values at both ends, between them what the axis shows */
export function AxisLine(props: {
  axis: Axis;
  paper: Paper | undefined;
  isUpright?: boolean;
}) {
  const ends = () =>
    [0, 1].map((share) =>
      props.axis.written(props.axis.scale.valueAt(share), language()),
    );
  const title = () => {
    const { axis, paper, isUpright } = props;
    const [whole, short] = [titleOf(axis), `${axis.symbol} in ${axis.unit}`];
    if (!paper) return short;
    const taken = ends().map((end) => widthOf(paper, end, "number", 11) + GAP);
    const room = (isUpright ? paper.height : paper.width) - taken[0] - taken[1];
    return widthOf(paper, `${whole} →`, "title") <= room ? whole : short;
  };
  return (
    <div
      aria-hidden="true"
      class={["relative", props.isUpright && "[container-type:size]"]}
    >
      <div
        class={[
          "flex items-center justify-between text-[11px] leading-4 whitespace-nowrap text-muted-foreground",
          props.isUpright &&
            "absolute top-full left-0 w-[100cqh] origin-top-left -rotate-90",
        ]}
      >
        <span class="font-mono">{ends()[0]}</span>
        <span>
          <Subscripted text={title()} /> →
        </span>
        <span class="font-mono">{ends()[1]}</span>
      </div>
    </div>
  );
}

import { expect, test } from "vitest";

import { begin, paperOf, type Sheet } from "./paper";

function sheet(): Sheet {
  const context = document.createElement("canvas").getContext("2d")!;
  return { context, width: 101, height: 67, density: 2.625, ink: () => "red" };
}

const circles = ({ context }: Sheet) => {
  context.strokeStyle = "rgb(200 60 0 / 0.3)";
  context.beginPath();
  for (const x of [9, 27, 45]) {
    context.moveTo(x + 5, 20);
    context.arc(x, 20, 5, 0, 2 * Math.PI);
  }
  context.stroke();
};

const pixels = ({ context }: Sheet) =>
  context.getImageData(0, 0, context.canvas.width, context.canvas.height).data;

test("what is kept looks as if it were drawn at once, and is drawn again only for another key", () => {
  const direct = sheet();
  begin(direct);
  circles(direct);

  const paper = paperOf(sheet());
  let count = 0;
  for (const key of ["one", "one", "one", "other", "other"]) {
    begin(paper);
    paper.keep(key, (sheet) => {
      count++;
      circles(sheet);
    });
    expect(pixels(paper)).toEqual(pixels(direct));
  }
  expect(count).toBe(2);
});

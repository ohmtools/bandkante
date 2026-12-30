import { type Accessor, createSignal } from "solid-js";

export interface Draft<Mistake> {
  /** `undefined` while nobody types */
  text: Accessor<string | undefined>;
  mistake: Accessor<Mistake | undefined>;
  /** The field opens with this text. */
  begin: (text: string) => void;
  type: (text: string) => void;
  /** All that was typed, if any of it counts */
  takeBack: () => void;
  /** Nobody types any more: what counts stays. */
  end: () => void;
}

/** What is typed in a field counts at once. A mistake takes it back, once: from then on the value can come from elsewhere. */
export function createDraft<Mistake extends string>(options: {
  /** Takes over what is typed, or says why not */
  onType: (text: string) => Mistake | undefined;
  /** Called as typing begins; what it returns takes back all that was typed. */
  remember: () => () => void;
}): Draft<Mistake> {
  const [text, setText] = createSignal<string>();
  const [mistake, setMistake] = createSignal<Mistake>();
  let undo = () => {};
  let hasTaken = false;

  function begin(text: string) {
    undo = options.remember();
    hasTaken = false;
    setMistake(undefined);
    setText(text);
  }
  function takeBack() {
    if (hasTaken) undo();
    hasTaken = false;
  }
  return {
    text,
    mistake,
    begin,
    type: (typed) => {
      if (text() === undefined) begin(typed);
      setText(typed);
      const mistake = options.onType(typed);
      setMistake(() => mistake);
      if (mistake) takeBack();
      else hasTaken = true;
    },
    takeBack,
    end: () => {
      setText(undefined);
      setMistake(undefined);
    },
  };
}

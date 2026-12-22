import { splitSub } from '@/lib/format'

// One element around the parts: in a flex row with a gap the index would drift away from its symbol.
export function Sub({ text }: { text: string }) {
  return (
    <span>
      {splitSub(text).map((p, i) => (p.sub ? <sub key={i}>{p.t}</sub> : <span key={i}>{p.t}</span>))}
    </span>
  )
}

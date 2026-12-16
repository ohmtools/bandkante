import { splitSub } from '@/lib/format'

/** Text mit tiefgestellten Indizes: „W_F liegt …“ zeigt W mit tiefgestelltem F */
export function Sub({ text }: { text: string }) {
  return (
    <>
      {splitSub(text).map((p, i) => (p.sub ? <sub key={i}>{p.t}</sub> : <span key={i}>{p.t}</span>))}
    </>
  )
}

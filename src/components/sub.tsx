import { splitSub } from '@/lib/format'

export function Sub({ text }: { text: string }) {
  return (
    <>
      {splitSub(text).map((p, i) => (p.sub ? <sub key={i}>{p.t}</sub> : <span key={i}>{p.t}</span>))}
    </>
  )
}

import { splitSub } from '@/lib/format'

/**
 * Text mit tiefgestellten Indizes: „W_F liegt …“ zeigt W mit tiefgestelltem F. Ein Element für alle
 * Teile: in einer Flexzeile mit Abstand (Titel, Menü, Legende) fiel der Index sonst vom Zeichen ab.
 */
export function Sub({ text }: { text: string }) {
  return (
    <span>
      {splitSub(text).map((p, i) => (p.sub ? <sub key={i}>{p.t}</sub> : <span key={i}>{p.t}</span>))}
    </span>
  )
}

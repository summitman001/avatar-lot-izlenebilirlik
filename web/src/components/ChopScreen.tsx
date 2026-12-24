// Parçalama emri oluşturulurken görünen kısa sahne: satır tahtaya üç kez iner, et dört parçaya ayrılır.
import './chop.css'

// Sahnenin süresi; chop.css'teki --chop ile aynı olmalı.
const CHOP_MS = 1600

// Sahne yarıda kesilmesin diye başarıda en az CHOP_MS beklenir; istek hata verirse hemen döner.
export async function withChop<T>(request: Promise<T>): Promise<T> {
  const [result] = await Promise.all([request, new Promise((resolve) => setTimeout(resolve, CHOP_MS))])
  return result
}

// Kesim sırasıyla (sağdan sola) satırın indiği yerler.
const CUTS = [210, 160, 110]
// Etin dört diliminin sol kenarları (soldan sağa); her dilim 50 birim.
const SLICES = [60, 110, 160, 210]

export default function ChopScreen() {
  return (
    <div className="chop no-print" role="status">
      <svg viewBox="0 0 320 190" className="chop-scene" aria-hidden>
        <defs>
          <g id="chop-meat">
            <path d="M66 112 C62 88 92 74 130 80 C164 66 222 72 248 90 C268 104 258 132 226 134 L104 135 C78 135 68 128 66 112Z"
              fill="#c8403c" stroke="#5a1512" strokeWidth="3" />
            <path d="M78 108 C80 92 102 86 128 92 C160 78 214 84 238 98" fill="none" stroke="#f6e3d3" strokeWidth="8" strokeLinecap="round" />
            <path d="M96 122 q20 -10 42 0 t46 -2 t44 -4" fill="none" stroke="#f2b8ab" strokeWidth="3" strokeLinecap="round" />
            <circle cx="135" cy="107" r="9" fill="#f8f1e4" stroke="#5a1512" strokeWidth="2" />
            <circle cx="135" cy="107" r="3" fill="#d9a48f" />
          </g>
          {SLICES.map((x) => (
            <clipPath key={x} id={`chop-slice-${x}`}><rect x={x} y="50" width="50" height="100" /></clipPath>
          ))}
        </defs>

        <rect x="26" y="134" width="268" height="26" rx="9" fill="#b9814a" stroke="#4a2f17" strokeWidth="3" />
        <path d="M44 147 h70 M140 151 h56 M214 144 h58" stroke="#8d5c2f" strokeWidth="3" strokeLinecap="round" />

        {SLICES.map((x, i) => (
          <g key={x} className={`chop-piece chop-piece-${i}`}>
            <g clipPath={`url(#chop-slice-${x})`}><use href="#chop-meat" /></g>
            {/* Kesik yüzü: parçalar ayrılınca görünür. */}
            {i > 0 && <rect x={x} y="88" width="3" height="46" fill="#5a1512" />}
          </g>
        ))}

        {CUTS.map((x, i) => (
          <g key={x} transform={`translate(${x} 134)`}>
            <g className="chop-spark" style={{ animationDelay: `calc(var(--chop) * ${i * 0.22})` }}>
              <path d="M-12 -52 l-13 -11 M0 -56 v-17 M12 -52 l13 -11 M-28 -4 l-17 -5 M28 -4 l17 -5"
                stroke="#f4a522" strokeWidth="5" strokeLinecap="round" fill="none" />
              <g fill="#c8403c">
                <circle cx="-22" cy="-30" r="4" />
                <circle cx="24" cy="-38" r="3" />
                <circle cx="6" cy="-66" r="2.5" />
              </g>
            </g>
          </g>
        ))}

        <g className="chop-cleaver">
          <path d="M20 -34 h34 a6 6 0 0 1 0 13 h-34z" fill="#6b4226" stroke="#2b2723" strokeWidth="3" />
          <path d="M-28 -44 h50 v38 q-25 9 -50 6z" fill="#dfe4e8" stroke="#2b2723" strokeWidth="3" strokeLinejoin="round" />
          <path d="M-22 -8 q22 3 38 -2" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <circle cx="-18" cy="-34" r="3.5" fill="#2b2723" />
        </g>
      </svg>
      <p className="chop-label">
        PARÇALANIYOR<span aria-hidden><i>.</i><i>.</i><i>.</i></span>
      </p>
    </div>
  )
}

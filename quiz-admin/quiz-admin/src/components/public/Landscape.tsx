// Original layered woodcut for the journal cover. All geometry is deterministic on the server.
function ridge(points: number[], seed: number) {
  const outline = Array.from({ length: 321 }, (_, i) => {
    const n = i * (points.length - 1) / 320
    const k = Math.floor(n)
    const height = points[k] + ((points[k + 1] ?? points[k]) - points[k]) * (n - k)
    const edge = 3 * Math.sin(i * 0.51 + seed) + 2 * Math.cos(i * 1.82) + 5 * Math.sin(i * 0.23 + seed)
    return i * 2 + ',' + Math.round(height + edge)
  })
  return 'M' + outline.join(' ') + 'V540H0Z'
}

export default function Landscape() {
  return <svg viewBox="0 0 640 540" aria-hidden="true" className="landscape">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="var(--sky)" /><stop offset=".64" stopColor="var(--horizon)" />
      </linearGradient>
      <linearGradient id="mist" x2="0" y2="1">
        <stop stopColor="var(--hill)" /><stop offset=".8" stopColor="var(--horizon)" />
      </linearGradient>
      <filter id="paper"><feTurbulence baseFrequency=".62" numOctaves="3" stitchTiles="stitch" /></filter>
      <g id="fir">
        <path d="M-1 0L0-95L2 0Z" />
        {Array.from({ length: 13 }, (_, i) => {
          const y = -91 + i * 6
          const w = 4 + i * 1.5 + Math.sin(i * 8) * 3
          return <path key={i} d={`M0 ${y - 6}l${w} 14 -4 -2 6 6 -${w + 2} -6 -${w} 5 4 -5 -5 1Z`} />
        })}
      </g>
      <g id="temple">
        <path d="M-21 0v-20h5v-17h4v-17h5l7-31 7 31h5v17h4v17h5V0Z" />
        {[0,1,2].map(i => <g key={i} transform={`translate(0 ${-19-i*17}) scale(${1-i*.17})`}>
          <path d="M-34-7Q-21-1 0-20Q21-1 34-7L26 1H-26Z" />
          <path stroke="#ffbe69" strokeWidth="3" d="M-10 4v7M0 4v7M10 4v7" />
        </g>)}
      </g>
    </defs>
    <path fill="url(#sky)" d="M0 0H640V540H0Z" />
    {[105,124,146].map(r => <circle key={r} cx="350" cy="178" r={r} fill="none" stroke="var(--sun)" opacity=".48" />)}
    <circle cx="350" cy="178" r="88" fill="var(--sun)" />
    <g fill="var(--horizon)" opacity=".8">
      <path d="M0 164Q94 145 176 164L311 168H0ZM640 126Q545 116 497 127L398 132H640ZM136 202L453 195L532 202Z" />
    </g>
    <path d={ridge([163,209,184,225,245,221,251,203,163,219,180],2)} fill="url(#mist)" opacity=".68" />
    <path d={ridge([202,245,225,287,306,242,278,236,245,179],4)} fill="url(#mist)" />
    <path d={ridge([226,296,310,340,353,326,312,260,248,226],3)} fill="var(--ridge)" />
    <g fill="var(--woods)">
      <use href="#temple" transform="translate(501 269) scale(.9)" />
      {Array.from({length: 35},(_,i) => <use key={i} href="#fir"
        transform={`translate(${410+i*7} ${325-i*2.6}) scale(${.2+.15*Math.cos(i)+i*.007})`} />)}
      <path d="M640 224L557 251L525 259L456 267L432 303L378 326L295 363L640 407Z" />
    </g>
    <path d="M0 331Q181 398 342 345T640 300V540H0Z" fill="var(--horizon)" opacity=".81" />
    <path d={ridge([268,316,354,380,412,410,378,365,313],7)} fill="var(--woods)" />
    <g fill="var(--near)">
      {Array.from({length: 46},(_,i) => <use key={i} href="#fir"
        transform={`translate(${i*15} ${452-105*Math.cos(i*.14)}) scale(${.45+.25*Math.sin(i*5)+.32*Math.cos(i*.14)})`} />)}
      <path d="M0 304L119 381L162 418L228 427L260 440L308 439L365 457L338 477L412 493L524 431L640 347V540H0Z" />
      <use href="#fir" transform="translate(48 388) scale(2.7)" />
      <use href="#fir" transform="translate(111 423) scale(1.82)" />
      <use href="#fir" transform="translate(609 408) scale(2.24)" />
      <circle cx="260" cy="355" r="15" />
      <path d="M249 366Q221 377 225 415Q197 428 217 438H306Q322 428 296 416L283 380L269 365Z" />
    </g>
    <path fill="#f68b31" d="M245 368Q268 370 280 378L294 416Q264 415 233 436L215 432L232 416Q221 384 245 368Z" />
    <path fill="#af461d" d="M245 368Q228 397 284 402Q248 406 236 428L268 410L221 434L214 432L229 415Q219 389 245 368" />
    <g fill="none" stroke="var(--near)" strokeWidth="2.4" strokeLinecap="round">
      <path d="M161 105q12-2 18 6q2-11 15-15M207 133q8 0 13 6q3-7 11-10M196 76q7-1 10 4q4-7 10-8" />
    </g>
    <path filter="url(#paper)" opacity=".14" d="M0 0H640V540H0Z" />
  </svg>
}

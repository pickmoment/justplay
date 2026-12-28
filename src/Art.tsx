import { memo } from 'react'
import type { Track } from './types'

function Piano() {
  return (
    <g transform="translate(8 56) rotate(-21) skewX(12)">
      <rect x="-4" y="-61" width="198" height="120" rx="5" fill="#201833" />
      <rect x="-5" y="-64" width="198" height="110" rx="5" fill="url(#violet)" stroke="#b997ff" />
      <path d="M1 -14H195V-7H1Z" fill="#37263f" />
      <path d="M2 -12H195" stroke="#ec7a98" strokeWidth="2" />
      {Array.from({ length: 13 }, (_, i) => (
        <g key={i} transform={'translate(' + (2 + i * 16) + ' -10)'}>
          <rect width="15.5" height="64" rx="2" fill="#aaa0bd" />
          <rect width="15.5" height="58" rx="1.3" fill="url(#ivory)" stroke="#4d435d" strokeWidth=".55" />
          <path d="M1 56h13" stroke="#fff" />
        </g>
      ))}
      {Array.from(
        { length: 12 },
        (_, i) =>
          ![2, 6].includes(i % 7) && (
            <g key={i} transform={'translate(' + (13 + i * 16) + ' -14)'}>
              <rect width="11" height="42" rx="1.5" fill="#14111f" />
              <rect x="-1.5" width="10" height="37" rx="1" fill="url(#ebony)" stroke="#171223" />
              <path d="M0 36H8M8 2V35" fill="none" stroke="#8f81a5" strokeWidth=".85" />
            </g>
          ),
      )}
      <rect x="-6" y="-63" width="7" height="117" rx="1.5" fill="url(#violet)" />
      <path d="M0 -17H190" stroke="#e6caff" opacity=".5" />
    </g>
  )
}
function Strings({ bass }: { bass: boolean }) {
  const shape = bass
    ? 'M24 10C1 19 -4 60 18 82C40 105 77 78 98 83Q125 89 137 76Q140 71 133 70C104 73 90 62 107 48L115 34Q95 29 113 15C120 10 138 12 151 6Q160 0 149 -5Q130 -11 104 -1C60 15 57 -3 24 10Z'
    : 'M4 48C4 9 24 -7 51 3C79 15 75 16 96 9C130 -4 136 24 136 48C136 79 124 96 96 87C75 80 72 82 51 93C23 104 4 85 4 48Z'
  return (
    <g
      transform={
        bass ? 'translate(1 43) rotate(-31 52 43) scale(.94)' : 'translate(3 35) rotate(-30 54 42) scale(.98)'
      }
    >
      <path d={shape} transform="translate(-4,6)" fill={bass ? '#095258' : '#803713'} />
      <path
        d={shape}
        fill={bass ? 'url(#aqua)' : 'url(#maple)'}
        stroke={bass ? '#b7f5ed' : '#ffdd89'}
        strokeWidth="2.4"
      />
      <path d={shape} fill="none" stroke={bass ? '#247274' : '#884126'} strokeWidth=".8" />
      {bass ? (
        <g>
          <path
            d="M79 22C61 23 58 46 65 63C72 78 86 70 106 76Q110 75 101 70Q88 58 105 45L105 32Q94 30 100 20Z"
            fill="url(#ivory)"
            stroke="#364949"
          />
          <rect x="31" y="31" width="14" height="32" rx="2" fill="url(#silver)" stroke="#122327" />
          <rect x="52" y="30" width="11" height="31" rx="2" fill="#172431" />
          <rect x="72" y="32" width="12" height="31" rx="2" fill="#172431" />
          {[35, 42, 49, 56].map((y) => (
            <path key={y} d={'M55 ' + y + 'h5 m15 0h5'} stroke="#b1b7b2" strokeWidth="2" />
          ))}
          {[43, 56, 69].map((x, i) => (
            <circle key={x} cx={x} cy={76 - i * 2} r="4.4" fill="url(#silver)" stroke="#1d3840" />
          ))}
        </g>
      ) : (
        <g>
          <path d="M50 65Q94 53 108 70Q81 67 61 77Z" fill="#612915" />
          <circle cx="82" cy="48" r="22" fill="none" stroke="#8e3e19" strokeWidth="2" />
          <circle cx="82" cy="48" r="19" fill="#211613" stroke="#ffe599" strokeWidth="2" />
          <rect x="34" y="25" width="10" height="46" rx="3" fill="#431e17" />
          <path d="M41 32V64" stroke="#fcdfa3" strokeWidth="2" />
        </g>
      )}
      <rect
        x="94"
        y="33"
        width="155"
        height="30"
        rx="1"
        fill={bass ? '#24242b' : '#422521'}
        stroke="#deb474"
        strokeWidth="1.6"
      />
      {[99, 105, 112, 120, 129, 139, 150, 162, 175, 189, 204, 220, 237].map((x) => (
        <path key={x} d={'M' + x + ' 33v30'} stroke="#bda799" strokeWidth="1.7" />
      ))}
      {[116, 144, 181, 212].map((x) => (
        <circle key={x} cx={x} cy="48" r="1.9" fill="#eee5dc" />
      ))}
      {Array.from({ length: bass ? 4 : 6 }, (_, i) => (
        <path
          key={i}
          d={'M36 ' + (36 + i * (bass ? 7.5 : 4.6)) + 'h214'}
          stroke="#f9dfba"
          strokeWidth={bass ? 1.5 : 0.9}
        />
      ))}
    </g>
  )
}
function Drum() {
  return (
    <g transform="translate(10 4) rotate(13 85 52)">
      <path d="M16 40V95C16 120 147 120 147 95V40Z" fill="url(#rose)" stroke="#8f2540" />
      <path d="M16 87C16 113 147 113 147 87V96C147 122 16 122 16 96Z" fill="url(#silver)" />
      {[19, 37, 74, 114, 139].map((x, i) => (
        <g key={x} transform={'translate(' + x + ' ' + [48, 58, 62, 59, 51][i] + ')'}>
          <rect x="1" width="4" height="45" fill="url(#silver)" />
          <rect x="-2" y="11" width="10" height="20" rx="3" fill="url(#silver)" stroke="#352c33" />
        </g>
      ))}
      <ellipse cx="81.5" cy="42" rx="67" ry="24" fill="url(#silver)" />
      <ellipse cx="81.5" cy="36" rx="67" ry="23" fill="url(#silver)" stroke="#eee" />
      <ellipse cx="81.5" cy="36" rx="63" ry="20" fill="url(#ivory)" stroke="#55505e" strokeWidth="2" />
      <path d="M20 35Q63 7 142 34" stroke="#b7acb7" strokeWidth="3" fill="none" />
      {[-32, -52].map((a, i) => (
        <g key={a} transform={'translate(' + (53 + i * 34) + ' 39) rotate(' + a + ')'}>
          <path d="M0 -1.6L146 -5V5L0 1.6Z" fill="url(#wood)" stroke="#a26134" strokeWidth=".7" />
          <ellipse rx="6" ry="3" fill="#f7cd8a" stroke="#aa744c" />
        </g>
      ))}
    </g>
  )
}
const gradients = {
  violet: ['#2c223f', '#8976ae', '#392659'],
  ivory: ['#b8b2cc', '#efeaf5', '#fffef9'],
  ebony: ['#100f15', '#242336', '#494159'],
  aqua: ['#94fae8', '#36bcb5', '#14787c'],
  maple: ['#ffe8a2', '#f5aa4a', '#cf681a'],
  silver: ['#393444', '#e3e4f2', '#665e69', '#fff', '#514956'],
  rose: ['#922537', '#ff8295', '#e34862', '#942136'],
  wood: ['#fff5bd', '#e59d5b', '#92481c'],
}
export const Art = memo(function Art({ track }: { track: Track }) {
  return (
    <svg className="art" viewBox="0 0 180 110" aria-hidden="true">
      {track === 'piano' && (
        <defs>
          {Object.entries(gradients).map(([id, g]) => (
            <linearGradient
              id={id}
              key={id}
              x2={['silver', 'rose'].includes(id) ? '1' : '0'}
              y2={['silver', 'rose'].includes(id) ? '0' : '1'}
            >
              {g.map((c, i) => (
                <stop key={i} offset={i / (g.length - 1)} stopColor={c} />
              ))}
            </linearGradient>
          ))}
        </defs>
      )}
      {track === 'piano' ? <Piano /> : track === 'drums' ? <Drum /> : <Strings bass={track === 'bass'} />}
    </svg>
  )
})

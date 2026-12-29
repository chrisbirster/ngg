// The two pilots are fixed to their marks, including when the opener rotates.
export function Pilot(props: { fox: boolean }) {
  const fox = props.fox;
  const suit = fox ? "#ff7a40" : "#6e86ff";
  const trim = fox ? "#ffcb72" : "#92faff";
  const shadow = fox ? "#c53a45" : "#423ab5";
  const id = fox ? "comet" : "orbit";
  return (
    <svg
      viewBox="0 0 210 196"
      class="pilot"
      aria-hidden="true"
      style={{ transform: fox ? "" : "scaleX(-1)" }}
    >
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stop-color={trim} />
          <stop offset=".28" stop-color={suit} />
          <stop offset="1" stop-color={shadow} />
        </linearGradient>
        <linearGradient id={id + "visor"} x2=".25" y2="1">
          <stop stop-color="#442f7a" />
          <stop offset=".5" stop-color="#14142d" />
          <stop offset="1" stop-color="#242050" />
        </linearGradient>
      </defs>
      <g stroke="#100e2c" stroke-width="5" stroke-linejoin="round">
        <g fill={shadow}>
          <path d="M70 121Q43 120 34 141T60 156L85 139Z" />
          <path d="M140 118L160 104Q181 84 188 112T147 147Z" />
          <path d="M79 153L69 169Q62 187 88 183L110 158Z" />
          <path d="M114 152L127 175Q140 188 153 171L140 141Z" />
        </g>
        <g fill={"url(#" + id + ")"}>
          <path d="M83 109Q60 135 84 159Q103 173 132 155Q150 137 134 106Z" />
          <path d="M29 137Q44 122 59 139Q68 152 52 162Q30 171 25 151Z" />
          <path d="M158 116Q148 100 164 92T190 100Q199 121 176 123Z" />
          {fox ? (
            <>
              <path d="M50 77L37 19Q38 7 49 13L95 43M117 41L154 8Q163 1 164 16L166 70" />
              <path d="M53 32L61 57L76 49ZM151 26L136 42L153 50Z" fill={shadow} stroke-width="2" />
            </>
          ) : (
            <>
              <path d="M83 45L66 16" stroke="#151433" stroke-width="8" stroke-linecap="round" />
              <circle cx="65" cy="15" r="11" fill={trim} />
              <path d="M50 59L27 41L29 77L51 95Z" />
              <path d="M144 49L171 27V61L153 74Z" />
            </>
          )}
          <path d="M39 90C35 51 52 31 94 29S164 35 171 74Q186 119 131 128L88 130Q44 128 39 90Z" />
        </g>
        <path d="M65 50Q84 32 127 37" fill="none" stroke="#fff" opacity=".6" stroke-linecap="round" />
        <path
          d="M73 104Q53 69 82 58Q101 51 148 53Q171 54 171 87Q172 108 129 112Q86 118 73 104Z"
          stroke={trim}
          fill={"url(#" + id + "visor)"}
        />
        <path
          d="M84 67L104 62M113 62L118 61"
          stroke="#ffffff"
          stroke-width="3.5"
          opacity=".4"
          stroke-linecap="round"
        />
        <rect x="32" y="67" width="27" height="40" rx="11" fill={suit} />
        <path d="M46 79V94" stroke={trim} stroke-width="6" stroke-linecap="round" />
        <g stroke={trim} stroke-linecap="round" stroke-width="7">
          {fox ? <path d="M97 77L107 82M148 76L139 82" /> : <path d="M104 76V86M145 73V83" />}
          <path d="M118 90Q125 97 132 89" fill="none" stroke-width="4" />
        </g>
        <path d="M94 131L100 150Q114 159 132 146L136 128" fill="#222044" stroke-width="3" />
        {fox ? (
          <path d="M111 135L121 145M121 135L111 145" stroke={trim} stroke-width="4" />
        ) : (
          <circle cx="116" cy="140" r="6" fill="none" stroke={trim} stroke-width="4" />
        )}
      </g>
    </svg>
  );
}

export function Galaxy() {
  return (
    <div aria-hidden="true" class="space">
      <div class="stars" />
      <svg class="planet" viewBox="0 0 210 140">
        <defs>
          <linearGradient id="gas" x1="0" y1="0" x2=".6" y2="1">
            <stop stop-color="#b795ff" />
            <stop offset=".4" stop-color="#5a42bf" />
            <stop offset=".95" stop-color="#211742" />
          </linearGradient>
          <clipPath id="disc">
            <circle cx="105" cy="70" r="54" />
          </clipPath>
        </defs>
        <g transform="rotate(-22 105 70)">
          <circle cx="105" cy="70" r="54" fill="url(#gas)" />
          <g clip-path="url(#disc)" stroke-width="9" fill="none" stroke="#c398ff" opacity=".18">
            <path d="M50 26Q95 54 168 39M45 49Q96 74 170 58M40 100Q90 124 163 108" />
          </g>
          <path d="M55 55C-85 57 148 130 202 80Q216 65 158 56C334 124 -85 83 55 55" fill="#aa89ff" />
        </g>
      </svg>
      <div class="hills far" />
      <div class="hills" />
      <div class="grid-floor" />
    </div>
  );
}

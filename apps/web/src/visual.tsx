import React from "react"
import type { Invoice } from "../../api/src/records.ts"
import { formatXLM } from "@muxorbit/sdk"

export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
        <g transform="rotate(-36 20 20)">
          <circle cx="20" cy="20" r="13.7" fill="#6246ee" />
          <ellipse cx="20" cy="20" rx="20" ry="6.3" stroke="white" strokeWidth="4.6" fill="none" />
          <ellipse
            cx="20"
            cy="20"
            rx="19.2"
            ry="5.7"
            stroke="#6246ee"
            strokeWidth="2.4"
            fill="none"
          />
          <circle cx="30.5" cy="5.8" r="3" fill="#6246ee" />
        </g>
      </svg>
      MuxOrbit
    </div>
  )
}

export function Planet() {
  return (
    <svg className="planet" viewBox="0 0 380 260" aria-hidden="true">
      <defs>
        <radialGradient id="air">
          <stop stopColor="#8c91ff" stopOpacity=".87" />
          <stop offset="1" stopColor="#4e37e8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="surface" cx="30%" cy="12%" r="92%">
          <stop stopColor="#f6eaff" />
          <stop offset=".13" stopColor="#bcb9ff" />
          <stop offset=".42" stopColor="#7966f6" />
          <stop offset=".68" stopColor="#5131ca" />
          <stop offset=".89" stopColor="#2e1f8e" />
          <stop offset="1" stopColor="#928afa" />
        </radialGradient>
        <linearGradient id="ring" x1="0" x2="1" y1="0" y2="0">
          <stop stopColor="#837bff" stopOpacity=".1" />
          <stop offset=".37" stopColor="#fff" />
          <stop offset=".64" stopColor="#a0ddff" />
          <stop offset="1" stopColor="#a4a8ff" stopOpacity=".18" />
        </linearGradient>
        <clipPath id="orb">
          <circle cx="228" cy="130" r="78" />
        </clipPath>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".63"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <circle cx="230" cy="130" r="174" fill="url(#air)" />
      {Array.from({ length: 67 }, (_, i) => (
        <circle
          key={i}
          cx={(83 * i + 9) % 380}
          cy={(i * i * 21 + 2 * i) % 260}
          fill="#e4dfff"
          opacity={(i % 4) * 0.15 + 0.18}
          r={i % 8 === 0 ? 1.25 : 0.65}
        />
      ))}
      <g transform="rotate(-27 228 130)" fill="none" strokeWidth=".85" stroke="#dfddff">
        {[108, 148, 188, 233].map((r, i) => (
          <ellipse key={r} cx="228" cy="130" rx={r} ry={r * 0.28} opacity={0.58 - i * 0.1} />
        ))}
      </g>
      <circle cx="228" cy="130" r="78" fill="url(#surface)" stroke="#b9aeff" strokeWidth=".7" />
      <g clipPath="url(#orb)">
        <g transform="rotate(-26 228 130)" fill="none" stroke="#fff">
          {Array.from({ length: 43 }, (_, i) => (
            <path
              key={i}
              d={"M110 " + (i * 4 + 30) + " q110 63 226 -6"}
              opacity={0.04 + (i % 6) * 0.018}
              strokeWidth={i % 7 === 0 ? 3 : 0.7}
            />
          ))}
        </g>
        <rect
          x="143"
          y="50"
          width="170"
          height="165"
          filter="url(#grain)"
          opacity=".21"
          style={{ mixBlendMode: "overlay" }}
        />
      </g>
      <g transform="rotate(-27 228 130)" fill="none" stroke="url(#ring)">
        {[108, 148, 188, 233].map((r, i) => (
          <path
            d={"M" + (228 - r) + " 130 a" + r + " " + r * 0.28 + " 0 0 0 " + 2 * r + " 0"}
            key={i}
            strokeWidth={i === 1 ? 2.6 : 1}
            opacity={i === 1 ? 1 : 0.6}
          />
        ))}
        <circle cx="103" cy="152" r="5" fill="#e0dbff" />
        <circle cx="348" cy="90" r="10" fill="url(#surface)" />
      </g>
    </svg>
  )
}
export function amount(n: string | bigint) {
  const [whole, digits] = formatXLM(n).split(".")
  return BigInt(whole).toLocaleString("en-US") + (digits ? "." + digits : ".00")
}
export function Progress({ items }: { items: Invoice[] }) {
  const parts = [
    {
      name: "Paid",
      color: "#6446ed",
      list: items.filter((i) => i.status === "Paid" || i.status === "Overpaid"),
    },
    { name: "Partial", color: "#f8b247", list: items.filter((i) => i.status === "Partial") },
    {
      name: "Pending",
      color: "#c9cee1",
      list: items.filter((i) => i.status === "Pending" || i.status === "Expired"),
    },
  ]
  let start = 0
  const overdue = items.filter((i) => i.status === "Expired").length
  return (
    <section className="panel progress">
      <div className="row">
        <h3>Invoice status</h3>
        <span className="small">All time</span>
      </div>
      <div className="summary">
        <div className="donut">
          <svg viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="50" stroke="#eef0f5" fill="none" strokeWidth="12" />
            {parts.map((p) => {
              const n = (p.list.length / Math.max(1, items.length)) * 100
              const offset = start
              start += n
              return n > 0 ? (
                <circle
                  key={p.name}
                  cx="60"
                  cy="60"
                  r="50"
                  pathLength="100"
                  fill="none"
                  transform="rotate(-90 60 60)"
                  stroke={p.color}
                  strokeWidth="12"
                  strokeDasharray={Math.max(0.1, n - (n === 100 ? 0 : 0.85)) + " 100"}
                  strokeDashoffset={-offset}
                />
              ) : null
            })}
          </svg>
          <div>
            <b>{items.length}</b>
            <span>Invoices</span>
          </div>
        </div>
        <div className="legend">
          {parts.map((p) => (
            <div key={p.name}>
              <i style={{ background: p.color }} />
              <span>{p.name === "Pending" && overdue ? "Open / expired" : p.name}</span>
              <strong>{p.list.length}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

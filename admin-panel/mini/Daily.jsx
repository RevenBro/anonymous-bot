import React, { useState } from "react";
import { Dices, Sparkles, Send } from "lucide-react";

export function Daily({ items, link, onShare }) {
  const [index, next] = useState(0);
  if (!items?.length) return null;
  const { question, payload } = items[index % items.length];
  const url = new URL(link);
  url.searchParams.set("start", payload);
  return (
    <section className="daily">
      <div className="row">
        <strong>
          <Sparkles /> Kun savoli
        </strong>
        <small>
          {index + 1} / {items.length}
        </small>
      </div>
      <h3 aria-live="polite">{question}</h3>
      <div className="row">
        <button onClick={() => next((index + 1) % items.length)}>
          <Dices />
          Boshqasi
        </button>
        <button
          onClick={() =>
            onShare(url.href, question + "\nAnonim javob yozing 💬")
          }
        >
          <Send />
          Savolni ulashish
        </button>
      </div>
    </section>
  );
}

export function Mascot() {
  return (
    <svg className="mascot" viewBox="0 0 160 140" aria-hidden="true">
      <defs>
        <linearGradient id="ghost" x1="0" y1="0" x2=".4" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".58" stopColor="#fbfbff" />
          <stop offset="1" stopColor="#c5d0ff" />
        </linearGradient>
      </defs>
      <g transform="rotate(10 80 70)">
        <path
          fill="url(#ghost)"
          d="M32 63C32 2 126 2 126 63Q126 77 139 88C150 101 132 110 118 100Q109 128 76 118Q47 130 31 128Q46 114 43 99C19 115 9 99 22 86Q32 78 32 63Z"
        />
        <path
          fill="#171637"
          d="M43 59Q49 43 76 51C90 55 104 40 117 56Q122 81 102 83Q92 86 81 75Q77 72 74 76C56 94 36 77 43 59"
        />
        <ellipse cx="60" cy="66" rx="7" ry="9" fill="white" />
        <ellipse cx="97" cy="66" rx="7" ry="9" fill="white" />
      </g>
      {[
        [22, 35],
        [133, 19],
        [143, 111],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={"translate(" + x + " " + y + ")"}
          fill="#a1ffe4"
          d="M0-11 Q1-1 10 0Q1 1 0 11Q-1 1-10 0Q-1-1 0-11"
        />
      ))}
    </svg>
  );
}

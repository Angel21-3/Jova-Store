"use client";

import { useEffect, useRef } from "react";

// The mascot, with its raised hand as a separate piece at the top right.
const MASCOT = { href: "/jova-thumbs-up.webp", width: 470, height: 474 };

/**
 * Celebrates a finished order: the mascot raises its thumb while a green check
 * is drawn. The CSS animations start from hidden states, so customers who
 * prefer reduced motion see the finished drawing.
 */
export function OrderSuccess() {
  const sectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The order button is at the bottom of a long page.
    sectionRef.current?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <div className="order-success" ref={sectionRef}>
      {/* One picture, cut into the pieces that move. Every moving group turns
          around its own (0, 0), set by its parent. */}
      <svg viewBox="0 0 480 464" aria-hidden="true">
        <defs>
          <clipPath id="order-success-head">
            <path d="M0 0H362V230H334L323 262L306 279L286 291L259 300L240 301L215 308L190 315L160 316L125 316L100 313L80 304L66 293L57 280L0 276Z" />
          </clipPath>
          <clipPath id="order-success-body">
            <path d="M50 320L85 306L130 305L215 297L260 292L300 300H330V474H50Z" />
          </clipPath>
          <clipPath id="order-success-fist">
            <path d="M370 52L395 53.5L409 58L428 46L470 40V150H370Z" />
          </clipPath>
          <clipPath id="order-success-thumb">
            <path d="M370 0H424L427 47L428 66H392L394 53L370 50Z" />
          </clipPath>
        </defs>

        <g transform="translate(406 392)">
          <circle className="order-success-disc" r="56" />
          <circle
            className="order-success-ring"
            r="56"
            pathLength={1}
            transform="rotate(-90)"
          />
          <path
            className="order-success-check"
            d="M-27 1L-7 22L28 -21"
            pathLength={1}
          />
        </g>

        <g className="order-success-mascot">
          <image {...MASCOT} clipPath="url(#order-success-body)" />
          <g transform="translate(190 304)">
            <g className="order-success-head">
              <g transform="translate(-190 -304)">
                <image {...MASCOT} clipPath="url(#order-success-head)" />
                <g className="order-success-eyelids">
                  <circle cx="112.5" cy="222" r="29.5" />
                  <circle cx="265" cy="196" r="29.5" />
                  <path d="M87 226Q113 245 138 222M240 201Q266 219 290 195" />
                </g>
              </g>
            </g>
          </g>
          <g transform="translate(85 464)">
            <g className="order-success-hand">
              <g transform="translate(-422.5 -139)">
                <g className="order-success-thumb">
                  <image {...MASCOT} clipPath="url(#order-success-thumb)" />
                </g>
                <image {...MASCOT} clipPath="url(#order-success-fist)" />
              </g>
            </g>
          </g>
        </g>

        <path
          className="order-success-sparks"
          d="M42 336L28 322M36 358L16 353M35 381L16 386"
          pathLength={1}
        />
      </svg>
      <div role="status">
        <h2>¡Tu compra ha sido realizada!</h2>
        <p className="order-success-waiting">
          Esperando confirmación
          <span aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </p>
      </div>
    </div>
  );
}

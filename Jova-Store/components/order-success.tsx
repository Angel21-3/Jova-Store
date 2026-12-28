"use client";

import { useEffect, useRef } from "react";

const MASCOT = "/jova-mascot.webp";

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
      {/* Every moving group turns around its own (0, 0), set by its parent. */}
      <svg viewBox="0 0 296 182" aria-hidden="true">
        <defs>
          <clipPath id="order-success-frame">
            <rect x="0" y="0" width="296" height="182" />
          </clipPath>
          <clipPath id="order-success-head">
            <path d="M0 0H145V100L132 110L118 118.5L104 121.5L92 125L70 128L45 127.5L28 121L15 110L0 100Z" />
          </clipPath>
          <clipPath id="order-success-body">
            <path d="M0 123H32L45 118L100 114L112 119L145 121V186H0Z" />
          </clipPath>
        </defs>

        <g transform="translate(48 100)">
          <circle className="order-success-disc" r="36" />
          <circle
            className="order-success-ring"
            r="36"
            pathLength={1}
            transform="rotate(-90)"
          />
          <path
            className="order-success-check"
            d="M-17 1L-5 14L18 -13"
            pathLength={1}
          />
        </g>

        <g clipPath="url(#order-success-frame)">
          <g className="order-success-mascot">
            <g transform="translate(98 10)">
              <image
                href={MASCOT}
                width="145"
                height="260"
                clipPath="url(#order-success-body)"
              />
              <g transform="translate(70 122)">
                <g className="order-success-head">
                  <g transform="translate(-70 -122)">
                    <image
                      href={MASCOT}
                      width="145"
                      height="260"
                      clipPath="url(#order-success-head)"
                    />
                    <g className="order-success-eyelids">
                      <circle cx="43" cy="89" r="13" />
                      <circle cx="106.5" cy="77" r="13" />
                      <path d="M32 91Q43 98 54 91M95.5 79Q106.5 86 117.5 79" />
                    </g>
                  </g>
                </g>
              </g>

              <g transform="translate(120 161)">
                <g className="order-success-arm">
                  <path
                    className="order-success-skin"
                    d="M-12.5 0C-12.5 -16 -10 -30 -9 -44H9C10 -30 12.5 -16 12.5 0A12.5 12.5 0 0 1 -12.5 0Z"
                  />
                  <g transform="translate(0 -40) rotate(-50)">
                    <g transform="translate(-6 -20)">
                      <rect
                        className="order-success-skin order-success-thumb"
                        x="-7"
                        y="-30"
                        width="14"
                        height="38"
                        rx="7"
                      />
                    </g>
                    <rect
                      className="order-success-skin"
                      x="-15"
                      y="-29"
                      width="31"
                      height="32"
                      rx="11"
                    />
                    <path
                      className="order-success-fingers"
                      d="M1 -21H15M0 -13H15.5M1 -5H15"
                    />
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>

        <path
          className="order-success-sparks"
          d="M265 76L275 66M272 92L286 89M250 68L252 55"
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

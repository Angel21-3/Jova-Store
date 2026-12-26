"use client";

import { useEffect, useRef, useState } from "react";
import { getTargetFilter, getTargetUrl } from "../utils/banners";

export type CarouselSlide = {
  id: string;
  /** Small line above the title. */
  eyebrow?: string;
  title: string;
  subtitle: string | null;
  images: string[];
  /** Shown as a badge on discount slides. */
  percent?: number;
  buttonLabel: string;
  target: string;
};

const SLIDE_DURATION = 6000;

// Wider photos fill the slide; the rest are shown whole beside the text.
const WIDE_PHOTO_RATIO = 1.8;

type HomeCarouselProps = {
  slides: CarouselSlide[];
  onSelectFilter: (filter: string) => void;
};

export function HomeCarousel({ slides, onSelectFilter }: HomeCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [widePhotoIds, setWidePhotoIds] = useState<string[]>([]);
  const [paused, setPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);

  function showSlide(index: number) {
    const track = trackRef.current;
    if (!track) return;
    const next = (index + slides.length) % slides.length;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    track.scrollTo({
      left: next * track.clientWidth,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }

  useEffect(() => {
    if (paused || interacting || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setTimeout(() => {
      const track = trackRef.current;
      if (!track) return;
      track.scrollTo({
        left: ((current + 1) % slides.length) * track.clientWidth,
        behavior: "smooth",
      });
    }, SLIDE_DURATION);
    return () => window.clearTimeout(timer);
  }, [current, interacting, paused, slides.length]);

  if (slides.length === 0) return null;

  return (
    <section
      className="home-carousel"
      aria-roledescription="carrusel"
      aria-label="Ofertas y preventas"
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocus={() => setInteracting(true)}
      onBlur={() => setInteracting(false)}
    >
      <div
        className="carousel-track"
        ref={trackRef}
        onScroll={(event) => {
          const { scrollLeft, clientWidth } = event.currentTarget;
          setCurrent(Math.round(scrollLeft / clientWidth));
        }}
      >
        {slides.map((slide, index) => {
          const filter = getTargetFilter(slide.target);

          return (
            <article
              className={`carousel-slide ${
                widePhotoIds.includes(slide.id) ? "carousel-wide" : ""
              }`}
              key={slide.id}
              aria-roledescription="diapositiva"
              aria-label={`${index + 1} de ${slides.length}`}
              inert={index !== current}
            >
              <div className="carousel-copy">
                {slide.percent && (
                  <p className="carousel-percent">
                    {slide.percent}% <span>de descuento</span>
                  </p>
                )}
                {slide.eyebrow && (
                  <p className="carousel-eyebrow">{slide.eyebrow}</p>
                )}
                <h2>{slide.title}</h2>
                {slide.subtitle && <p>{slide.subtitle}</p>}
                <a
                  className="button carousel-button"
                  href={getTargetUrl(slide.target)}
                  onClick={(event) => {
                    if (filter === null) return;
                    event.preventDefault();
                    onSelectFilter(filter);
                  }}
                >
                  {slide.buttonLabel}
                </a>
              </div>
              <div
                className={`carousel-images ${
                  slide.percent ? "carousel-products" : ""
                }`}
              >
                {slide.images.map((image, imageIndex) => (
                  <img
                    src={image}
                    alt=""
                    key={imageIndex}
                    decoding="async"
                    onLoad={(event) => {
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      if (
                        !slide.percent &&
                        naturalWidth / naturalHeight >= WIDE_PHOTO_RATIO
                      ) {
                        setWidePhotoIds((ids) =>
                          ids.includes(slide.id) ? ids : [...ids, slide.id]
                        );
                      }
                    }}
                  />
                ))}
              </div>
            </article>
          );
        })}
      </div>

      {slides.length > 1 && (
        <div className="carousel-controls">
          <button
            type="button"
            onClick={() => showSlide(current - 1)}
            aria-label="Anterior"
          >
            ‹
          </button>
          <div className="carousel-dots">
            {slides.map((slide, index) => (
              <button
                type="button"
                key={slide.id}
                onClick={() => showSlide(index)}
                aria-label={`Ver ${slide.title}`}
                aria-current={index === current}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => showSlide(current + 1)}
            aria-label="Siguiente"
          >
            ›
          </button>
          <button
            type="button"
            className="carousel-pause"
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? "Reanudar" : "Pausar"}
          </button>
        </div>
      )}
    </section>
  );
}

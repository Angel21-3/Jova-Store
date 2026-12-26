"use client";

import { useEffect, useRef, useState } from "react";
import { getTargetFilter, getTargetUrl } from "../utils/banners";
import { presaleInquiryLink } from "../utils/product-inquiry";

export type CarouselSlide = {
  id: string;
  /** Small line above the title. */
  eyebrow?: string;
  title: string;
  subtitle: string | null;
  /** Uploaded photo. Without it, the slide shows productImages. */
  photo: string | null;
  productImages: string[];
  /** Shown as a badge on discount slides. */
  percent?: number;
  buttonLabel: string;
  target: string;
};

const SLIDE_DURATION = 6000;

type HomeCarouselProps = {
  slides: CarouselSlide[];
  onSelectFilter: (filter: string) => void;
};

function scrollToSlide(track: HTMLElement, index: number) {
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  track.scrollTo({
    left: index * track.clientWidth,
    behavior: reducedMotion ? "auto" : "smooth",
  });
}

export function HomeCarousel({ slides, onSelectFilter }: HomeCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [keyboardFocus, setKeyboardFocus] = useState(false);

  function showSlide(index: number) {
    const track = trackRef.current;
    if (track) scrollToSlide(track, (index + slides.length) % slides.length);
  }

  useEffect(() => {
    if (keyboardFocus || slides.length < 2) return;

    const timer = window.setTimeout(() => {
      const track = trackRef.current;
      if (track) scrollToSlide(track, (current + 1) % slides.length);
    }, SLIDE_DURATION);
    return () => window.clearTimeout(timer);
  }, [current, keyboardFocus, slides.length]);

  if (slides.length === 0) return null;

  return (
    <section
      className="home-carousel"
      aria-roledescription="carrusel"
      aria-label="Ofertas y preventas"
      // Keyboard users keep the slide they are on.
      onFocus={(event) =>
        setKeyboardFocus(event.target.matches(":focus-visible"))
      }
      onBlur={() => setKeyboardFocus(false)}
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
          const opensWhatsApp = slide.target === "whatsapp";

          return (
            <article
              className="carousel-slide"
              key={slide.id}
              aria-roledescription="diapositiva"
              aria-label={`${index + 1} de ${slides.length}`}
              inert={index !== current}
            >
              {slide.photo && (
                <img className="carousel-backdrop" src={slide.photo} alt="" />
              )}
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
                  href={
                    opensWhatsApp
                      ? presaleInquiryLink(slide.title, slide.photo)
                      : getTargetUrl(slide.target)
                  }
                  target={opensWhatsApp ? "_blank" : undefined}
                  rel={opensWhatsApp ? "noreferrer" : undefined}
                  onClick={(event) => {
                    if (filter === null) return;
                    event.preventDefault();
                    onSelectFilter(filter);
                  }}
                >
                  {slide.buttonLabel}
                </a>
              </div>
              {slide.photo ? (
                <img
                  className="carousel-photo"
                  src={slide.photo}
                  alt=""
                  decoding="async"
                />
              ) : (
                <div className="carousel-products">
                  {slide.productImages.map((image, imageIndex) => (
                    <img src={image} alt="" key={imageIndex} decoding="async" />
                  ))}
                </div>
              )}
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
        </div>
      )}
    </section>
  );
}

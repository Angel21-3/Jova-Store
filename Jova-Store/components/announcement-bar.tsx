"use client";

import { useEffect, useState } from "react";
import type { Announcement, AnnouncementIcon } from "../utils/announcements";
import { getTargetFilter, getTargetUrl } from "../utils/banners";
import { presaleInquiryLink } from "../utils/product-inquiry";

const ROTATION_DELAY = 6000;

const ICON_PATHS: Record<AnnouncementIcon, string> = {
  camion:
    "M3 7h11v10H3zM14 10h4l3 3v4h-7zM6 18a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M16 18a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  regalo:
    "M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C9 7 7 6 7 4.5S10 2 12 7M12 7c3 0 5-1 5-2.5S14 2 12 7",
  descuento:
    "M3 12V4h8l10 10-8 8zM7.5 8.5h.01",
  estrella:
    "M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3.1L6.4 20l1.2-6.2L3 9.5l6.3-.8z",
  aviso:
    "M4 10v4h4l8 5V5l-8 5zM19 9.5c1.2 1.4 1.2 3.6 0 5",
};

type AnnouncementBarProps = {
  /** Null while they load: the bar keeps its place. */
  announcements: Announcement[] | null;
  /** Opens a catalog filter without leaving the page. */
  onSelectFilter?: (filter: string) => void;
};

function AnnouncementButton({
  announcement,
  onSelectFilter,
}: {
  announcement: Announcement;
  onSelectFilter?: (filter: string) => void;
}) {
  const { target, button_label: label, text } = announcement;
  const opensWhatsApp = target === "whatsapp";
  const isLink = target.startsWith("https://");
  const opensTab = opensWhatsApp || isLink;

  return (
    <a
      className="announcement-button"
      href={
        opensWhatsApp
          ? presaleInquiryLink(text, null)
          : isLink
            ? target
            : getTargetUrl(target)
      }
      target={opensTab ? "_blank" : undefined}
      rel={opensTab ? "noreferrer" : undefined}
      onClick={(event) => {
        const filter = opensTab ? null : getTargetFilter(target);
        if (filter === null || !onSelectFilter) return;
        event.preventDefault();
        onSelectFilter(filter);
      }}
    >
      {label}
    </a>
  );
}

/** Messages at the top of the store. With several, they take turns. */
export function AnnouncementBar({
  announcements,
  onSelectFilter,
}: AnnouncementBarProps) {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const count = announcements?.length ?? 0;
  const shown = count > 0 ? current % count : 0;
  const shownAnnouncement = announcements?.[shown];
  // Changing to another message closes the text.
  const open = openId !== null && openId === shownAnnouncement?.id;

  useEffect(() => {
    if (count < 2 || paused || open) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setTimeout(
      () => setCurrent((shown + 1) % count),
      ROTATION_DELAY
    );
    return () => window.clearTimeout(timer);
  }, [count, open, paused, shown]);

  if (announcements && count === 0) return null;

  return (
    <section
      className="announcement-bar"
      aria-label="Avisos de la tienda"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpenId(null);
      }}
    >
      {count > 1 && (
        <button
          type="button"
          aria-label="Aviso anterior"
          onClick={() => setCurrent((shown + count - 1) % count)}
        >
          ‹
        </button>
      )}
      {/* All of them share one cell, so the bar never changes its height. */}
      <ul>
        {announcements?.map((announcement, index) => (
          <li key={announcement.id} className={index === shown ? "active" : ""}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={ICON_PATHS[announcement.icon]} />
            </svg>
            <p>
              <strong>{announcement.text}</strong>
              {announcement.detail && <span>{announcement.detail}</span>}
              {announcement.more_text && (
                <button
                  type="button"
                  aria-expanded={open && index === shown}
                  onClick={() => setOpenId(open ? null : announcement.id)}
                >
                  {open && index === shown ? "Ver menos" : "Ver más"}
                </button>
              )}
            </p>
            {announcement.button_label && (
              <AnnouncementButton
                announcement={announcement}
                onSelectFilter={onSelectFilter}
              />
            )}
          </li>
        ))}
      </ul>
      {count > 1 && (
        <button
          type="button"
          aria-label="Aviso siguiente"
          onClick={() => setCurrent((shown + 1) % count)}
        >
          ›
        </button>
      )}
      {open && (
        <div className="announcement-more" role="status">
          {shownAnnouncement?.more_text}
        </div>
      )}
    </section>
  );
}

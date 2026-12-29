const WHATSAPP_URL = `https://wa.me/593990343496?text=${encodeURIComponent(
  "Hola Jova Store, necesito ayuda."
)}`;

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle
        cx="12"
        cy="12"
        r="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="17.5" cy="6.5" r="1.25" fill="currentColor" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M13.5 22v-8h2.8l.4-3h-3.2V9c0-.9.3-1.5 1.6-1.5h1.7V4.8c-.3 0-1.5-.2-2.5-.2-2.5 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3Z"
        fill="currentColor"
      />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M19.5 7.4v3.2a8.4 8.4 0 0 1-4.9-1.7v6.8a5.6 5.6 0 1 1-5.6-5.6c.4 0 .8 0 1.2.1v3.3a2.5 2.5 0 1 0 1.2 2.1V2h3.2c.2 2.9 2.3 5.1 4.9 5.4Z"
        fill="currentColor"
      />
    </svg>
  );
}

const SOCIALS = [
  {
    name: "Instagram",
    url: "https://www.instagram.com/jova_store.ec?avpt=MWNpdGVwOXExeGV1cA==",
    Icon: InstagramIcon,
  },
  {
    name: "Facebook",
    url: "https://www.facebook.com/share/1A62vppnY1/",
    Icon: FacebookIcon,
  },
  {
    name: "TikTok",
    url: "https://www.tiktok.com/@jova.otaku?is_from_webapp=1&sender_device=pc",
    Icon: TikTokIcon,
  },
];

const COLUMNS = [
  {
    title: "Tienda",
    links: [
      { label: "Catálogo", href: "/#catalogo" },
      { label: "Cómo comprar", href: "/#como-comprar" },
      { label: "Mis pedidos", href: "/cuenta?seccion=ordenes" },
    ],
  },
  {
    title: "Información",
    links: [
      { label: "Envíos", href: "/terminos#envios" },
      { label: "Cambios y devoluciones", href: "/terminos#cambios" },
      { label: "Términos y condiciones", href: "/terminos" },
    ],
  },
];

/** Bottom of the pages of the store, with its links in columns. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <nav className="footer-socials" aria-label="Redes sociales">
        {SOCIALS.map(({ name, url, Icon }) => (
          <a
            key={name}
            href={url}
            target="_blank"
            rel="noreferrer"
            aria-label={`${name} de Jova Store`}
          >
            <Icon />
          </a>
        ))}
      </nav>
      <div className="footer-columns">
        <div className="footer-about">
          <img
            src="/jova-wordmark.webp"
            alt="Jova Store"
            width={498}
            height={300}
            loading="lazy"
          />
          <p>Funkos originales con envíos a todo Ecuador.</p>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <h2>{column.title}</h2>
            <ul>
              {column.links.map(({ label, href }) => (
                <li key={label}>
                  <a href={href}>{label}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="footer-help">
          <h2>¿Necesitas ayuda?</h2>
          <p>Te atendemos por WhatsApp.</p>
          <a href={WHATSAPP_URL} target="_blank" rel="noreferrer">
            Escríbenos al 099 034 3496
          </a>
        </div>
      </div>
      <p className="footer-legal">© Jova Store · Ecuador</p>
    </footer>
  );
}

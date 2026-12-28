import type { MouseEvent } from "react";

export type AccountSection =
  | "ordenes"
  | "informacion-personal"
  | "direcciones-envio"
  | "cambiar-contrasena";

export const ACCOUNT_SECTIONS: { id: AccountSection; label: string; icon: string }[] = [
  {
    id: "ordenes",
    label: "Mis pedidos",
    icon: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  },
  {
    id: "informacion-personal",
    label: "Mis datos",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  },
  {
    id: "direcciones-envio",
    label: "Dirección",
    icon: "M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  },
  {
    id: "cambiar-contrasena",
    label: "Contraseña",
    icon: "M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11M12 15v2",
  },
];

/** Links from older versions of the page can name sections that are gone. */
export function parseAccountSection(section: string | null): AccountSection {
  if (section === "seguridad-cuenta") return "cambiar-contrasena";
  return ACCOUNT_SECTIONS.find(({ id }) => id === section)?.id ?? "ordenes";
}

export function AccountSidebar({
  name,
  email,
  current,
  onNavigate,
  onLogout,
}: {
  name: string;
  email: string;
  current: AccountSection;
  onNavigate: (
    event: MouseEvent<HTMLAnchorElement>,
    section: AccountSection
  ) => void;
  onLogout: () => void;
}) {
  return (
    <aside className="account-sidebar">
      <div className="account-profile">
        <span aria-hidden="true">{(name || email).slice(0, 1).toUpperCase()}</span>
        <div>
          {name && <strong>{name}</strong>}
          <small>{email}</small>
        </div>
      </div>
      <nav aria-label="Mi cuenta">
        {ACCOUNT_SECTIONS.map(({ id, label, icon }) => (
          <a
            key={id}
            href={`?seccion=${id}`}
            aria-current={current === id ? "page" : undefined}
            onClick={(event) => onNavigate(event, id)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={icon} />
            </svg>
            {label}
          </a>
        ))}
      </nav>
      <button className="account-logout" type="button" onClick={onLogout}>
        Cerrar sesión
      </button>
    </aside>
  );
}

import { type ReactNode, useId } from "react";

const ICONS = {
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  place: "M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  order: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
};

type CheckoutSectionProps = {
  icon: keyof typeof ICONS;
  title: string;
  description?: string;
  children: ReactNode;
};

/** Titled block of the checkout form. */
export function CheckoutSection({
  icon,
  title,
  description,
  children,
}: CheckoutSectionProps) {
  const titleId = useId();

  return (
    <section className="checkout-section" aria-labelledby={titleId}>
      <header>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={ICONS[icon]} />
        </svg>
        <div>
          <h3 id={titleId}>{title}</h3>
          {description && <p>{description}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

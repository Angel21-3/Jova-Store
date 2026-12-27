import { checkPassword } from "../utils/password-strength";

const LEVELS = ["Débil", "Buena", "Fuerte"];

export function PasswordStrength({
  id,
  password,
  personalData,
}: {
  id: string;
  password: string;
  personalData: string[];
}) {
  const { requirements, easy, level } = checkPassword(password, personalData);
  const filled = password ? LEVELS.indexOf(level) + 1 : 0;

  return (
    <div className="password-strength" id={id} data-level={filled}>
      <div className="password-strength-bar" aria-hidden="true">
        {LEVELS.map((name, index) => (
          <i key={name} className={index < filled ? "filled" : ""} />
        ))}
      </div>
      {password && (
        <p role="status">
          Seguridad: <b>{level}</b>
          {easy &&
            ". Es muy fácil de adivinar: evita tu nombre, palabras comunes y números seguidos."}
        </p>
      )}
      <ul>
        {requirements.map(({ label, met }) => (
          <li key={label} className={met ? "met" : ""}>
            <span aria-hidden="true">{met ? "✓" : "○"}</span> {label}
            {met && <span className="password-met"> (listo)</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

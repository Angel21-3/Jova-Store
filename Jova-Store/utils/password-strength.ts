export const MINIMUM_PASSWORD_LENGTH = 8;

// Words that people often use, without accents. Longer words go first so that
// "contrasena" is removed before "contra".
const COMMON_WORDS = [
  "contrasena", "password", "passw", "iloveyou", "guayaquil", "barcelona",
  "bienvenido", "welcome", "princesa", "administrador", "football", "superman",
  "pokemon", "ecuador", "usuario", "secreto", "cuenca", "dragon", "naruto",
  "marvel", "batman", "emelec", "amigos", "futbol", "monkey", "master",
  "tequiero", "contra", "teamo", "admin", "clave", "funko", "store", "tienda",
  "quito", "login", "anime", "jova", "hola", "amor", "pass", "user", "test",
  "carlos", "maria", "jose", "juan", "luis", "angel", "daniel", "andres",
];
const SEQUENCES = [
  "abcdefghijklmnopqrstuvwxyz",
  "01234567890",
  "qwertyuiop",
  "asdfghjkl",
  "zxcvbnm",
];
const LETTER_SUBSTITUTES: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s",
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Removes keyboard or number sequences of three or more characters. */
function removeSequences(value: string) {
  const all = SEQUENCES.flatMap((sequence) => [
    sequence,
    [...sequence].reverse().join(""),
  ]);
  let result = "";
  let index = 0;
  while (index < value.length) {
    let length = 0;
    for (let size = 3; index + size <= value.length; size += 1) {
      const piece = value.slice(index, index + size);
      if (!all.some((sequence) => sequence.includes(piece))) break;
      length = size;
    }
    if (length === 0) result += value[index];
    index += Math.max(1, length);
  }
  return result;
}

/** What is left after removing everything that is easy to guess. */
function unpredictablePart(value: string, words: string[]) {
  const withoutWords = words.reduce(
    (rest, word) => rest.replaceAll(word, " "),
    value
  );
  return removeSequences(withoutWords)
    .replace(/(19|20)\d\d/g, "") // years
    .replace(/(.)\1{2,}/g, "") // aaa, 111
    .replace(/\s/g, "");
}

function isEasyToGuess(password: string, personalData: string[]) {
  const personalWords = personalData
    .flatMap((value) => normalize(value).split(/[^a-z0-9]+/))
    .filter((word) => word.length >= 3)
    .sort((a, b) => b.length - a.length);
  const words = [...personalWords, ...COMMON_WORDS];

  const plain = normalize(password);
  // "P4ssw0rd" is as easy as "Password".
  const substituted = plain.replace(
    /[013457@$]/g,
    (character) => LETTER_SUBSTITUTES[character]
  );
  return (
    unpredictablePart(plain, words).length < 4 ||
    unpredictablePart(substituted, words).length < 4
  );
}

/** `personalData` holds the customer's name and email. */
export function checkPassword(password: string, personalData: string[] = []) {
  const requirements = [
    {
      label: `Mínimo ${MINIMUM_PASSWORD_LENGTH} caracteres`,
      met: password.length >= MINIMUM_PASSWORD_LENGTH,
    },
    { label: "Una mayúscula", met: /\p{Lu}/u.test(password) },
    { label: "Un número", met: /\d/.test(password) },
  ];
  const complete = requirements.every(({ met }) => met);
  const easy = complete && isEasyToGuess(password, personalData);

  let level: "Débil" | "Buena" | "Fuerte" = "Débil";
  if (complete && !easy) {
    const hasSymbol = /[^\p{L}\d\s]/u.test(password);
    level =
      password.length >= 12 || (password.length >= 10 && hasSymbol)
        ? "Fuerte"
        : "Buena";
  }

  let problem: string | null = null;
  if (!complete) {
    problem =
      "La contraseña necesita mínimo 8 caracteres, una mayúscula y un número.";
  } else if (easy) {
    problem =
      "Esa contraseña es muy fácil de adivinar. No uses tu nombre, palabras comunes ni números seguidos.";
  }
  return { requirements, easy, level, problem };
}

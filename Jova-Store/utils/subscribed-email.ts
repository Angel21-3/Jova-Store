// Carries the email from the newsletter form to the sign-up form without
// putting it in the address bar.
const SUBSCRIBED_EMAIL_KEY = "jova-subscribed-email";

export function saveSubscribedEmail(email: string) {
  try {
    window.sessionStorage.setItem(SUBSCRIBED_EMAIL_KEY, email);
  } catch {
    // Without storage, the customer types the email again.
  }
}

export function readSubscribedEmail() {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(SUBSCRIBED_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

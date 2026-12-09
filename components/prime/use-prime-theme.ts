import { useState } from "react";

export function usePrimeTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("mandato-prime-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  function changeTheme(next: "light" | "dark") {
    setTheme(next);
    try {
      localStorage.setItem("mandato-prime-theme", next);
    } catch {
      /* Optional visual preference. */
    }
  }
  return { theme, changeTheme };
}

"use client";
import { useEffect } from "react";
import { GlobalCss } from "@breedhub/ui";

export default function StyleInjector() {
  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = GlobalCss;
    document.head.appendChild(style);
    return () => {
      document.head.removeChild(style);
    };
  }, []);
  return null;
}
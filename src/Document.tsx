import type { ParentProps } from "solid-js";
import { HydrationScript } from "@solidjs/web";

const BASE = import.meta.env.BASE_URL;

export default function Document(props: ParentProps) {
  return (
    <html lang="de">
      <head>
        <meta charset="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-visual"
        />
        <meta name="color-scheme" content="light dark" />
        <meta
          name="theme-color"
          content="#ffffff"
          media="(prefers-color-scheme: light)"
        />
        <meta
          name="theme-color"
          content="#000000"
          media="(prefers-color-scheme: dark)"
        />
        <meta name="format-detection" content="telephone=no" />
        <meta name="apple-mobile-web-app-title" content="Bandkante" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <script src={`${BASE}dark.js`} />
        <title>Bandkante</title>
        <meta
          name="description"
          content="Interaktive Simulationen zu Halbleitern: Kristall, pn-Übergang, Bipolartransistor und MOSFET. Läuft komplett im Browser und offline."
        />
        <link rel="manifest" href={`${BASE}manifest.webmanifest`} />
        <link rel="icon" type="image/svg+xml" href={`${BASE}favicon.svg`} />
        <link rel="apple-touch-icon" href={`${BASE}apple-touch-icon.png`} />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}

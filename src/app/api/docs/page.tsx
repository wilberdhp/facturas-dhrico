"use client";

import { useEffect } from "react";

/** Documentación interactiva (Scalar) servida desde /api/openapi.json */
export default function ApiDocsPage() {
  useEffect(() => {
    const container = document.getElementById("scalar-container");
    if (!container || container.hasChildNodes()) return;
    const el = document.createElement("script");
    el.src = "https://cdn.jsdelivr.net/npm/@scalar/api-reference";
    el.type = "module";
    el.async = true;
    document.body.appendChild(el);
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "#fff" }}>
      <div
        id="scalar-container"
        data-url="/api/openapi.json"
        // Scalar lee data-url cuando se carga como módulo y encuentra el contenedor
      />
      <noscript>Habilita JavaScript para ver la documentación de la API en /api/openapi.json</noscript>
    </div>
  );
}

import {useEffect, useRef, useState} from "react";
import {
  sincronizarFamiliasDesdeGoogle,
  sincronizarFamiliasEnGoogle,
} from "../utils/googleFamilias";

export default function GoogleSheetsSync() {
  const [error, setError] = useState<string | null>(null);
  const reintentarRef = useRef<() => void>(() => {});

  useEffect(() => {
    let cola = Promise.resolve();
    let desmontado = false;
    let operacionFallida: "desde-google" | "hacia-google" | null = null;

    function encolar(tipo: "desde-google" | "hacia-google") {
      const operacion =
        tipo === "desde-google"
          ? sincronizarFamiliasDesdeGoogle
          : sincronizarFamiliasEnGoogle;
      reintentarRef.current = () => encolar(tipo);
      cola = cola
        .then(async () => {
          await operacion();
          operacionFallida = null;
          if (!desmontado) setError(null);
        })
        .catch((cause: unknown) => {
          operacionFallida = tipo;
          if (!desmontado) setError(String(cause));
        });
    }

    function sincronizarDesdeGoogle() {
      encolar("desde-google");
    }

    function sincronizarHaciaGoogle(event: Event) {
      if (
        event instanceof CustomEvent &&
        event.detail?.origen === "google"
      ) {
        return;
      }
      encolar("hacia-google");
    }

    function alRecuperarFoco() {
      encolar(operacionFallida ?? "desde-google");
    }

    window.addEventListener("familias-actualizadas", sincronizarHaciaGoogle);
    window.addEventListener("google-sheets-configurada", sincronizarDesdeGoogle);
    window.addEventListener("focus", alRecuperarFoco);
    sincronizarDesdeGoogle();

    return () => {
      desmontado = true;
      reintentarRef.current = () => {};
      window.removeEventListener("familias-actualizadas", sincronizarHaciaGoogle);
      window.removeEventListener("google-sheets-configurada", sincronizarDesdeGoogle);
      window.removeEventListener("focus", alRecuperarFoco);
    };
  }, []);

  if (!error) return null;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 bg-red-900/40 px-5 py-2 text-sm text-red-300"
    >
      <p>No se pudo sincronizar Google Sheets: {error}</p>
      <button
        type="button"
        onClick={() => reintentarRef.current()}
        className="border border-red-300/50 px-3 py-1 text-red-100 hover:bg-red-100/10"
      >
        Reintentar
      </button>
    </div>
  );
}

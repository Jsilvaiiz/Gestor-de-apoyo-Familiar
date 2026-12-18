import { useEffect } from "react";
import {
  emitirEstadoGoogleSheets,
  describirResultadoGoogle,
  obtenerConfiguracionGoogleSheets,
  sincronizarGoogleSheets,
} from "../utils/googleSheets";

export default function GoogleSheetsSync() {
  useEffect(() => {
    let cola = Promise.resolve();
    let temporizador: number | undefined;

    const ejecutar = () => {
      cola = cola
        .then(async () => {
          if (!obtenerConfiguracionGoogleSheets()) return;
          emitirEstadoGoogleSheets(
            "sincronizando",
            "Actualizando Google Sheets…"
          );
          const resultado = await sincronizarGoogleSheets();
          emitirEstadoGoogleSheets(
            "sincronizado",
            describirResultadoGoogle(resultado)
          );
        })
        .catch((error: unknown) => {
          emitirEstadoGoogleSheets(
            "error",
            `No se pudo sincronizar Google Sheets: ${String(error)}`
          );
        });
    };

    const alActualizarFamilias = () => {
      if (temporizador !== undefined) window.clearTimeout(temporizador);
      temporizador = window.setTimeout(ejecutar, 1200);
    };
    const alVolverOnline = () => ejecutar();

    window.addEventListener("familias-actualizadas", alActualizarFamilias);
    window.addEventListener("online", alVolverOnline);
    try {
      if (obtenerConfiguracionGoogleSheets()) ejecutar();
    } catch (error) {
      emitirEstadoGoogleSheets(
        "error",
        `No se pudo leer la configuración de Google Sheets: ${String(error)}`
      );
    }

    return () => {
      window.removeEventListener("familias-actualizadas", alActualizarFamilias);
      window.removeEventListener("online", alVolverOnline);
      if (temporizador !== undefined) window.clearTimeout(temporizador);
    };
  }, []);

  return null;
}

import { useEffect } from "react";
import {
  esImportacionPlanillaLocal,
  marcarCambioLocalPlanilla,
  obtenerRutaPlanillaLocal,
  revisarCambiosPlanillaLocal,
  sincronizarPlanillaDesdeApp,
} from "../utils/planillaLocal";

export default function PlanillaLocalSync() {
  useEffect(() => {
    let cola = Promise.resolve();
    const ejecutar = (accion: () => Promise<void>) => {
      cola = cola.then(accion).catch((error: unknown) => {
        window.dispatchEvent(
          new CustomEvent("planilla-local-estado", {
            detail: {
              estado: "error",
              mensaje: `Error de sincronización local: ${String(error)}`,
            },
          })
        );
      });
    };
    const alActualizarFamilias = () => {
      if (esImportacionPlanillaLocal() || !obtenerRutaPlanillaLocal()) return;
      marcarCambioLocalPlanilla();
      ejecutar(sincronizarPlanillaDesdeApp);
    };
    const revisar = () => ejecutar(revisarCambiosPlanillaLocal);

    window.addEventListener("familias-actualizadas", alActualizarFamilias);
    window.addEventListener("online", revisar);
    const temporizador = window.setInterval(revisar, 15000);
    revisar();

    return () => {
      window.removeEventListener("familias-actualizadas", alActualizarFamilias);
      window.removeEventListener("online", revisar);
      window.clearInterval(temporizador);
    };
  }, []);

  return null;
}

import { useEffect, useRef, useState } from "react";
import { sincronizarFamiliasExcel } from "../utils/familiasExcel";

function archivoBloqueado(error: unknown): boolean {
  return /os error 32|sharing violation|being used by another process|utilizado por otro proceso|en uso/i.test(
    String(error)
  );
}

export default function FamiliasExcelSync() {
  const [error, setError] = useState<{
    mensaje: string;
    bloqueado: boolean;
  } | null>(null);
  const reintentarRef = useRef<() => void>(() => {});

  useEffect(() => {
    let cola = Promise.resolve();
    let desmontado = false;
    let archivoEnUso = false;

    function sincronizar() {
      cola = cola
        .then(async () => {
          await sincronizarFamiliasExcel();
          archivoEnUso = false;
          if (!desmontado) {
            setError(null);
          }
        })
        .catch((cause: unknown) => {
          archivoEnUso = archivoBloqueado(cause);
          if (!desmontado) {
            setError({
              mensaje: String(cause),
              bloqueado: archivoEnUso,
            });
          }
        });
    }

    function alRecuperarFoco() {
      if (archivoEnUso) sincronizar();
    }

    reintentarRef.current = sincronizar;
    window.addEventListener("familias-actualizadas", sincronizar);
    window.addEventListener("planilla-local-conectada", sincronizar);
    window.addEventListener("focus", alRecuperarFoco);
    sincronizar();

    return () => {
      desmontado = true;
      reintentarRef.current = () => {};
      window.removeEventListener("familias-actualizadas", sincronizar);
      window.removeEventListener("planilla-local-conectada", sincronizar);
      window.removeEventListener("focus", alRecuperarFoco);
    };
  }, []);

  if (!error) {
    return null;
  }

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 bg-red-900/40 px-5 py-2 text-sm text-red-300"
    >
      <p>
        {error.bloqueado
          ? "familias.xlsx está abierto o en uso por otra aplicación. Los datos siguen guardados en la app; cierra el archivo y vuelve aquí para reintentar."
          : `No se pudo actualizar familias.xlsx: ${error.mensaje}`}
      </p>
      {error.bloqueado && (
        <button
          type="button"
          onClick={() => reintentarRef.current()}
          className="border border-red-300/50 px-3 py-1 text-red-100 hover:bg-red-100/10"
        >
          Reintentar
        </button>
      )}
    </div>
  );
}

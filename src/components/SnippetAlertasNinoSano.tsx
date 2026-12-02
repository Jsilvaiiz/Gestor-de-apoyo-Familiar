import { useEffect, useMemo, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { leerFamilias, type Familia } from "../utils/familias";
import {
  calcularAlertaNinoSano,
  type AlertaNinoSano,
} from "../utils/rutaRegular";

interface SnippetAlertasNinoSanoProps {
  onSeleccionarFamilia: (familiaId: string) => void;
}

function estiloNivel(alerta: AlertaNinoSano) {
  switch (alerta.nivel) {
    case "prioridad":
      return {
        nombre: "Urgente",
        principal: "!text-red-300",
        detalle: "text-red-400",
        hover: "hover:!bg-red-950/50",
      };
    case "roja":
      return {
        nombre: "Alerta roja",
        principal: "!text-red-300",
        detalle: "text-red-400",
        hover: "hover:!bg-red-950/50",
      };
    case "amarilla":
      return {
        nombre: "Atención amarilla",
        principal: "!text-yellow-200",
        detalle: "text-yellow-300",
        hover: "hover:!bg-yellow-950/30",
      };
    default:
      return {
        nombre: alerta.fechaInicio ? "Plazo abierto" : "Falta fecha de inicio",
        principal: "!text-zinc-200",
        detalle: "text-zinc-400",
        hover: "hover:!bg-zinc-800",
      };
  }
}

export default function SnippetAlertasNinoSano({
  onSeleccionarFamilia,
}: SnippetAlertasNinoSanoProps) {
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [error, setError] = useState("");
  const [abiertas, setAbiertas] = useState(false);
  const [fechaActual, setFechaActual] = useState(() => new Date());
  const contenedorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;

    async function cargarFamilias() {
      try {
        const datos = await leerFamilias();
        if (mounted) {
          setFamilias(datos.filter((familia) => familia.archivada !== true));
          setError("");
        }
      } catch (errorCarga) {
        if (mounted) {
          setError(
            `No se pudieron cargar las alertas de Niño sano: ${String(errorCarga)}`
          );
        }
      }
    }

    function cerrarAlHacerClicFuera(event: MouseEvent) {
      if (
        contenedorRef.current &&
        !contenedorRef.current.contains(event.target as Node)
      ) {
        setAbiertas(false);
      }
    }

    const actualizar = () => void cargarFamilias();
    void cargarFamilias();
    const temporizador = window.setInterval(
      () => setFechaActual(new Date()),
      60_000
    );
    window.addEventListener("familias-actualizadas", actualizar);
    document.addEventListener("mousedown", cerrarAlHacerClicFuera);

    return () => {
      mounted = false;
      window.clearInterval(temporizador);
      window.removeEventListener("familias-actualizadas", actualizar);
      document.removeEventListener("mousedown", cerrarAlHacerClicFuera);
    };
  }, []);

  const alertas = useMemo(
    () =>
      familias
        .map((familia) => calcularAlertaNinoSano(familia, fechaActual))
        .filter((alerta): alerta is AlertaNinoSano => alerta !== null)
        .sort(
          (a, b) =>
            (a.diasRestantes ?? Number.MAX_SAFE_INTEGER) -
            (b.diasRestantes ?? Number.MAX_SAFE_INTEGER)
        ),
    [familias, fechaActual]
  );

  return (
    <div className="relative shrink-0" ref={contenedorRef}>
      <button
        type="button"
        aria-label={`Alertas de Niño sano: ${alertas.length} pendientes`}
        aria-expanded={abiertas}
        aria-haspopup="dialog"
        title="Acreditación de Niño sano"
        onClick={() => setAbiertas((actual) => !actual)}
        className="alertas-trigger relative flex items-center gap-1.5 rounded-md !border-0 !bg-red-900 px-2 py-1.5 text-xs font-semibold !text-white !shadow-none transition hover:!bg-red-600"
      >
        <Heart size={16} aria-hidden="true" />
        <span className="alertas-trigger-count min-w-5 rounded-full bg-red-950 px-1.5 py-0.5 text-center text-[10px]">
          {alertas.length}
        </span>
      </button>

      {abiertas && (
        <div
          role="dialog"
          aria-label="Alertas de acreditación de Niño sano"
          className="absolute left-0 top-full z-[60] mt-2 w-72 max-w-[85vw] rounded-lg border border-zinc-700 bg-neutral-900 p-2 text-white shadow-xl"
        >
          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            Acreditación Niño sano · pendientes
          </p>
          {error ? (
            <p role="alert" className="px-2 py-1 text-xs text-red-300">
              {error}
            </p>
          ) : alertas.length === 0 ? (
            <p className="px-2 py-1 text-xs text-zinc-400">
              No hay acreditaciones pendientes.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto">
              {alertas.map((alerta) => {
                const nivel = estiloNivel(alerta);
                return (
                  <button
                    key={alerta.familia.id}
                    type="button"
                    onClick={() => {
                      onSeleccionarFamilia(alerta.familia.id);
                      setAbiertas(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded !border-0 !bg-transparent px-2 py-1.5 text-left !text-xs !font-normal !shadow-none ${nivel.principal} ${nivel.hover}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">
                        {alerta.familia.nombre}
                      </span>
                      <span className={`block truncate text-[10px] ${nivel.detalle}`}>
                        Acreditación Niño sano · {nivel.nombre}
                      </span>
                    </span>
                    <span className={`shrink-0 text-[10px] ${nivel.detalle}`}>
                      {alerta.fechaLimite
                        ? `Límite ${alerta.fechaLimite.toLocaleDateString(
                            "es-CL",
                            {
                              weekday: "short",
                              day: "numeric",
                              month: "short",
                            }
                          )}`
                        : "Sin fecha"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

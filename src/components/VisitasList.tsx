import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, Clock3, Tag } from "lucide-react";
import { leerEtiquetas, type Etiqueta } from "../utils/etiquetas";
import {
  leerRecordatoriosCalendario,
  type RecordatorioCalendario,
} from "../utils/recordatoriosCalendario";
import {
  leerFamilias,
  obtenerEstadoAcreditacionNinoSano,
} from "../utils/familias";
import {
  calcularSesionesRutaRegular,
  calcularAlertaNinoSano,
  obtenerClaveSesion,
  type NivelAlertaNinoSano,
  type SesionProgramada,
} from "../utils/rutaRegular";

interface VisitasListProps {
  onSeleccionarSesion: (sesion: SesionProgramada) => void;
  familiasSeleccionadas: string[] | null;
  compact?: boolean;
}

interface DatosVisitas {
  sesiones: SesionProgramada[];
  etiquetas: Etiqueta[];
  recordatoriosCalendario: RecordatorioCalendario[];
}

const NOMBRE_ETAPA: Record<SesionProgramada["etapa"], string> = {
  1: "Etapa I",
  2: "Etapa II",
  3: "Etapa III",
  4: "Etapa IV",
};

const COLOR_ETAPA: Record<
  SesionProgramada["etapa"],
  { borde: string; marca: string }
> = {
  1: { borde: "border-violet-400/50", marca: "bg-violet-400/60" },
  2: { borde: "border-amber-400/50", marca: "bg-amber-400/60" },
  3: { borde: "border-sky-400/50", marca: "bg-sky-400/60" },
  4: { borde: "border-purple-400/50", marca: "bg-purple-400/60" },
};

const COLOR_URGENCIA_ACREDITACION: Record<NivelAlertaNinoSano, string> = {
  normal: "text-zinc-300",
  amarilla: "text-yellow-300",
  roja: "text-red-400 font-bold",
  prioridad: "text-red-400 font-bold",
};

function colorAcreditacion(familia: SesionProgramada["familia"]): string {
  const estado = obtenerEstadoAcreditacionNinoSano(familia);
  if (estado === "Realizada") return "text-emerald-300";
  if (estado === null) return "";
  const nivel = calcularAlertaNinoSano(familia)?.nivel ?? "normal";
  return COLOR_URGENCIA_ACREDITACION[nivel];
}

function fechaClave(fecha: Date): string {
  const año = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${año}-${mes}-${dia}`;
}

function inicioDelDia(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

function fechaFormato(fecha: Date): string {
  return fecha.toLocaleDateString("es-CL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function VisitasList({
  onSeleccionarSesion,
  familiasSeleccionadas,
  compact = false,
}: VisitasListProps) {
  const [datos, setDatos] = useState<DatosVisitas>({
    sesiones: [],
    etiquetas: [],
    recordatoriosCalendario: [],
  });
  const [error, setError] = useState("");

  const cargarDatos = useCallback(async () => {
    try {
      const [familias, etiquetas, recordatoriosCalendario] = await Promise.all([
        leerFamilias(),
        leerEtiquetas(),
        leerRecordatoriosCalendario(),
      ]);
      const hoy = inicioDelDia(new Date());
      const sesiones = [...calcularSesionesRutaRegular(familias).values()]
        .flat()
        .filter((sesion) => !sesion.realizada && sesion.fecha >= hoy)
        .sort(
          (a, b) =>
            a.fecha.getTime() - b.fecha.getTime() ||
            a.familia.nombre.localeCompare(b.familia.nombre, "es")
        );

      setDatos({ sesiones, etiquetas, recordatoriosCalendario });
      setError("");
    } catch (cause) {
      setError(`No se pudieron cargar las próximas visitas: ${String(cause)}`);
    }
  }, []);

  useEffect(() => {
    void cargarDatos();
    window.addEventListener("familias-actualizadas", cargarDatos);
    window.addEventListener("recordatorios-calendario-actualizados", cargarDatos);
    window.addEventListener("etiquetas-actualizadas", cargarDatos);

    return () => {
      window.removeEventListener("familias-actualizadas", cargarDatos);
      window.removeEventListener(
        "recordatorios-calendario-actualizados",
        cargarDatos
      );
      window.removeEventListener("etiquetas-actualizadas", cargarDatos);
    };
  }, [cargarDatos]);

  const sesionesFiltradas = useMemo(
    () =>
      familiasSeleccionadas === null
        ? datos.sesiones
        : datos.sesiones.filter((sesion) =>
            familiasSeleccionadas.includes(sesion.familia.id)
          ),
    [datos.sesiones, familiasSeleccionadas]
  );

  const sesionesPorFecha = useMemo(() => {
    const grupos = new Map<string, SesionProgramada[]>();
    for (const sesion of sesionesFiltradas) {
      const clave = fechaClave(sesion.fecha);
      const sesiones = grupos.get(clave) ?? [];
      sesiones.push(sesion);
      grupos.set(clave, sesiones);
    }
    return [...grupos.entries()];
  }, [sesionesFiltradas]);

  function nombresEtiquetas(familia: SesionProgramada["familia"]): Etiqueta[] {
    return (familia.etiquetas ?? []).map((valor) => {
      const encontrada = datos.etiquetas.find(
        (etiqueta) =>
          etiqueta.id === valor ||
          etiqueta.nombre.toLocaleLowerCase() === valor.toLocaleLowerCase()
      );
      return encontrada ?? { id: valor, nombre: valor, color: "#71717a", activa: true };
    });
  }

  function recordatoriosDeSesion(
    sesion: SesionProgramada
  ): RecordatorioCalendario[] {
    const clave = fechaClave(sesion.fecha);
    return datos.recordatoriosCalendario.filter(
      (recordatorio) =>
        recordatorio.fecha === clave &&
        (!recordatorio.familiaId ||
          recordatorio.familiaId === sesion.familia.id)
    );
  }

  if (compact) {
    return (
      <section className="visitas-sidebar-scrollbar min-h-0 flex-1 overflow-y-auto bg-neutral-900 text-white">
        {error && (
          <p
            role="alert"
            aria-label={error}
            className="sidebar-visit-error mb-3 bg-red-900/40 p-2 text-xs text-red-300"
          >
            <AlertCircle
              className="sidebar-visit-error-icon"
              size={18}
              aria-hidden="true"
            />
            <span className="sidebar-label">{error}</span>
          </p>
        )}

        {!error && sesionesFiltradas.length === 0 && (
          <p className="sidebar-visit-empty p-3 text-xs text-zinc-300">
            <CalendarDays className="sidebar-visit-icon" size={18} aria-hidden="true" />
            <span className="sidebar-label">No hay visitas futuras pendientes.</span>
          </p>
        )}

        <div className="space-y-3">
          {sesionesPorFecha.map(([clave, sesiones]) => (
            <section key={clave} aria-label={fechaFormato(sesiones[0].fecha)}>
              <h4 className="sidebar-label mb-1 px-2 text-xs font-semibold capitalize text-zinc-400">
                {fechaFormato(sesiones[0].fecha)}
              </h4>
              <ul>
                {sesiones.map((sesion) => {
                  const estadoAcreditacion = obtenerEstadoAcreditacionNinoSano(
                    sesion.familia
                  );
                  const claseAcreditacion = colorAcreditacion(sesion.familia);
                  const detalles = [
                    sesion.esAPS &&
                      `Sesión ${sesion.numeroSesion} · ${NOMBRE_ETAPA[sesion.etapa]}`,
                    sesion.esASL && `Visita ASL · Mes ${sesion.numeroMesASL}`,
                  ].filter(Boolean);

                  return (
                    <li
                      key={obtenerClaveSesion(sesion)}
                      className="border-b border-zinc-700"
                    >
                      <button
                        type="button"
                        onClick={() => onSeleccionarSesion(sesion)}
                        aria-label={`${sesion.familia.nombre} · ${fechaFormato(sesion.fecha)} · ${detalles.join(" · ")}`}
                        title={`${sesion.familia.nombre} · ${fechaFormato(sesion.fecha)}`}
                        className="sidebar-visit-option group !flex !w-full !flex-col !items-start !gap-1 !border-0 !bg-transparent !p-2 !text-left !shadow-none"
                      >
                        <CalendarDays className="sidebar-visit-icon" size={18} aria-hidden="true" />
                        <span className="sidebar-label flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={`h-4 w-0.5 ${COLOR_ETAPA[sesion.etapa].marca}`}
                          />
                          <span className="text-sm font-medium text-white group-hover:text-sky-300 group-focus-visible:text-sky-300">
                            {sesion.familia.nombre}
                          </span>
                        </span>
                        {estadoAcreditacion && (
                          <span
                            className={`sidebar-label text-xs ${claseAcreditacion}`}
                          >
                            Acreditación Niño sano: {estadoAcreditacion.toLowerCase()}
                          </span>
                        )}
                        <span className="sidebar-label text-xs text-zinc-400">
                          {detalles.join(" · ")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="h-full overflow-y-auto bg-zinc-800 p-4 text-white sm:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex items-center gap-3">
          <CalendarDays size={22} aria-hidden="true" />
          <div>
            <h1 className="text-xl text-left! font-semibold">Próximas visitas</h1>
            <p className="text-sm text-zinc-400">
              Ordenadas por fecha; no se muestran las sesiones realizadas.
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="mb-4 bg-red-900/40 p-3 text-sm text-red-300">
            {error}
          </p>
        )}

        {!error && sesionesFiltradas.length === 0 && (
          <p className="bg-zinc-900 p-4 text-sm text-zinc-300">
            No hay visitas futuras pendientes.
          </p>
        )}

        <div className="space-y-5">
          {sesionesPorFecha.map(([clave, sesiones]) => (
            <section key={clave} aria-label={fechaFormato(sesiones[0].fecha)}>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold capitalize text-zinc-300">
                <Clock3 size={15} aria-hidden="true" />
                {fechaFormato(sesiones[0].fecha)}
              </h2>
              <div className="divide-y divide-zinc-700 bg-zinc-900">
                {sesiones.map((sesion) => {
                  const etiquetasFamilia = nombresEtiquetas(sesion.familia);
                  const recordatorios = recordatoriosDeSesion(sesion);
                  const estadoAcreditacion = obtenerEstadoAcreditacionNinoSano(
                    sesion.familia
                  );
                  const claseAcreditacion = colorAcreditacion(sesion.familia);
                  const observaciones = [...(sesion.familia.observaciones ?? [])]
                    .sort(
                      (a, b) =>
                        new Date(b.fechaCreacion).getTime() -
                        new Date(a.fechaCreacion).getTime()
                    );

                  return (
                    <article
                      key={obtenerClaveSesion(sesion)}
                      className={`space-y-4 border-l-2 p-4 pl-5 ${COLOR_ETAPA[sesion.etapa].borde}`}
                    >
                      {/*Datos de identificación y contacto de la familia. */}
                      <section aria-label="Información de la familia">
                        <button
                          type="button"
                          onClick={() => onSeleccionarSesion(sesion)}
                          className="!border-0 !bg-transparent !p-0 !text-left !shadow-none hover:underline"
                        >
                          <span className="block text-base font-semibold text-white">
                            {sesion.familia.nombre}
                          </span>
                        </button>
                        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="inline text-zinc-500">Representante: </dt>
                            <dd className="inline text-zinc-300">
                              {sesion.familia.representante || "Sin representante"}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline text-zinc-500">Teléfono: </dt>
                            <dd className="inline text-zinc-300">
                              {sesion.familia.telefono || "Sin teléfono"}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline text-zinc-500">Dirección: </dt>
                            <dd className="inline text-zinc-300">
                              {sesion.familia.direccion || "Sin dirección"}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline text-zinc-500">Fecha de ingreso: </dt>
                            <dd className="inline text-zinc-300">
                              {sesion.familia.fechaInicio
                                ? fechaFormato(new Date(`${sesion.familia.fechaInicio}T00:00:00`))
                                : "Sin fecha"}
                            </dd>
                          </div>
                          {estadoAcreditacion && (
                            <div>
                              <dt className={`inline ${claseAcreditacion}`}>
                                Acreditación Niño sano:{" "}
                              </dt>
                              <dd
                                className={`inline ${claseAcreditacion}`}
                              >
                                {estadoAcreditacion}
                              </dd>
                            </div>
                          )}
                        </dl>
                      </section>

                      {/* Sección editable: información programada de esta visita. */}
                      <section
                        aria-label="Detalles de la visita"
                        className="border-l-2 border-zinc-700 pl-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          {sesion.esAPS && (
                            <span className="bg-blue-700 px-2 py-0.5 text-xs font-semibold text-white">
                              APS
                            </span>
                          )}
                          {sesion.esASL && (
                            <span className="bg-purple-700 px-2 py-0.5 text-xs font-semibold text-white">
                              ASL
                            </span>
                          )}
                          <h3 className="text-sm font-semibold text-zinc-200">
                            {sesion.esAPS
                              ? `Sesión ${sesion.numeroSesion} · ${NOMBRE_ETAPA[sesion.etapa]} · Mes ${sesion.numeroMes}`
                              : `Visita ASL · Mes ${sesion.numeroMesASL}`}
                            {sesion.esAPS &&
                              sesion.esASL &&
                              ` · ASL Mes ${sesion.numeroMesASL}`}
                          </h3>
                        </div>
                      </section>

                      {/* Sección: etiquetas de familia y recordatorios de la fecha. */}
                      <section
                        aria-label="Etiquetas de familia y recordatorios"
                        className="min-w-0 space-y-2"
                      >
                        {etiquetasFamilia.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {etiquetasFamilia.map((etiqueta) => (
                              <span
                                key={etiqueta.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs"
                                style={{
                                  backgroundColor: etiqueta.color,
                                  color: "#18181b",
                                }}
                              >
                                <Tag size={11} aria-hidden="true" />
                                {etiqueta.nombre}
                              </span>
                            ))}
                          </div>
                        )}
                        {recordatorios.length > 0 && (
                          <ul className="space-y-1 text-sm text-zinc-300">
                            {recordatorios.map((recordatorio) => (
                              <li key={recordatorio.id}>
                                <span className="font-medium">
                                  {recordatorio.titulo}:
                                </span>{" "}
                                {recordatorio.comentario}
                              </li>
                            ))}
                          </ul>
                        )}
                        {observaciones.length > 0 && (
                          <ul className="space-y-1 text-sm text-zinc-400">
                            {observaciones.map((observacion) => (
                              <li key={observacion.id}>
                                <span className="font-medium">Nota familiar:</span>{" "}
                                {observacion.texto}
                              </li>
                            ))}
                          </ul>
                        )}
                        {etiquetasFamilia.length === 0 &&
                          recordatorios.length === 0 &&
                          observaciones.length === 0 && (
                            <span className="text-xs text-zinc-500">
                              Sin etiquetas ni recordatorios para esta visita.
                            </span>
                          )}
                      </section>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}

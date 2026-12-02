import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  TicketCheck,
  X,
} from "lucide-react";
import {
  editarObservacionFamilia,
  agregarObservacionVisitaFamilia,
  editarFamilia,
  editarObservacionVisitaFamilia,
  leerFamilias,
  type Familia,
  type Observacion,
} from "../utils/familias";
import { leerEtiquetas, type Etiqueta } from "../utils/etiquetas";
import {
  calcularAlertaNinoSano,
  calcularSesionesRutaRegular,
  obtenerClaveSesion,
  type SesionProgramada,
} from "../utils/rutaRegular";

interface FamiliaDetalleProps {
  familiaId: string;
  onVolver: () => void;
}

interface BorradorComentario {
  claveSesion: string;
  observacionId: string | null;
  texto: string;
}

interface BorradorObservacionFamilia {
  observacionId: string;
  texto: string;
}

const NOMBRE_ETAPA: Record<SesionProgramada["etapa"], string> = {
  1: "Etapa I",
  2: "Etapa II",
  3: "Etapa III",
  4: "Etapa IV",
};

const COLOR_ETAPA_BORDE: Record<SesionProgramada["etapa"], string> = {
  1: "border-violet-400/50",
  2: "border-amber-400/50",
  3: "border-sky-400/50",
  4: "border-purple-400/50",
};

function formatearFecha(fecha: Date): string {
  return fecha.toLocaleDateString("es-CL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatearFechaClave(fecha: string): string {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const fechaLocal = new Date(anio, mes - 1, dia);
  return Number.isNaN(fechaLocal.getTime())
    ? fecha
    : formatearFecha(fechaLocal);
}

function formatearFechaObservacion(fecha: string): string {
  const fechaCreacion = new Date(fecha);
  if (Number.isNaN(fechaCreacion.getTime())) return fecha;
  return fechaCreacion.toLocaleString("es-CL", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function comentariosDeVisita(
  familia: Familia,
  sesion: SesionProgramada
): Observacion[] {
  const comentarios =
    familia.comentariosVisita?.[obtenerClaveSesion(sesion)] ?? [];
  return [...comentarios].sort(
    (a, b) =>
      new Date(a.fechaCreacion).getTime() -
      new Date(b.fechaCreacion).getTime()
  );
}

function estadoDeSesion(sesion: SesionProgramada): string {
  const estados = [];
  if (sesion.esAPS) {
    estados.push(`APS ${sesion.realizadaAPS ? "realizada" : "pendiente"}`);
  }
  if (sesion.esASL) {
    estados.push(`ASL ${sesion.realizadaASL ? "realizada" : "pendiente"}`);
  }
  return estados.join(" · ");
}

function fechasOriginales(sesion: SesionProgramada): string[] {
  const originales: string[] = [];
  if (sesion.esAPS) originales.push(`APS: ${formatearFecha(sesion.fechaOriginal)}`);
  if (sesion.esASL && sesion.fechaOriginalASL) {
    originales.push(`ASL: ${formatearFecha(sesion.fechaOriginalASL)}`);
  }
  return originales;
}

export default function FamiliaDetalle({
  familiaId,
  onVolver,
}: FamiliaDetalleProps) {
  const [familia, setFamilia] = useState<Familia | null>(null);
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [borrador, setBorrador] = useState<BorradorComentario | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorComentario, setErrorComentario] = useState("");
  const [borradorObservacionFamilia, setBorradorObservacionFamilia] =
    useState<BorradorObservacionFamilia | null>(null);
  const [guardandoObservacionFamilia, setGuardandoObservacionFamilia] =
    useState(false);
  const [errorObservacionFamilia, setErrorObservacionFamilia] = useState("");
  const [modoEdicionObservaciones, setModoEdicionObservaciones] =
    useState(false);
  const [guardandoAcreditacion, setGuardandoAcreditacion] = useState(false);
  const [errorAcreditacion, setErrorAcreditacion] = useState("");
  const [pestañaVisitas, setPestañaVisitas] = useState<
    "pendientes" | "realizadas"
  >("pendientes");

  const cargarDatos = useCallback(
    async (mostrarCarga = true) => {
      if (mostrarCarga) setCargando(true);
      try {
        const [familias, catalogoEtiquetas] = await Promise.all([
          leerFamilias(),
          leerEtiquetas(),
        ]);
        const encontrada = familias.find((item) => item.id === familiaId);
        if (!encontrada) {
          throw new Error("No se encontró la familia solicitada");
        }
        setFamilia(encontrada);
        setEtiquetas(catalogoEtiquetas);
        setError("");
      } catch (cause) {
        setError(`No se pudo cargar la ficha familiar: ${String(cause)}`);
      } finally {
        if (mostrarCarga) setCargando(false);
      }
    },
    [familiaId]
  );

  useEffect(() => {
    void cargarDatos();
    const actualizar = () => void cargarDatos(false);
    window.addEventListener("familias-actualizadas", actualizar);
    window.addEventListener("etiquetas-actualizadas", actualizar);
    return () => {
      window.removeEventListener("familias-actualizadas", actualizar);
      window.removeEventListener("etiquetas-actualizadas", actualizar);
    };
  }, [cargarDatos]);

  const visitas = useMemo(() => {
    if (!familia) return [];
    const familiaParaCalculo = { ...familia, archivada: false };
    return [...calcularSesionesRutaRegular([familiaParaCalculo]).values()]
      .flat()
      .sort(
        (a, b) =>
          a.fecha.getTime() - b.fecha.getTime() ||
          a.numeroSesion - b.numeroSesion
      );
  }, [familia]);
  const visitasPendientes = visitas.filter((sesion) => !sesion.realizada);
  const visitasRealizadas = visitas.filter((sesion) => sesion.realizada);
  const visitasVisibles =
    pestañaVisitas === "pendientes" ? visitasPendientes : visitasRealizadas;

  const nombresEtiquetas = (familia?.etiquetas ?? []).map((valor) => {
    const etiqueta = etiquetas.find(
      (item) =>
        item.id === valor ||
        item.nombre.toLowerCase() === valor.toLowerCase()
    );
    return etiqueta?.nombre ?? valor;
  });

  function iniciarComentario(
    sesion: SesionProgramada,
    observacion?: Observacion
  ) {
    setErrorComentario("");
    setBorrador({
      claveSesion: obtenerClaveSesion(sesion),
      observacionId: observacion?.id ?? null,
      texto: observacion?.texto ?? "",
    });
  }

  async function guardarObservacionFamiliar() {
    if (!familia || !borradorObservacionFamilia || guardandoObservacionFamilia) {
      return;
    }
    if (!borradorObservacionFamilia.texto.trim()) {
      setErrorObservacionFamilia("La observación no puede quedar vacía.");
      return;
    }

    setGuardandoObservacionFamilia(true);
    setErrorObservacionFamilia("");
    try {
      const familiaActualizada = await editarObservacionFamilia(
        familia.id,
        borradorObservacionFamilia.observacionId,
        borradorObservacionFamilia.texto
      );
      setFamilia(familiaActualizada);
      setBorradorObservacionFamilia(null);
    } catch (cause) {
      setErrorObservacionFamilia(
        `No se pudo actualizar la observación: ${String(cause)}`
      );
    } finally {
      setGuardandoObservacionFamilia(false);
    }
  }

  async function guardarComentario() {
    if (!familia || !borrador || guardando) return;
    if (!borrador.texto.trim()) {
      setErrorComentario("El comentario no puede quedar vacío.");
      return;
    }

    setGuardando(true);
    setErrorComentario("");
    try {
      const familiaActualizada = borrador.observacionId
        ? await editarObservacionVisitaFamilia(
            familia.id,
            borrador.claveSesion,
            borrador.observacionId,
            borrador.texto
          )
        : await agregarObservacionVisitaFamilia(
            familia.id,
            borrador.claveSesion,
            borrador.texto
          );
      setFamilia(familiaActualizada);
      setBorrador(null);
    } catch (cause) {
      setErrorComentario(`No se pudo guardar el comentario: ${String(cause)}`);
    } finally {
      setGuardando(false);
    }
  }

  async function actualizarAcreditacion(listo: boolean) {
    if (!familia || guardandoAcreditacion) return;

    setGuardandoAcreditacion(true);
    setErrorAcreditacion("");
    try {
      const familias = await leerFamilias();
      const actual = familias.find((item) => item.id === familia.id);
      if (!actual) throw new Error("La familia ya no existe.");
      if (!actual.ninoSano) {
        throw new Error("La familia ya no tiene Niño sano habilitado.");
      }

      const familiaActualizada = {
        ...actual,
        ninoSanoAcreditado: listo,
      };
      await editarFamilia(familiaActualizada);
      setFamilia(familiaActualizada);
    } catch (cause) {
      setErrorAcreditacion(
        `No se pudo actualizar la acreditación: ${String(cause)}`
      );
    } finally {
      setGuardandoAcreditacion(false);
    }
  }

  if (cargando && !familia) {
    return <p className="p-6 text-sm text-zinc-400">Cargando ficha familiar…</p>;
  }

  if (!familia) {
    return (
      <section className="mx-auto max-w-5xl p-6">
        <button
          type="button"
          onClick={onVolver}
          className="mb-6 inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-white"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Volver a familias
        </button>
        <p role="alert" className="border-l-2 border-red-500 pl-3 text-sm text-red-300">
          {error || "No se pudo encontrar la familia."}
        </p>
      </section>
    );
  }

  const alertaAcreditacion = calcularAlertaNinoSano(familia);
  const colorEstadoTicket = familia.ninoSanoAcreditado
    ? "text-emerald-300"
    : alertaAcreditacion?.nivel === "prioridad" ||
        alertaAcreditacion?.nivel === "roja"
      ? "text-red-300"
      : alertaAcreditacion?.nivel === "amarilla"
        ? "text-yellow-300"
        : "text-zinc-400";

  return (
    <article className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
      <button
        type="button"
        onClick={onVolver}
        className="mb-6 inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-white"
      >
        <ArrowLeft size={17} aria-hidden="true" />
        Volver a familias
      </button>

      <header className="border-b border-zinc-700 pb-5">
        <p className="mb-1 text-sm text-zinc-400">
          Ficha familiar · N.º {familia.numeroFamilia}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-zinc-50">{familia.nombre}</h1>
          <span
            className={
              familia.archivada
                ? "text-sm text-zinc-400"
                : "text-sm text-emerald-300"
            }
          >
            {familia.archivada ? "Archivada" : "Activa"}
          </span>
        </div>
      </header>

      {error && (
        <p role="alert" className="mt-4 border-l-2 border-red-500 pl-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <section aria-labelledby="datos-familia" className="border-b border-zinc-700 py-6">
        <h2 id="datos-familia" className="mb-4 border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold tracking-wide text-white">
          Información
        </h2>
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wide text-zinc-500">Representante</dt>
            <dd className="mt-1 text-sm text-zinc-200">{familia.representante || "Sin información"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-zinc-500">Teléfono</dt>
            <dd className="mt-1 text-sm text-zinc-200">{familia.telefono || "Sin información"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-zinc-500">Dirección</dt>
            <dd className="mt-1 text-sm text-zinc-200">{familia.direccion || "Sin información"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-zinc-500">Niño sano</dt>
            <dd className={familia.ninoSano ? "mt-1 text-sm text-emerald-300" : "mt-1 text-sm text-red-300"}>
              {familia.ninoSano ? "Sí" : "No"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-zinc-500">Fecha de ingreso</dt>
            <dd className="mt-1 text-sm text-zinc-200">
              {familia.fechaInicio ? formatearFechaClave(familia.fechaInicio) : "Sin información"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-zinc-500">Primer mes ASL</dt>
            <dd className="mt-1 text-sm text-zinc-200">
              Mes {familia.primerMesASL ?? 5}
            </dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs uppercase tracking-wide text-zinc-500">Etiquetas</dt>
            <dd className="mt-1 text-sm text-zinc-200">
              {nombresEtiquetas.length > 0
                ? nombresEtiquetas.join(" · ")
                : "Sin etiquetas"}
            </dd>
          </div>
        </dl>
        {familia.ninoSano && (
          <div
            aria-label="Ticket de seguimiento de acreditación Niño sano"
            className="mt-5 flex items-center justify-between gap-4 border border-dashed bg-neutral-900/40 px-4 py-3"
            style={{ borderColor: "var(--accent-button)" }}
          >
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                Ticket de seguimiento
              </p>
              <h3 className="mt-1 text-lg font-bold text-zinc-100">
                Acreditación Niño sano
              </h3>
              <p className={`mt-1 text-sm ${colorEstadoTicket}`}>
                {familia.ninoSanoAcreditado
                  ? "Listo"
                  : alertaAcreditacion?.nivel === "prioridad"
                    ? "Urgente"
                    : alertaAcreditacion?.nivel === "roja"
                      ? "Alerta roja"
                      : alertaAcreditacion?.nivel === "amarilla"
                        ? "Alerta amarilla"
                        : "Pendiente"}
                {!familia.ninoSanoAcreditado &&
                  alertaAcreditacion?.fechaLimite &&
                  ` · Vence ${formatearFecha(alertaAcreditacion.fechaLimite)}`}
                {!familia.ninoSanoAcreditado &&
                  alertaAcreditacion &&
                  !alertaAcreditacion.fechaInicio &&
                  " · Falta registrar la fecha de inicio"}
              </p>
              {errorAcreditacion && (
                <p role="alert" className="mt-1 text-sm text-red-300">
                  {errorAcreditacion}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                void actualizarAcreditacion(!familia.ninoSanoAcreditado)
              }
              disabled={guardandoAcreditacion}
              title={
                guardandoAcreditacion
                  ? "Guardando acreditación"
                  : familia.ninoSanoAcreditado
                    ? "Reabrir acreditación"
                    : "Marcar acreditación como lista"
              }
              aria-label={
                guardandoAcreditacion
                  ? "Guardando acreditación"
                  : familia.ninoSanoAcreditado
                    ? "Reabrir acreditación"
                    : "Marcar acreditación como lista"
              }
              className={`!inline-flex !h-12 !w-12 shrink-0 items-center justify-center !rounded-none !border-0 !bg-transparent !p-0 !shadow-none transition hover:!bg-blue-950/50 disabled:cursor-wait disabled:opacity-60 ${colorEstadoTicket}`}
            >
              <TicketCheck size={24} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="observaciones-familia" className="border-b border-zinc-700 py-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="observaciones-familia" className="border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold tracking-wide text-white">
            Observaciones de la familia
          </h2>
          <button
            type="button"
            onClick={() =>
              setModoEdicionObservaciones((modoActual) => !modoActual)
            }
            disabled={
              (familia.observaciones ?? []).length === 0 ||
              guardandoObservacionFamilia ||
              borradorObservacionFamilia !== null
            }
            aria-pressed={modoEdicionObservaciones}
            title={
              modoEdicionObservaciones
                ? "Terminar de modificar observaciones"
                : "Modificar observaciones de la familia"
            }
            aria-label={
              modoEdicionObservaciones
                ? "Terminar de modificar observaciones"
                : "Modificar observaciones de la familia"
            }
            className="!inline-flex !h-8 !w-8 !shrink-0 !items-center !justify-center !rounded-none !border-0 !bg-transparent !p-0 !text-zinc-400 !shadow-none hover:!bg-zinc-800 hover:!text-white focus-visible:!ring-1 focus-visible:!ring-zinc-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
        </div>
        {errorObservacionFamilia && (
          <p role="alert" className="mb-3 text-sm text-red-300">
            {errorObservacionFamilia}
          </p>
        )}
        {(familia.observaciones ?? []).length === 0 ? (
          <p className="text-sm text-zinc-500">Sin observaciones generales.</p>
        ) : (
          <ul className="divide-y divide-zinc-800">
            {[...(familia.observaciones ?? [])]
              .sort(
                (a, b) =>
                  new Date(a.fechaCreacion).getTime() -
                  new Date(b.fechaCreacion).getTime()
              )
              .map((observacion) => (
                <li key={observacion.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="whitespace-pre-wrap text-sm text-zinc-200">
                        {observacion.texto}
                      </p>
                      <time className="mt-1 block text-xs text-zinc-500">
                        {formatearFechaObservacion(observacion.fechaCreacion)}
                      </time>
                    </div>
                    {modoEdicionObservaciones && (
                      <button
                        type="button"
                        onClick={() => {
                          setBorradorObservacionFamilia({
                            observacionId: observacion.id,
                            texto: observacion.texto,
                          });
                          setErrorObservacionFamilia("");
                        }}
                        title="Editar observación familiar"
                        aria-label="Editar observación familiar"
                        className="!inline-flex !h-7 !w-7 !shrink-0 !items-center !justify-center !rounded-none !border-0 !bg-transparent !p-0 !text-zinc-500 !shadow-none hover:!bg-zinc-800 hover:!text-white focus-visible:!ring-1 focus-visible:!ring-zinc-500"
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {borradorObservacionFamilia?.observacionId ===
                    observacion.id && (
                    <form
                      className="mt-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void guardarObservacionFamiliar();
                      }}
                    >
                      <label
                        className="sr-only"
                        htmlFor={`observacion-familia-${observacion.id}`}
                      >
                        Editar observación familiar
                      </label>
                      <textarea
                        id={`observacion-familia-${observacion.id}`}
                        autoFocus
                        maxLength={2000}
                        rows={3}
                        value={borradorObservacionFamilia.texto}
                        onChange={(event) =>
                          setBorradorObservacionFamilia({
                            ...borradorObservacionFamilia,
                            texto: event.target.value,
                          })
                        }
                        className="w-full border border-zinc-700 bg-neutral-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-500"
                      />
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={guardandoObservacionFamilia}
                          className="!inline-flex !items-center !gap-2 !border-0 !bg-zinc-200 !px-3 !py-1.5 !text-sm !text-zinc-900 !shadow-none hover:!bg-white disabled:opacity-50"
                        >
                          <Save size={14} aria-hidden="true" />
                          {guardandoObservacionFamilia
                            ? "Guardando…"
                            : "Guardar"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBorradorObservacionFamilia(null);
                            setErrorObservacionFamilia("");
                          }}
                          disabled={guardandoObservacionFamilia}
                          className="!inline-flex !items-center !gap-2 !border-0 !bg-transparent !px-3 !py-1.5 !text-sm !text-zinc-400 !shadow-none hover:!text-white disabled:opacity-50"
                        >
                          <X size={14} aria-hidden="true" />
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="visitas-familia" className="pt-6">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 id="visitas-familia" className="border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold tracking-wide text-white">
            Visitas programadas
          </h2>
        </div>
        <div
          role="group"
          aria-label="Filtrar visitas por estado"
          className="mb-3 flex gap-5 border-b border-zinc-700"
        >
          <button
            type="button"
            aria-pressed={pestañaVisitas === "pendientes"}
            onClick={() => setPestañaVisitas("pendientes")}
            className={`!rounded-none !border-x-0 !border-t-0 !border-b-2 !border-solid !bg-transparent !px-1 !py-2 !text-sm !shadow-none ${
              pestañaVisitas === "pendientes"
                ? "!border-b-sky-400 !text-zinc-100"
                : "!border-b-transparent !text-zinc-400 hover:!text-white"
            }`}
          >
            Pendientes ({visitasPendientes.length})
          </button>
          <button
            type="button"
            aria-pressed={pestañaVisitas === "realizadas"}
            onClick={() => setPestañaVisitas("realizadas")}
            className={`!rounded-none !border-x-0 !border-t-0 !border-b-2 !border-solid !bg-transparent !px-1 !py-2 !text-sm !shadow-none ${
              pestañaVisitas === "realizadas"
                ? "!border-b-sky-400 !text-zinc-100"
                : "!border-b-transparent !text-zinc-400 hover:!text-white"
            }`}
          >
            Realizadas ({visitasRealizadas.length})
          </button>
        </div>
        {visitas.length === 0 ? (
          <p className="py-4 text-sm text-zinc-500">
            Esta familia no tiene visitas programadas. Registra una fecha de ingreso para generarlas.
          </p>
        ) : visitasVisibles.length === 0 ? (
          <p className="py-4 text-sm text-zinc-500">
            No hay visitas {pestañaVisitas} para mostrar.
          </p>
        ) : (
          <div className="divide-y divide-zinc-700">
            {visitasVisibles.map((sesion) => {
              const claveSesion = obtenerClaveSesion(sesion);
              const comentarios = comentariosDeVisita(familia, sesion);
              const fechas = fechasOriginales(sesion);
              const tieneReprogramacion =
                (sesion.esAPS &&
                  sesion.fechaOriginal.getTime() !== sesion.fecha.getTime()) ||
                (sesion.esASL &&
                  sesion.fechaOriginalASL !== undefined &&
                  sesion.fechaOriginalASL.getTime() !== sesion.fecha.getTime());

              return (
                <article
                  key={claveSesion}
                  className={`border-l-2 py-5 pl-4 first:pt-4 ${COLOR_ETAPA_BORDE[sesion.etapa]}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-2 font-medium text-zinc-100">
                        <CalendarDays size={16} className="text-zinc-400" aria-hidden="true" />
                        {formatearFecha(sesion.fecha)}
                      </h3>
                      <p className="mt-1 text-sm text-zinc-300">
                        {sesion.esAPS && (
                          <span>
                            Sesión {sesion.numeroSesion} · {NOMBRE_ETAPA[sesion.etapa]} · Mes {sesion.numeroMes}
                          </span>
                        )}
                        {sesion.esAPS && sesion.esASL && " · "}
                        {sesion.esASL && (
                          <span>Visita ASL · Mes {sesion.numeroMesASL}</span>
                        )}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">{estadoDeSesion(sesion)}</p>
                      {tieneReprogramacion && (
                        <p className="mt-1 text-xs text-zinc-500">
                          Reprogramada · fecha original: {fechas.join(" / ")}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 border-l border-zinc-700 pl-4">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h4 className="text-sm font-medium text-zinc-300">Comentarios de esta visita</h4>
                      <button
                        type="button"
                        onClick={() => iniciarComentario(sesion)}
                        title="Agregar comentario a esta visita"
                        aria-label="Agregar comentario a esta visita"
                        className="!inline-flex !h-7 !w-9 !min-w-0 !shrink-0 !items-center !justify-center !gap-0.5 !rounded !border-0 !bg-transparent !p-0 !text-zinc-400 !shadow-none hover:!bg-zinc-800 hover:!text-white focus-visible:!ring-1 focus-visible:!ring-zinc-500"
                      >
                        <Plus size={16} aria-hidden="true" />
                        <MessageSquare size={15} aria-hidden="true" />
                      </button>
                    </div>
                    {comentarios.length === 0 ? (
                      <p className="text-sm text-zinc-500">Sin comentarios.</p>
                    ) : (
                      <ul className="space-y-2">
                        {comentarios.map((comentario) => (
                          <li
                            key={comentario.id}
                            className="flex items-start justify-between gap-3"
                          >
                            <div>
                              <p className="whitespace-pre-wrap text-sm text-zinc-200">
                                {comentario.texto}
                              </p>
                              <time className="mt-1 block text-xs text-zinc-500">
                                {formatearFechaObservacion(comentario.fechaCreacion)}
                              </time>
                            </div>
                            <button
                              type="button"
                              onClick={() => iniciarComentario(sesion, comentario)}
                              title="Actualizar comentario"
                              aria-label="Actualizar comentario de esta visita"
                              className="!inline-flex !h-7 !w-7 !min-w-0 !shrink-0 !items-center !justify-center !rounded !border-0 !bg-transparent !p-0 !text-zinc-500 !shadow-none hover:!bg-zinc-800 hover:!text-white focus-visible:!ring-1 focus-visible:!ring-zinc-500"
                            >
                              <RefreshCw size={14} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {borrador?.claveSesion === claveSesion && (
                      <form
                        className="mt-3"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void guardarComentario();
                        }}
                      >
                        <label className="sr-only" htmlFor={`comentario-${claveSesion}`}>
                          Comentario de la visita
                        </label>
                        <textarea
                          id={`comentario-${claveSesion}`}
                          autoFocus
                          maxLength={2000}
                          rows={3}
                          value={borrador.texto}
                          onChange={(event) =>
                            setBorrador({ ...borrador, texto: event.target.value })
                          }
                          className="w-full border border-zinc-700 bg-neutral-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-500"
                          placeholder="Escribe un comentario para esta visita…"
                        />
                        {errorComentario && (
                          <p role="alert" className="mt-1 text-sm text-red-300">
                            {errorComentario}
                          </p>
                        )}
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={guardando}
                            className="inline-flex items-center gap-2 bg-zinc-200 px-3 py-1.5 text-sm text-zinc-900 hover:bg-white disabled:opacity-50"
                          >
                            {borrador.observacionId ? (
                              <Save size={14} aria-hidden="true" />
                            ) : (
                              <Check size={14} aria-hidden="true" />
                            )}
                            {guardando ? "Guardando…" : "Guardar"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBorrador(null);
                              setErrorComentario("");
                            }}
                            disabled={guardando}
                            className="inline-flex items-center gap-2 px-3 py-1.5 text-sm text-zinc-400 hover:text-white disabled:opacity-50"
                          >
                            <X size={14} aria-hidden="true" />
                            Cancelar
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </article>
  );
}

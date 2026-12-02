
import { useCallback, useEffect, useState } from "react";

import {
  leerFamilias,
  editarFamilia,
  cambiarEstadoFamilia,
  type Familia,
} from "../utils/familias";

import FamiliaEtiquetas from "./FamiliaEtiquetas";
import FamiliaObservaciones from "./FamiliaObservaciones";
import FiltroEtiquetas from "./FiltroEtiquetas";

import type { Etiqueta } from "../utils/etiquetas";

import {
  ChevronDown,
  ChevronUp,
  Tags,
  MessageSquareText,
  Pencil,
  FileText,
} from "lucide-react";

type Seccion = "etiquetas" | "observaciones" | "editar" | null;

export default function FamiliaList({
  onVerFicha,
}: {
  onVerFicha: (familiaId: string) => void;
}) {
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEtiqueta, setFiltroEtiqueta] = useState("");
  const [catalogoEtiquetas, setCatalogoEtiquetas] =
    useState<Etiqueta[]>([]);

  const [familiaAbierta, setFamiliaAbierta] =
    useState<string | null>(null);

  const [seccionAbierta, setSeccionAbierta] =
    useState<Seccion>(null);

  const [mostrarArchivadas, setMostrarArchivadas] =
    useState(false);

  const [editando, setEditando] = useState<Familia | null>(null);
  const [mensajeEdicion, setMensajeEdicion] = useState("");
  const [notificacion, setNotificacion] = useState("");
  const [error, setError] = useState("");

  const actualizarCatalogo = useCallback(
    (etiquetas: Etiqueta[]) => {
      setCatalogoEtiquetas(etiquetas);
    },
    []
  );

  // Cargar familias
  async function cargarFamilias() {
    try {
      const datos = await leerFamilias();
      setFamilias(datos);
      setError("");
    } catch (err) {
      setError(String(err));
    }
  }

  useEffect(() => {
    void cargarFamilias();

    const actualizar = () => {
      void cargarFamilias();
    };

    window.addEventListener("familias-actualizadas", actualizar);

    return () => {
      window.removeEventListener(
        "familias-actualizadas",
        actualizar
      );
    };
  }, []);

  // Buscar una etiqueta por ID o nombre antiguo
  function obtenerEtiqueta(valor: string) {
    return catalogoEtiquetas.find(
      (etiqueta) =>
        etiqueta.id === valor ||
        etiqueta.nombre.toLowerCase() === valor.toLowerCase()
    );
  }

  // Aplicar filtros
  const filtradas = familias.filter((familia) => {
    const coincideBusqueda =
      `${familia.numeroFamilia} ${familia.nombre} ${familia.representante}`
        .toLowerCase()
        .includes(busqueda.trim().toLowerCase());

    const coincideEstado = mostrarArchivadas
      ? familia.archivada === true
      : familia.archivada !== true;

    const coincideEtiqueta =
      filtroEtiqueta === "" ||
      (familia.etiquetas ?? []).some(
        (valor) =>
          obtenerEtiqueta(valor)?.id === filtroEtiqueta
      );

    return (
      coincideBusqueda &&
      coincideEstado &&
      coincideEtiqueta
    );
  });

  // Abrir o cerrar una familia
  function alternarFamilia(id: string) {
    if (familiaAbierta === id) {
      setFamiliaAbierta(null);
    } else {
      setFamiliaAbierta(id);
    }

    setSeccionAbierta(null);
    setEditando(null);
    setMensajeEdicion("");
  }

  // Abrir una sección dentro de la familia
  function cambiarSeccion(seccion: Seccion, familia: Familia) {
    if (seccionAbierta === seccion) {
      setSeccionAbierta(null);
      setEditando(null);
    } else {
      setSeccionAbierta(seccion);

      if (seccion === "editar") {
        setEditando({ ...familia });
      } else {
        setEditando(null);
      }
    }

    setMensajeEdicion("");
  }

  // Guardar edición
  async function guardarEdicion() {
    if (!editando) return;

    try {
      if (
        editando.ninoSano &&
        !editando.ninoSanoAcreditado &&
        !editando.fechaInicioAcreditacionNinoSano
      ) {
        throw new Error(
          "Ingresa la fecha de inicio del período de acreditación de Niño sano."
        );
      }

      const actuales = await leerFamilias();
      const actual = actuales.find(
        (familia) => familia.id === editando.id
      );

      if (!actual) {
        throw new Error("La familia ya no existe.");
      }

      // Conservar etiquetas y observaciones recientes
      await editarFamilia({
        ...actual,
        nombre: editando.nombre,
        representante: editando.representante,
        telefono: editando.telefono,
        direccion: editando.direccion,
        fechaInicio: editando.fechaInicio,
        primerMesASL: editando.primerMesASL ?? 5,
        ninoSano: editando.ninoSano,
        ninoSanoAcreditado:
          editando.ninoSano && editando.ninoSanoAcreditado,
        fechaInicioAcreditacionNinoSano:
          editando.ninoSano &&
          !editando.ninoSanoAcreditado &&
          editando.fechaInicioAcreditacionNinoSano
            ? editando.fechaInicioAcreditacionNinoSano
            : undefined,
      });

      setEditando(null);
      setSeccionAbierta(null);
      setMensajeEdicion("");
      setNotificacion("Familia actualizada correctamente.");

      await cargarFamilias();
    } catch (err) {
      setMensajeEdicion(String(err));
    }
  }

  // Archivar o restaurar
  async function cambiarEstado(id: string, archivar: boolean) {
    try {
      await cambiarEstadoFamilia(id, archivar);
      await cargarFamilias();

      setFamiliaAbierta(null);
      setSeccionAbierta(null);
      setEditando(null);

      setNotificacion(
        archivar
          ? "Familia archivada correctamente."
          : "Familia restaurada correctamente."
      );
    } catch (err) {
      setNotificacion(
        "No se pudo cambiar el estado: " + String(err)
      );
    }
  }

  function formatearFecha(fecha?: string) {
    if (!fecha) return "Sin registrar";

    const partes = fecha.split("-");

    if (partes.length !== 3) return fecha;

    return [...partes].reverse().join("/");
  }

  return (
    <section className="p-6 text-left text-white">

      {/* ENCABEZADO */}
      <div className="mb-5">
        <h2 className="border-l-2 border-[var(--accent-button)] pl-3 text-xl font-bold text-white">
          Administrar familias
        </h2>

        <p className="mt-1 text-sm text-zinc-400">
          Busca una familia y abre sus secciones para gestionar datos,
          etiquetas y observaciones.
        </p>
      </div>

      {/* NOTIFICACIONES */}
      {notificacion && (
        <p
          role="status"
          className="mb-4 rounded-lg bg-zinc-700 p-3 text-sm"
        >
          {notificacion}
        </p>
      )}

      {/* ACTIVAS Y ARCHIVADAS */}
      <button
        type="button"
        onClick={() => {
          setMostrarArchivadas(!mostrarArchivadas);
          setFamiliaAbierta(null);
          setSeccionAbierta(null);
          setEditando(null);
        }}
        className="mb-4 rounded-lg bg-zinc-700 px-4 py-2 hover:bg-zinc-600"
      >
        {mostrarArchivadas
          ? "Ver familias activas"
          : "Ver familias archivadas"}
      </button>

      {/* BUSCADOR */}
      <input
        type="text"
        placeholder="Buscar familia o representante..."
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        className="mb-4 w-full rounded-lg bg-zinc-900 p-3 text-white"
      />

      {/* FILTRO POR ETIQUETA */}
      <FiltroEtiquetas
        seleccionada={filtroEtiqueta}
        onCambiar={setFiltroEtiqueta}
        onCargar={actualizarCatalogo}
      />

      <p className="mb-4 text-sm text-zinc-400">
        {filtradas.length}{" "}
        {filtradas.length === 1
          ? "familia encontrada"
          : "familias encontradas"}
      </p>

      {error && (
        <p role="alert" className="mb-4 text-red-400">
          {error}
        </p>
      )}

      {/* LISTADO */}
      {filtradas.length === 0 ? (
        <p className="rounded-lg bg-zinc-900 p-4 text-zinc-400">
          No hay familias que coincidan con los filtros.
        </p>
      ) : (
        <div className="space-y-3">

          {filtradas.map((familia) => {
            const abierta = familiaAbierta === familia.id;
            const cantidadEtiquetas = (familia.etiquetas ?? []).length;
            const cantidadObservaciones = (familia.observaciones ?? []).length;

            return (
              <article
                key={familia.id}
                className={`overflow-hidden border bg-zinc-900 ${
                  abierta
                    ? "border-[var(--accent-button)]"
                    : "border-zinc-700"
                }`}
              >

                {/* RESUMEN VISIBLE */}
                <button
                  type="button"
                  aria-expanded={abierta}
                  aria-label={`${
                    abierta ? "Cerrar" : "Abrir"
                  } detalles de ${familia.nombre}`}
                  onClick={() =>
                    alternarFamilia(familia.id)
                  }
                  className="flex w-full items-center justify-between gap-4 !border-0 !bg-transparent p-4 text-left !shadow-none hover:!bg-zinc-800"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h3 className="text-base font-semibold text-white">
                        {familia.nombre}
                      </h3>
                      <span className="text-xs text-zinc-500">
                        N.º {familia.numeroFamilia}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="text-zinc-300">
                        {familia.representante || "Sin representante"}
                      </span>
                      <span
                        className={
                          familia.ninoSano
                            ? "border-l border-emerald-500/60 pl-2 text-emerald-300"
                            : "border-l border-zinc-600 pl-2 text-zinc-500"
                        }
                      >
                        {familia.ninoSano ? "Niño sano" : "Sin Niño sano"}
                      </span>
                      <span className="text-zinc-500">
                        {cantidadEtiquetas}{" "}
                        {cantidadEtiquetas === 1 ? "etiqueta" : "etiquetas"}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 pt-1">

                    <span className="hidden text-xs text-zinc-500 sm:block">
                      {cantidadObservaciones}{" "}
                      {cantidadObservaciones === 1
                        ? "observación"
                        : "observaciones"}
                    </span>

                    {abierta ? (
                      <ChevronUp size={20} />
                    ) : (
                      <ChevronDown size={20} />
                    )}
                  </div>
                </button>

                {/* OPCIONES DE LA FAMILIA */}
                {abierta && (
                  <div className="border-t border-zinc-700 p-4">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-zinc-700">
                      <div
                        role="group"
                        aria-label={`Secciones de ${familia.nombre}`}
                        className="flex flex-wrap gap-2"
                      >

                      <button
                        type="button"
                        aria-pressed={seccionAbierta === "etiquetas"}
                        onClick={() =>
                          cambiarSeccion("etiquetas", familia)
                        }
                        style={{
                          borderBottomColor:
                            seccionAbierta === "etiquetas"
                              ? "var(--accent-button)"
                              : "transparent",
                        }}
                        className={`!flex items-center gap-2 !rounded-none !border-x-0 !border-t-0 !border-b-2 !border-solid !bg-transparent !px-3 !py-2 !text-sm !shadow-none ${
                          seccionAbierta === "etiquetas"
                            ? "!text-white"
                            : "!text-zinc-400 hover:!text-white"
                        }`}
                      >
                        <Tags size={16} />
                        Etiquetas <span className="text-[10px] opacity-70">{cantidadEtiquetas}</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={seccionAbierta === "observaciones"}
                        onClick={() =>
                          cambiarSeccion(
                            "observaciones",
                            familia
                          )
                        }
                        style={{
                          borderBottomColor:
                            seccionAbierta === "observaciones"
                              ? "var(--accent-button)"
                              : "transparent",
                        }}
                        className={`!flex items-center gap-2 !rounded-none !border-x-0 !border-t-0 !border-b-2 !border-solid !bg-transparent !px-3 !py-2 !text-sm !shadow-none ${
                          seccionAbierta === "observaciones"
                            ? "!text-white"
                            : "!text-zinc-400 hover:!text-white"
                        }`}
                      >
                        <MessageSquareText size={16} />
                        Observaciones <span className="text-[10px] opacity-70">{cantidadObservaciones}</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={seccionAbierta === "editar"}
                        onClick={() =>
                          cambiarSeccion("editar", familia)
                        }
                        style={{
                          borderBottomColor:
                            seccionAbierta === "editar"
                              ? "var(--accent-button)"
                              : "transparent",
                        }}
                        className={`!flex items-center gap-2 !rounded-none !border-x-0 !border-t-0 !border-b-2 !border-solid !bg-transparent !px-3 !py-2 !text-sm !shadow-none ${
                          seccionAbierta === "editar"
                            ? "!text-white"
                            : "!text-zinc-400 hover:!text-white"
                        }`}
                      >
                        <Pencil size={16} />
                        Editar datos
                      </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onVerFicha(familia.id)}
                        className="mb-1 inline-flex items-center gap-2 border border-zinc-700 bg-neutral-900 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-800"
                      >
                        <FileText size={16} aria-hidden="true" />
                        Ficha completa
                      </button>
                    </div>

                    {/* SECCIÓN DE ETIQUETAS */}
                    {seccionAbierta === "etiquetas" && (
                      <FamiliaEtiquetas
                        familia={familia}
                        onActualizar={cargarFamilias}
                      />
                    )}

                    {/* SECCIÓN DE OBSERVACIONES */}
                    {seccionAbierta === "observaciones" && (
                      <FamiliaObservaciones
                        familia={familia}
                        onActualizar={cargarFamilias}
                      />
                    )}

                    {/* SECCIÓN DE EDICIÓN */}
                    {seccionAbierta === "editar" && (
                      <div className="rounded-lg border border-zinc-700 p-4">

                        <h4 className="mb-3 font-semibold">
                          Editar datos de la familia
                        </h4>
                        <p className="mb-3 text-xs text-zinc-400">
                          ID familiar: {familia.numeroFamilia}
                        </p>

                        {editando?.id === familia.id && (
                          <div className="space-y-3">

                            {(
                              [
                                ["nombre", "Nombre"],
                                ["representante", "Representante"],
                                ["telefono", "Teléfono"],
                                ["direccion", "Dirección"],
                              ] as const
                            ).map(([campo, etiqueta]) => (
                              <label
                                key={campo}
                                className="block text-sm"
                              >
                                {etiqueta}

                                <input
                                  value={editando[campo]}
                                  onChange={(e) =>
                                    setEditando({
                                      ...editando,
                                      [campo]: e.target.value,
                                    })
                                  }
                                  className="mt-1 block w-full rounded-lg bg-zinc-800 p-2"
                                />
                              </label>
                            ))}

                            <label className="block text-sm">
                              Fecha de ingreso

                              <input
                                type="date"
                                value={editando.fechaInicio ?? ""}
                                onChange={(e) =>
                                  setEditando({
                                    ...editando,
                                    fechaInicio: e.target.value,
                                  })
                                }
                                onClick={(e) =>
                                  e.currentTarget.showPicker?.()
                                }
                                style={{ colorScheme: "dark" }}
                                className="mt-1 block w-full rounded-lg bg-zinc-800 p-2"
                              />
                            </label>

                            <label className="block text-sm">
                              Primer mes de visita ASL
                              <select
                                value={editando.primerMesASL ?? 5}
                                onChange={(e) => {
                                  const valor = e.target.value;
                                  setEditando({
                                    ...editando,
                                    primerMesASL:
                                      valor === "4" ? 4 : valor === "6" ? 6 : 5,
                                  });
                                }}
                                className="mt-1 block w-full rounded-lg bg-zinc-800 p-2"
                              >
                                <option value={4}>Mes 4</option>
                                <option value={5}>Mes 5 (predeterminado)</option>
                                <option value={6}>Mes 6</option>
                              </select>
                            </label>

                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={editando.ninoSano}
                                onChange={(e) => {
                                  const tieneNinoSano = e.target.checked;
                                  setEditando({
                                    ...editando,
                                    ninoSano: tieneNinoSano,
                                    ninoSanoAcreditado: tieneNinoSano
                                      ? editando.ninoSanoAcreditado
                                      : false,
                                    fechaInicioAcreditacionNinoSano:
                                      tieneNinoSano
                                        ? editando.fechaInicioAcreditacionNinoSano
                                        : undefined,
                                  });
                                }}
                                className="h-4 w-4 accent-sky-600"
                              />
                              Niño sano
                            </label>

                            {editando.ninoSano && (
                              <>
                                <label className="flex items-center gap-2 text-sm">
                                  <input
                                    type="checkbox"
                                    checked={editando.ninoSanoAcreditado}
                                    onChange={(e) =>
                                      setEditando({
                                        ...editando,
                                        ninoSanoAcreditado: e.target.checked,
                                      })
                                    }
                                    className="h-4 w-4 accent-emerald-600"
                                  />
                                  Acreditó Niño sano
                                </label>

                                {!editando.ninoSanoAcreditado && (
                                  <label className="block text-sm">
                                    Inicio del período de acreditación
                                    <input
                                      type="date"
                                      value={
                                        editando.fechaInicioAcreditacionNinoSano ??
                                        ""
                                      }
                                      onChange={(e) =>
                                        setEditando({
                                          ...editando,
                                          fechaInicioAcreditacionNinoSano:
                                            e.target.value || undefined,
                                        })
                                      }
                                      onClick={(e) =>
                                        e.currentTarget.showPicker?.()
                                      }
                                      style={{ colorScheme: "dark" }}
                                      className="mt-1 block w-full rounded-lg bg-zinc-800 p-2"
                                    />
                                    <span className="mt-1 block text-xs text-zinc-400">
                                      El vencimiento se calcula dos meses después.
                                    </span>
                                  </label>
                                )}
                              </>
                            )}

                            {mensajeEdicion && (
                              <p className="text-sm text-red-400">
                                {mensajeEdicion}
                              </p>
                            )}

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={guardarEdicion}
                                className="rounded-lg bg-blue-700 px-4 py-2 hover:bg-blue-600"
                              >
                                Guardar cambios
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  cambiarSeccion(null, familia)
                                }
                                className="rounded-lg bg-zinc-700 px-4 py-2"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}

                        {/* ARCHIVAR / RESTAURAR */}
                        <div className="mt-5 border-t border-zinc-700 pt-4">
                          <button
                            type="button"
                            onClick={() =>
                              cambiarEstado(
                                familia.id,
                                !familia.archivada
                              )
                            }
                            className={`rounded-lg px-4 py-2 text-sm ${
                              familia.archivada
                                ? "bg-green-700 hover:bg-green-600"
                                : "bg-amber-700 hover:bg-amber-600"
                            }`}
                          >
                            {familia.archivada
                              ? "Restaurar familia"
                              : "Archivar familia"}
                          </button>
                        </div>

                      </div>
                    )}

                  </div>
                )}

              </article>
            );
          })}

        </div>
      )}
    </section>
  );
}

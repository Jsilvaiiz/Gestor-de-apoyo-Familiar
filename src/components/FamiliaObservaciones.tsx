
import { useState } from "react";
import { Pencil, Plus, Save, X } from "lucide-react";

import {
  leerFamilias,
  editarFamilia,
  type Familia,
  type Observacion,
} from "../utils/familias";

interface Props {
  familia: Familia;
  onActualizar: () => void;
}

export default function FamiliaObservaciones({
  familia,
  onActualizar,
}: Props) {
  const [texto, setTexto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [modoAgregar, setModoAgregar] = useState(false);
  const [observacionEditandoId, setObservacionEditandoId] = useState<string | null>(null);
  const [textoEdicion, setTextoEdicion] = useState("");

  const observaciones = [...(familia.observaciones ?? [])].sort(
    (a, b) =>
      new Date(b.fechaCreacion).getTime() -
      new Date(a.fechaCreacion).getTime()
  );

  async function obtenerFamiliaActual() {
    const familias = await leerFamilias();

    const actual = familias.find(
      (registro) => registro.id === familia.id
    );

    if (!actual) {
      throw new Error("La familia ya no existe.");
    }

    return actual;
  }

  // Agregar una observación
  async function agregarObservacion() {
    const contenido = texto.trim();

    if (!contenido || guardando) return;

    setGuardando(true);
    setError("");
    setMensaje("");

    try {
      const actual = await obtenerFamiliaActual();

      const nuevaObservacion: Observacion = {
        id: crypto.randomUUID(),
        texto: contenido,
        fechaCreacion: new Date().toISOString(),
      };

      await editarFamilia({
        ...actual,
        observaciones: [
          ...(actual.observaciones ?? []),
          nuevaObservacion,
        ],
      });

      setTexto("");
      setModoAgregar(false);
      setMensaje("Observación guardada correctamente.");
      onActualizar();
    } catch (err) {
      setError(
        "No se pudo guardar la observación: " +
          String(err)
      );
    } finally {
      setGuardando(false);
    }
  }

  // Eliminar una observación
  async function eliminarObservacion(id: string) {
    if (guardando) return;

    const confirmar = window.confirm(
      "¿Seguro que deseas eliminar esta observación? Esta acción no se puede deshacer."
    );

    if (!confirmar) return;

    setGuardando(true);
    setError("");
    setMensaje("");

    try {
      const actual = await obtenerFamiliaActual();

      const existe = (actual.observaciones ?? []).some(
        (observacion) => observacion.id === id
      );

      if (!existe) {
        throw new Error("La observación ya no existe.");
      }

      await editarFamilia({
        ...actual,
        observaciones: (actual.observaciones ?? []).filter(
          (observacion) => observacion.id !== id
        ),
      });

      setMensaje("Observación eliminada correctamente.");
      onActualizar();
    } catch (err) {
      setError(
        "No se pudo eliminar la observación: " +
          String(err)
      );
    } finally {
      setGuardando(false);
    }
  }

  async function editarObservacion(id: string) {
    const contenido = textoEdicion.trim();

    if (!contenido || guardando) return;

    setGuardando(true);
    setError("");
    setMensaje("");

    try {
      const actual = await obtenerFamiliaActual();
      const existe = (actual.observaciones ?? []).some(
        (observacion) => observacion.id === id
      );

      if (!existe) {
        throw new Error("La observación ya no existe.");
      }

      await editarFamilia({
        ...actual,
        observaciones: (actual.observaciones ?? []).map((observacion) =>
          observacion.id === id
            ? { ...observacion, texto: contenido }
            : observacion
        ),
      });

      setObservacionEditandoId(null);
      setTextoEdicion("");
      setMensaje("Observación actualizada correctamente.");
      onActualizar();
    } catch (err) {
      setError("No se pudo editar la observación: " + String(err));
    } finally {
      setGuardando(false);
    }
  }

  function formatearFecha(fecha: string) {
    const valor = new Date(fecha);

    if (Number.isNaN(valor.getTime())) {
      return "Fecha no disponible";
    }

    return valor.toLocaleString("es-CL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <section className="mt-4 rounded-lg border border-zinc-700 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="font-semibold">Observaciones de seguimiento</h4>
        <button
          type="button"
          onClick={() => {
            setModoAgregar(true);
            setObservacionEditandoId(null);
            setError("");
            setMensaje("");
          }}
          disabled={guardando || modoAgregar}
          title="Agregar observación"
          aria-label="Agregar observación"
          className="!inline-flex !h-8 !w-8 !shrink-0 !items-center !justify-center !rounded-none !border-0 !bg-transparent !p-0 !text-sky-300 !shadow-none hover:!bg-zinc-800 hover:!text-sky-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Nueva observación */}
      {modoAgregar && (
        <div className="mb-4">
          <label
            htmlFor={`observacion-${familia.id}`}
            className="mb-2 block text-sm text-zinc-300"
          >
            Nueva observación
          </label>

          <textarea
            id={`observacion-${familia.id}`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escribir una observación..."
            maxLength={2000}
            rows={3}
            autoFocus
            disabled={guardando}
            className="w-full resize-y rounded-lg bg-zinc-900 p-3 text-white"
          />

          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={agregarObservacion}
              disabled={!texto.trim() || guardando}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm text-white hover:bg-blue-600 disabled:opacity-40"
            >
              <Save size={14} aria-hidden="true" />
              {guardando ? "Guardando..." : "Guardar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setModoAgregar(false);
                setTexto("");
                setError("");
              }}
              disabled={guardando}
              className="inline-flex items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-2 text-sm text-zinc-400 hover:text-white disabled:opacity-50"
            >
              <X size={14} aria-hidden="true" />
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Mensajes */}
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-400">
          {error}
        </p>
      )}

      {mensaje && (
        <p role="status" className="mb-3 text-sm text-green-400">
          {mensaje}
        </p>
      )}

      {/* Historial */}
      <div className="space-y-3">
        <h5 className="text-sm font-semibold">
          Historial ({observaciones.length})
        </h5>

        {observaciones.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Esta familia todavía no tiene observaciones.
          </p>
        ) : (
          observaciones.map((observacion) => (
            <div
              key={observacion.id}
              className="rounded-lg bg-zinc-900 p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-400">
                  {formatearFecha(observacion.fechaCreacion)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() => {
                      setObservacionEditandoId(observacion.id);
                      setTextoEdicion(observacion.texto);
                      setModoAgregar(false);
                      setError("");
                      setMensaje("");
                    }}
                    title="Editar observación"
                    aria-label="Editar observación"
                    className="!inline-flex !h-7 !w-7 !items-center !justify-center !border-0 !bg-transparent !p-0 !text-zinc-400 !shadow-none hover:!bg-zinc-800 hover:!text-white disabled:opacity-40"
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={() =>
                      eliminarObservacion(observacion.id)
                    }
                    className="!border-0 !bg-transparent !p-0 text-xs text-red-400 !shadow-none hover:text-red-300"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
              {observacionEditandoId === observacion.id ? (
                <div>
                  <textarea
                    value={textoEdicion}
                    onChange={(event) => setTextoEdicion(event.target.value)}
                    maxLength={2000}
                    rows={3}
                    autoFocus
                    disabled={guardando}
                    className="w-full resize-y rounded-lg bg-zinc-900 p-3 text-sm text-zinc-200"
                  />
                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void editarObservacion(observacion.id)}
                      disabled={!textoEdicion.trim() || guardando}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-1.5 text-sm text-white hover:bg-blue-600 disabled:opacity-40"
                    >
                      <Save size={14} aria-hidden="true" />
                      Guardar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setObservacionEditandoId(null);
                        setTextoEdicion("");
                        setError("");
                      }}
                      disabled={guardando}
                      className="inline-flex items-center gap-2 rounded-lg border-0 bg-transparent px-3 py-1.5 text-sm text-zinc-400 hover:text-white disabled:opacity-50"
                    >
                      <X size={14} aria-hidden="true" />
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words text-sm text-zinc-200">
                  {observacion.texto}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}

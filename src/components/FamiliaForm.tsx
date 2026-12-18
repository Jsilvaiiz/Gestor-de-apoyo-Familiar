
import { useState } from "react";
import { Plus, X } from "lucide-react";
import {
  guardarFamilia,
  type AcreditacionNinoSanoAdicional,
} from "../utils/familias";

const CLASE_CAMPO =
  "mt-1 block w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-secondary)] px-3 py-2 text-sm text-sky-100 caret-sky-300 outline-none selection:bg-sky-500/30 transition placeholder:text-zinc-500 focus:border-sky-400 focus:ring-1 focus:ring-sky-400";

export default function FamiliaForm() {
  const [nombre, setNombre] = useState("");
  const [representante, setRepresentante] = useState("");
  const [idExterno, setIdExterno] = useState("");
  const [numeroCohorte, setNumeroCohorte] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [esError, setEsError] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [fechaInicio, setFechaInicio] = useState("");
  const [primerMesASL, setPrimerMesASL] = useState<4 | 5 | 6>(4);
  const [ninoSano, setNinoSano] = useState(false);
  const [ninoSanoAcreditado, setNinoSanoAcreditado] = useState(false);
  const [fechaInicioAcreditacionNinoSano, setFechaInicioAcreditacionNinoSano] =
    useState("");
  const [
    acreditacionesAdicionalesNinoSano,
    setAcreditacionesAdicionalesNinoSano,
  ] = useState<AcreditacionNinoSanoAdicional[]>([]);

  const registrarFamilia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;

    setGuardando(true);
    setMensaje("");
    try {
      await guardarFamilia({
        id: crypto.randomUUID(),
        idExterno: idExterno.trim() || undefined,
        numeroCohorte: numeroCohorte.trim() || undefined,
        nombre,
        representante,
        telefono,
        direccion,
        ninoSano,
        ninoSanoAcreditado: ninoSano && ninoSanoAcreditado,
        fechaInicioAcreditacionNinoSano: ninoSano
          ? fechaInicioAcreditacionNinoSano || undefined
          : undefined,
        acreditacionesAdicionalesNinoSano: ninoSano
          ? acreditacionesAdicionalesNinoSano
          : undefined,
        fechaInicio,
        primerMesASL,
      });

      setMensaje("Familia registrada correctamente");
      setEsError(false);

      setNombre("");
      setRepresentante("");
      setIdExterno("");
      setNumeroCohorte("");
      setTelefono("");
      setDireccion("");
      setNinoSano(false);
      setNinoSanoAcreditado(false);
      setFechaInicioAcreditacionNinoSano("");
      setAcreditacionesAdicionalesNinoSano([]);
      setFechaInicio("");
      setPrimerMesASL(4);
    } catch (error) {
      const mensaje =
        error instanceof Error ? error.message : String(error);

      setMensaje("No se pudo guardar: " + mensaje);
      setEsError(true);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section className="mx-auto w-full max-w-4xl p-6 text-white">
      <header className="mb-2">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
          Gestión familiar
        </p>
        <h2 className="border-l-2 border-[var(--accent-button)] pl-3 text-xl font-bold tracking-tight">
          Registrar familia
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-zinc-400">
          Completa la información y la programación inicial de la familia.
        </p>
      </header>

      <form onSubmit={registrarFamilia} className="divide-y divide-zinc-700">
        <section className="py-6 first:pt-4">
          <div className="mb-5">
            <h3 className="border-l-2 border-[var(--accent-button)] pl-3 text-lg font-semibold">
              Datos familiares
            </h3>
            <p className="mt-1 pl-4 text-xs text-zinc-500">
              Los campos marcados con * son obligatorios.
            </p>
          </div>
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-zinc-300">
              Nombre de la familia <span className="text-sky-300">*</span>
              <input
                className={CLASE_CAMPO}
                placeholder="Ej. Familia González"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                autoComplete="organization"
                required
              />
            </label>
            <label className="block text-sm font-medium text-zinc-300">
              Representante familiar <span className="text-sky-300">*</span>
              <input
                className={CLASE_CAMPO}
                value={representante}
                onChange={(e) => setRepresentante(e.target.value)}
                autoComplete="name"
                required
              />
            </label>
            <label className="block text-sm font-medium text-zinc-300">
              ID de familia en la planilla
              <input
                className={CLASE_CAMPO}
                value={idExterno}
                onChange={(e) => setIdExterno(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium text-zinc-300">
              N.º de cohorte
              <input
                className={CLASE_CAMPO}
                value={numeroCohorte}
                onChange={(e) => setNumeroCohorte(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium text-zinc-300">
              Teléfono
              <input
                type="tel"
                className={CLASE_CAMPO}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                autoComplete="tel"
              />
            </label>
            <label className="block text-sm font-medium text-zinc-300">
              Dirección
              <input
                className={CLASE_CAMPO}
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                autoComplete="street-address"
              />
            </label>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            El número familiar se asignará automáticamente.
          </p>
        </section>

        <section className="py-6">
          <div className="mb-4">
            <h3 className="border-l-2 border-[var(--accent-button)] pl-3 text-lg font-semibold">
              Seguimiento de Niño sano
            </h3>
            <p className="mt-1 pl-4 text-xs text-zinc-500">
              Puedes registrar una o varias acreditaciones para esta familia.
            </p>
          </div>

          <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium text-zinc-200">
            <input
              type="checkbox"
              checked={ninoSano}
              onChange={(e) => {
                setNinoSano(e.target.checked);
                if (!e.target.checked) {
                  setNinoSanoAcreditado(false);
                  setFechaInicioAcreditacionNinoSano("");
                  setAcreditacionesAdicionalesNinoSano([]);
                }
              }}
              className="h-4 w-4 accent-sky-600"
            />
            Incluir seguimiento de Niño sano
          </label>

          {ninoSano && (
            <div className="mt-5">
              <p className="mb-3 text-xs text-zinc-500">
                El plazo de cada acreditación se calcula a dos meses desde su
                fecha de inicio.
              </p>
              <div className="divide-y divide-zinc-700 border-y border-zinc-700">
                <div className="grid gap-3 py-4 sm:grid-cols-[minmax(12rem,1fr)_minmax(14rem,1.5fr)_2rem] sm:items-center">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-zinc-100">
                      Acreditación 1
                    </span>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={ninoSanoAcreditado}
                        onChange={(e) =>
                          setNinoSanoAcreditado(e.target.checked)
                        }
                        className="h-4 w-4 accent-emerald-600"
                      />
                      Lista
                    </label>
                  </div>
                  <label className="block text-sm text-zinc-300">
                    Fecha de inicio
                    <input
                      type="date"
                      value={fechaInicioAcreditacionNinoSano}
                      onChange={(e) =>
                        setFechaInicioAcreditacionNinoSano(e.target.value)
                      }
                      onClick={(e) => e.currentTarget.showPicker?.()}
                      style={{ colorScheme: "dark" }}
                      className={CLASE_CAMPO}
                      required={!ninoSanoAcreditado}
                    />
                  </label>
                  <span aria-hidden="true" className="hidden sm:block" />
                </div>
                {acreditacionesAdicionalesNinoSano.map(
                  (acreditacion, indice) => (
                    <div
                      key={indice}
                      className="grid gap-3 py-4 sm:grid-cols-[minmax(12rem,1fr)_minmax(14rem,1.5fr)_2rem] sm:items-center"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-zinc-100">
                          Acreditación {indice + 2}
                        </span>
                        <div className="flex items-center gap-3">
                          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                            <input
                              type="checkbox"
                              checked={acreditacion.acreditada}
                              onChange={(event) =>
                                setAcreditacionesAdicionalesNinoSano(
                                  (actuales) =>
                                    actuales.map((actual, actualIndice) =>
                                      actualIndice === indice
                                        ? {
                                            ...actual,
                                            acreditada: event.target.checked,
                                          }
                                        : actual
                                    )
                                )
                              }
                              className="h-4 w-4 accent-emerald-600"
                            />
                            Lista
                          </label>
                          <button
                            type="button"
                            aria-label={`Quitar acreditación ${indice + 2}`}
                            onClick={() =>
                              setAcreditacionesAdicionalesNinoSano((actuales) =>
                                actuales.filter(
                                  (_, actualIndice) => actualIndice !== indice
                                )
                              )
                            }
                            className="!border-0 !bg-transparent !p-1 !text-zinc-400 !shadow-none hover:!text-red-300"
                          >
                            <X size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <label className="block text-sm text-zinc-300">
                        Fecha de inicio
                        <input
                          type="date"
                          value={acreditacion.fechaInicio}
                          onChange={(event) =>
                            setAcreditacionesAdicionalesNinoSano((actuales) =>
                              actuales.map((actual, actualIndice) =>
                                actualIndice === indice
                                  ? {
                                      ...actual,
                                      fechaInicio: event.target.value,
                                    }
                                  : actual
                              )
                            )
                          }
                          onClick={(event) =>
                            event.currentTarget.showPicker?.()
                          }
                          style={{ colorScheme: "dark" }}
                          className={CLASE_CAMPO}
                          required
                        />
                      </label>
                      <span aria-hidden="true" className="hidden sm:block" />
                    </div>
                  )
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  setAcreditacionesAdicionalesNinoSano((actuales) => [
                    ...actuales,
                    { fechaInicio: "", acreditada: false },
                  ])
                }
                className="mt-3 inline-flex items-center gap-2 !border-0 !bg-transparent !px-0 !py-1 !text-sm !font-medium !text-sky-300 !shadow-none hover:!text-sky-200"
              >
                <Plus size={16} aria-hidden="true" />
                Agregar acreditación
              </button>
            </div>
          )}
        </section>

        <section className="py-6">
          <div className="mb-5">
            <h3 className="border-l-2 border-[var(--accent-button)] pl-3 text-lg font-semibold">
              Ingreso y programación
            </h3>
            <p className="mt-1 pl-4 text-xs text-zinc-500">
              Define desde cuándo comienza el acompañamiento.
            </p>
          </div>
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-zinc-300">
              Fecha de ingreso <span className="text-sky-300">*</span>
              <input
                type="date"
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
                onClick={(e) => e.currentTarget.showPicker?.()}
                style={{ colorScheme: "dark" }}
                className={CLASE_CAMPO}
                required
              />
            </label>
            <label className="block text-sm font-medium text-zinc-300">
              Primer mes de visita ASL
              <select
                value={primerMesASL}
                onChange={(e) => {
                  const valor = e.target.value;
                  setPrimerMesASL(valor === "4" ? 4 : valor === "6" ? 6 : 5);
                }}
                className={CLASE_CAMPO}
              >
                <option value={4}>Mes 4 (predeterminado)</option>
                <option value={5}>Mes 5</option>
                <option value={6}>Mes 6</option>
              </select>
            </label>
          </div>
        </section>

        {mensaje && (
          <p
            role={esError ? "alert" : "status"}
            className={`border-l-2 px-4 py-3 text-sm ${
              esError
                ? "border-red-500 bg-red-950/20 text-red-300"
                : "border-emerald-500 bg-emerald-950/20 text-emerald-300"
            }`}
          >
            {mensaje}
          </p>
        )}

        <button
          type="submit"
          disabled={guardando}
          className="mt-5 inline-flex items-center justify-center gap-2 border border-[var(--accent-button)] bg-[var(--accent-button)] px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
        >
          {guardando ? "Registrando…" : "Registrar familia"}
        </button>
      </form>
    </section>
  );
}

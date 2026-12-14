
import { useState } from "react";
import { guardarFamilia } from "../utils/familias";

export default function FamiliaForm() {
  const [nombre, setNombre] = useState("");
  const [representante, setRepresentante] = useState("");
  const [idExterno, setIdExterno] = useState("");
  const [numeroCohorte, setNumeroCohorte] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [esError, setEsError] = useState(false);
  const [fechaInicio, setFechaInicio] = useState("");
  const [primerMesASL, setPrimerMesASL] = useState<4 | 5 | 6>(5);
  const [ninoSano, setNinoSano] = useState(false);
  const [ninoSanoAcreditado, setNinoSanoAcreditado] = useState(false);
  const [fechaInicioAcreditacionNinoSano, setFechaInicioAcreditacionNinoSano] =
    useState("");

  
    const registrarFamilia = async (e: React.FormEvent) => {
    e.preventDefault();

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
        fechaInicioAcreditacionNinoSano:
          ninoSano && !ninoSanoAcreditado
            ? fechaInicioAcreditacionNinoSano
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
        setFechaInicio("");
        setPrimerMesASL(5);
    } catch (error) {
        const mensaje =
        error instanceof Error ? error.message : String(error);

        setMensaje("No se pudo guardar: " + mensaje);
        setEsError(true);
    }
    };


  return (
    <section className="mx-auto max-w-4xl p-6 text-white">
      <header className="mb-6">
        <h2 className="border-l-2 border-[var(--accent-button)] pl-3 text-xl font-bold">
          Registrar familia
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          Completa la información y la programación inicial de la familia.
        </p>
      </header>

      <form onSubmit={registrarFamilia} className="space-y-4">
        <section className="border border-zinc-700 bg-zinc-900 p-4">
          <h3 className="mb-4 border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold">
            Datos familiares
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm text-zinc-300">
              Nombre de la familia
              <input
                className="block w-full border border-zinc-700 bg-zinc-800 p-2 text-white"
                placeholder="Ej. Familia González"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
              />
            </label>
            <label className="space-y-1 text-sm text-zinc-300">
              Representante familiar
              <input
                className="block w-full border border-zinc-700 bg-zinc-800 p-2 text-white"
                value={representante}
                onChange={(e) => setRepresentante(e.target.value)}
                required
              />
            </label>
            <label className="space-y-1 text-sm text-zinc-300">
              ID de familia en la planilla
              <input
                className="block w-full border border-zinc-700 bg-zinc-800 p-2 text-white"
                value={idExterno}
                onChange={(e) => setIdExterno(e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm text-zinc-300">
              N.º de cohorte
              <input
                className="block w-full border border-zinc-700 bg-zinc-800 p-2 text-white"
                value={numeroCohorte}
                onChange={(e) => setNumeroCohorte(e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm text-zinc-300">
              Teléfono
              <input
                className="block w-full border border-zinc-700 bg-zinc-800 p-2 text-white"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm text-zinc-300">
              Dirección
              <input
                className="block w-full border border-zinc-700 bg-zinc-800 p-2 text-white"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
              />
            </label>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            El número familiar se asignará automáticamente.
          </p>
        </section>

        <section className="border border-zinc-700 bg-zinc-900 p-4">
          <h3 className="mb-4 border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold">
            Seguimiento de Niño sano
          </h3>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={ninoSano}
              onChange={(e) => {
                setNinoSano(e.target.checked);
                if (!e.target.checked) {
                  setNinoSanoAcreditado(false);
                  setFechaInicioAcreditacionNinoSano("");
                }
              }}
              className="h-4 w-4 accent-sky-600"
            />
            Niño sano
          </label>

          {ninoSano && (
            <div className="mt-4 space-y-4 border-l-2 border-zinc-700 pl-4">
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={ninoSanoAcreditado}
                  onChange={(e) => setNinoSanoAcreditado(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                Acreditación lista
              </label>
              {!ninoSanoAcreditado && (
                <label className="block space-y-1 text-sm text-zinc-300">
                  Inicio del período de acreditación
                  <input
                    type="date"
                    value={fechaInicioAcreditacionNinoSano}
                    onChange={(e) =>
                      setFechaInicioAcreditacionNinoSano(e.target.value)
                    }
                    onClick={(e) => e.currentTarget.showPicker?.()}
                    style={{ colorScheme: "dark" }}
                    className="block w-full cursor-pointer border border-zinc-700 bg-zinc-800 p-2 text-white"
                    required
                  />
                  <span className="block text-xs text-zinc-500">
                    La fecha límite se calculará automáticamente a dos meses.
                  </span>
                </label>
              )}
            </div>
          )}
        </section>

        <section className="border border-zinc-700 bg-zinc-900 p-4">
          <h3 className="mb-4 border-l-2 border-[var(--accent-button)] pl-3 text-lg font-bold">
            Ingreso y programación
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm text-zinc-300">
              Fecha de ingreso
              <input
                type="date"
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
                onClick={(e) => e.currentTarget.showPicker?.()}
                style={{ colorScheme: "dark" }}
                className="block w-full cursor-pointer border border-zinc-700 bg-zinc-800 p-2 text-white"
                required
              />
            </label>
            <label className="space-y-1 text-sm text-zinc-300">
              Primer mes de visita ASL
              <select
                value={primerMesASL}
                onChange={(e) => {
                  const valor = e.target.value;
                  setPrimerMesASL(valor === "4" ? 4 : valor === "6" ? 6 : 5);
                }}
                className="block w-full border border-zinc-700 bg-zinc-800 p-2 text-white"
              >
                <option value={4}>Mes 4</option>
                <option value={5}>Mes 5 (predeterminado)</option>
                <option value={6}>Mes 6</option>
              </select>
            </label>
          </div>
        </section>

        {mensaje && (
          <p
            role="status"
            className={`border-l-2 p-3 text-sm ${
              esError
                ? "border-red-500 bg-red-950/30 text-red-300"
                : "border-emerald-500 bg-emerald-950/30 text-emerald-300"
            }`}
          >
            {mensaje}
          </p>
        )}

        <button
          type="submit"
          className="border border-[var(--accent-button)] bg-[var(--accent-button)] px-5 py-2 font-semibold text-white hover:brightness-110"
        >
          Registrar familia
        </button>
      </form>
    </section>
  );
}

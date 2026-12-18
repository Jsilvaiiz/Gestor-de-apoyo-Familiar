
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { open } from "@tauri-apps/api/shell";
import {
  CalendarDays,
  Cloud,
  FileSpreadsheet,
  Menu,
  RefreshCw,
  Settings,
  TriangleAlert,
} from "lucide-react";
import SnippetAlertas from "./SnippetAlertas";
import SnippetAlertasNinoSano from "./SnippetAlertasNinoSano";
import type { Vista } from "./BarraLateral";
import type { SesionProgramada } from "../utils/rutaRegular";
import {
  conectarPlanillaLocal,
  escucharEstadoPlanillaLocal,
  obtenerRutaPlanillaLocal,
  revisarCambiosPlanillaLocal,
  resolverConflictoPlanilla,
  sincronizarPlanillaDesdeApp,
  type ActualizacionPlanillaLocal,
} from "../utils/planillaLocal";
import {
  conectarGoogleSheets,
  describirResultadoGoogle,
  desconectarGoogleSheets,
  escucharEstadoGoogleSheets,
  obtenerConfiguracionGoogleSheets,
  sincronizarGoogleSheets,
  type ActualizacionGoogleSheets,
  type ConfiguracionGoogleSheets,
} from "../utils/googleSheets";
import {
  guardarFondoCortina,
  obtenerFondoCortina,
  quitarFondoCortina,
} from "../utils/fondoCortina";

interface NavbarProps {
  usuarioActivo: string;
  onCerrarSesion: () => void;
  tiempoBloqueoMinutos: number;
  onCambiarTiempoBloqueo: (minutos: number) => void;
  errorConfiguracion: string;
  vistaActual: Vista;
  barraLateralAbierta: boolean;
  fechaSeleccionada: Date;
  onAbrirBarraLateral: () => void;
  onCambiarVista: (vista: Vista) => void;
  onVolverAHoy: () => void;
  onIrASesion: (sesion: SesionProgramada) => void;
  onIrARecordatorio: (fecha: Date) => void;
  onSeleccionarFamilia: (familiaId: string) => void;
}

export function Navbar({
  usuarioActivo,
  onCerrarSesion,
  tiempoBloqueoMinutos,
  onCambiarTiempoBloqueo,
  errorConfiguracion,
  vistaActual,
  barraLateralAbierta,
  fechaSeleccionada,
  onAbrirBarraLateral,
  onCambiarVista,
  onVolverAHoy,
  onIrASesion,
  onIrARecordatorio,
  onSeleccionarFamilia,
}: NavbarProps) {
  const [configuracionAbierta, setConfiguracionAbierta] = useState(false);
  const [rutaPlanilla, setRutaPlanilla] = useState(obtenerRutaPlanillaLocal);
  const [estadoInicialGoogle] = useState(() => {
    try {
      const configuracion = obtenerConfiguracionGoogleSheets();
      return {
        configuracion,
        estado: {
          estado: configuracion ? "sincronizado" : "sin-conectar",
          mensaje: configuracion
            ? "Conectado a Google Sheets. La sincronización automática está activa."
            : "No hay una hoja de Google Sheets conectada.",
        } as ActualizacionGoogleSheets,
      };
    } catch (error) {
      return {
        configuracion: null,
        estado: {
          estado: "error",
          mensaje: `No se pudo leer la configuración de Google Sheets: ${String(error)}`,
        } as ActualizacionGoogleSheets,
      };
    }
  });
  const [configuracionGoogle, setConfiguracionGoogle] =
    useState<ConfiguracionGoogleSheets | null>(
      estadoInicialGoogle.configuracion
    );
  const [clientIdGoogle, setClientIdGoogle] = useState(
    estadoInicialGoogle.configuracion?.clientId ?? ""
  );
  const [clientSecretGoogle, setClientSecretGoogle] = useState("");
  const [spreadsheetGoogle, setSpreadsheetGoogle] = useState(
    estadoInicialGoogle.configuracion?.spreadsheetId ?? ""
  );
  const [estadoGoogle, setEstadoGoogle] = useState(estadoInicialGoogle.estado);
  const [fondoCortina, setFondoCortina] = useState<string | null>(null);
  const [mensajeFondoCortina, setMensajeFondoCortina] = useState("");
  const [errorFondoCortina, setErrorFondoCortina] = useState(false);
  const [estadoPlanilla, setEstadoPlanilla] =
    useState<ActualizacionPlanillaLocal>({
      estado: rutaPlanilla ? "sincronizado" : "sin-conectar",
      mensaje: rutaPlanilla
        ? "Planilla local conectada."
        : "No hay una planilla local conectada.",
    });
  const configuracionRef = useRef<HTMLDivElement>(null);
  const configuracionBotonRef = useRef<HTMLButtonElement>(null);
  const archivoFondoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      setFondoCortina(obtenerFondoCortina());
    } catch (error) {
      setMensajeFondoCortina(
        `No se pudo leer el fondo guardado: ${String(error)}`
      );
      setErrorFondoCortina(true);
    }
  }, []);

  useEffect(() => {
    return escucharEstadoPlanillaLocal(setEstadoPlanilla);
  }, []);

  useEffect(() => {
    return escucharEstadoGoogleSheets(setEstadoGoogle);
  }, []);

  useEffect(() => {
    if (!configuracionAbierta) return;

    const cerrarAlHacerClickFuera = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !configuracionRef.current?.contains(event.target)
      ) {
        setConfiguracionAbierta(false);
      }
    };
    const cerrarConEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConfiguracionAbierta(false);
        configuracionBotonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", cerrarAlHacerClickFuera);
    document.addEventListener("keydown", cerrarConEscape);
    return () => {
      document.removeEventListener("pointerdown", cerrarAlHacerClickFuera);
      document.removeEventListener("keydown", cerrarConEscape);
    };
  }, [configuracionAbierta]);

  async function seleccionarPlanillaLocal() {
    try {
      const resultado = await conectarPlanillaLocal();
      if (resultado) setRutaPlanilla(resultado.ruta);
    } catch (error) {
      setEstadoPlanilla({
        estado: "error",
        mensaje: `No se pudo conectar la planilla: ${String(error)}`,
      });
    }
  }

  async function sincronizarAhora() {
    try {
      await revisarPlanilla();
      await sincronizarPlanillaDesdeApp();
    } catch (error) {
      setEstadoPlanilla({
        estado: "error",
        mensaje: `No se pudo sincronizar: ${String(error)}`,
      });
    }
  }

  async function conectarGoogle() {
    try {
      setEstadoGoogle({
        estado: "sincronizando",
        mensaje: "Abriendo la autorización de Google…",
      });
      const configuracion = await conectarGoogleSheets(
        clientIdGoogle,
        spreadsheetGoogle,
        clientSecretGoogle
      );
      setConfiguracionGoogle(configuracion);
      setSpreadsheetGoogle(configuracion.spreadsheetId);
      setClientSecretGoogle("");
      setEstadoGoogle({
        estado: "sincronizando",
        mensaje: "Autorización completada. Sincronizando la hoja…",
      });
      const resultado = await sincronizarGoogleSheets();
      setEstadoGoogle({
        estado: "sincronizado",
        mensaje: describirResultadoGoogle(resultado),
      });
    } catch (error) {
      setEstadoGoogle({
        estado: "error",
        mensaje: `No se pudo conectar o sincronizar Google Sheets: ${String(error)}`,
      });
    }
  }

  async function sincronizarGoogleAhora() {
    try {
      setEstadoGoogle({
        estado: "sincronizando",
        mensaje: "Actualizando Google Sheets…",
      });
      const resultado = await sincronizarGoogleSheets();
      setEstadoGoogle({
        estado: "sincronizado",
        mensaje: describirResultadoGoogle(resultado),
      });
    } catch (error) {
      setEstadoGoogle({
        estado: "error",
        mensaje: `No se pudo sincronizar Google Sheets: ${String(error)}`,
      });
    }
  }

  async function abrirHojaGoogle() {
    if (!configuracionGoogle) return;
    try {
      await open(
        `https://docs.google.com/spreadsheets/d/${configuracionGoogle.spreadsheetId}/edit`
      );
    } catch (error) {
      setEstadoGoogle({
        estado: "error",
        mensaje: `No se pudo abrir la hoja configurada: ${String(error)}`,
      });
    }
  }

  async function desconectarGoogle() {
    try {
      await desconectarGoogleSheets();
      setConfiguracionGoogle(null);
      setEstadoGoogle({
        estado: "sin-conectar",
        mensaje: "Google Sheets desconectado.",
      });
    } catch (error) {
      setConfiguracionGoogle(null);
      setEstadoGoogle({
        estado: "error",
        mensaje: `No se pudo revocar el acceso de Google: ${String(error)}`,
      });
    }
  }

  async function seleccionarFondoCortina(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const input = event.currentTarget;
    const archivo = input.files?.[0];
    if (!archivo) return;

    setMensajeFondoCortina("Preparando imagen…");
    setErrorFondoCortina(false);
    try {
      const fondo = await guardarFondoCortina(archivo);
      setFondoCortina(fondo);
      setMensajeFondoCortina("Fondo guardado en este dispositivo.");
    } catch (error) {
      setMensajeFondoCortina(String(error));
      setErrorFondoCortina(true);
    } finally {
      input.value = "";
    }
  }

  function quitarFondoSeleccionado() {
    try {
      quitarFondoCortina();
      setFondoCortina(null);
      setMensajeFondoCortina("Se restauró el fondo predeterminado.");
      setErrorFondoCortina(false);
    } catch (error) {
      setMensajeFondoCortina(
        `No se pudo quitar el fondo guardado: ${String(error)}`
      );
      setErrorFondoCortina(true);
    }
  }

  async function revisarPlanilla() {
    await revisarCambiosPlanillaLocal();
  }

  async function resolverConflicto(version: "app" | "excel") {
    try {
      await resolverConflictoPlanilla(version);
    } catch (error) {
      setEstadoPlanilla({
        estado: "error",
        mensaje: `No se pudo resolver el conflicto: ${String(error)}`,
      });
    }
  }

  const formatoFecha = (fecha: Date) => {
    const dia = fecha.getDate();

    const mes = fecha.toLocaleDateString("es-CL", {
      month: "long",
    });

    const anio = fecha.getFullYear();

    return `${dia} de ${mes} de ${anio}`;
  };

  const fechaActual = formatoFecha(new Date());
  const fechaElegida = formatoFecha(fechaSeleccionada);
  const nombreVista: Record<Vista, string> = {
    calendario: "Calendario",
    FamiliaList: "Familias",
    FamiliaDetalle: "Ficha familiar",
    FamiliaForm: "Registrar familias",
    MapaFamilias: "Mapa de reuniones",
    AdministradorEtiquetas: "Administrar etiquetas",
    VisitasList: "Lista de visitas",
  };

  return (
    <nav className="grid w-full shrink-0 grid-cols-3 items-center gap-3 !rounded-none bg-neutral-900 px-5 py-3 text-white">

      <div className="flex min-w-0 items-center gap-2 text-left">
        <button
          type="button"
          onClick={onAbrirBarraLateral}
          aria-label="Abrir navegación"
          aria-expanded={barraLateralAbierta}
          aria-haspopup="dialog"
          title="Abrir navegación"
          className="!border-0 !bg-transparent !p-2 !shadow-none text-zinc-300 hover:text-white min-[1100px]:hidden"
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => {
            onVolverAHoy();
          }}
          title="Volver al calendario de hoy"
          className="!bg-transparent !border-0 !shadow-none text-left"
        >
          <span className="block truncate text-sm font-semibold text-white">
            {nombreVista[vistaActual]}
          </span>

          <span className="block truncate text-xs capitalize text-zinc-400">
            {fechaActual}
          </span>
        </button>
        <SnippetAlertas
          onSeleccionarSesion={onIrASesion}
          onSeleccionarRecordatorio={onIrARecordatorio}
        />
        <SnippetAlertasNinoSano
          onSeleccionarFamilia={onSeleccionarFamilia}
        />
      </div>

      <div className="min-w-0 text-center">
        <span className="block text-xs text-zinc-400">
          Fecha seleccionada
        </span>

        <span className="block text-sm font-semibold capitalize">
          {fechaElegida}
        </span>
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onCambiarVista("calendario")}
          aria-label="Ir al calendario"
          title="Calendario"
          className="!border-0 !bg-transparent !p-2 !shadow-none text-zinc-300 hover:text-white"
        >
          <CalendarDays size={18} aria-hidden="true" />
        </button>
        {rutaPlanilla && (
          <span
            title={estadoPlanilla.mensaje}
            aria-label={estadoPlanilla.mensaje}
            className="inline-flex items-center text-zinc-300"
          >
            {estadoPlanilla.estado === "conflicto" ? (
              <TriangleAlert size={17} aria-hidden="true" />
            ) : estadoPlanilla.estado === "sincronizando" ? (
              <RefreshCw size={17} className="animate-spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet size={17} aria-hidden="true" />
            )}
            {configuracionGoogle && (
              <span
                title={estadoGoogle.mensaje}
                aria-label={estadoGoogle.mensaje}
                className="inline-flex items-center text-zinc-300"
              >
                <Cloud size={17} aria-hidden="true" />
              </span>
            )}
          </span>
        )}
        <div className="relative" ref={configuracionRef}>
          <button
            ref={configuracionBotonRef}
            type="button"
            onClick={() => setConfiguracionAbierta((abierta) => !abierta)}
            aria-label="Configuración de usuario"
            aria-expanded={configuracionAbierta}
            aria-haspopup="dialog"
            title="Configuración de usuario"
            className="!border-0 !bg-transparent !p-2 !shadow-none text-zinc-300 hover:text-white"
          >
            <Settings size={18} aria-hidden="true" />
          </button>
          {configuracionAbierta && (
            <div
              role="dialog"
              aria-label="Configuración de usuario"
              className="absolute right-0 top-full z-50 mt-2 max-h-[85vh] w-80 overflow-y-auto rounded-lg border border-zinc-700 bg-neutral-900 p-4 text-left shadow-xl"
            >
              <h2 className="text-sm font-semibold text-white">
                Configuración de usuario
              </h2>
              <span className="block text-xs text-zinc-400">
                Sesión iniciada como
              </span>
              <span className="mt-1 block truncate text-sm font-medium text-white">
                {usuarioActivo}
              </span>
              <div className="my-3 border-t border-zinc-700" />
              <h2 className="mb-2 text-sm font-semibold text-white">
                Configuración de sistema
              </h2>
              <label
                htmlFor="tiempo-bloqueo-inactividad"
                className="mb-1 block text-xs text-zinc-400"
              >
                Bloquear tras inactividad
              </label>
              <select
                id="tiempo-bloqueo-inactividad"
                className="selector-tiempo-bloqueo w-full text-sm"
                value={tiempoBloqueoMinutos}
                onChange={(event) =>
                  onCambiarTiempoBloqueo(Number(event.target.value))
                }
              >
                <option value={1}>1 minuto</option>
                <option value={2}>2 minutos (predeterminado)</option>
                <option value={5}>5 minutos</option>
                <option value={10}>10 minutos</option>
                <option value={15}>15 minutos</option>
                <option value={30}>30 minutos</option>
              </select>
              <div className="my-3 border-t border-zinc-700" />
              <h2 className="mb-1 text-sm font-semibold text-white">
                Fondo de pantalla
              </h2>
              <p className="mb-3 text-xs leading-relaxed text-zinc-400">
                Se muestra en la pantalla inicial y al bloquearse la app. La
                imagen se guarda solo en este dispositivo.
              </p>
              <input
                ref={archivoFondoRef}
                id="fondo-cortina"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => void seleccionarFondoCortina(event)}
              />
              <div className="mb-2 flex items-center gap-3">
                <div
                  aria-label={
                    fondoCortina
                      ? "Vista previa del fondo seleccionado"
                      : "Vista previa del fondo predeterminado"
                  }
                  className="h-12 w-20 shrink-0 border border-zinc-700 bg-[radial-gradient(ellipse_at_50%_35%,rgba(34,52,72,0.8),#090e16)] bg-cover bg-center"
                  style={
                    fondoCortina
                      ? { backgroundImage: `url("${fondoCortina}")` }
                      : undefined
                  }
                />
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  <button
                    type="button"
                    onClick={() => archivoFondoRef.current?.click()}
                    className="!border-0 !bg-transparent !px-1 !py-1 !text-left !text-xs !text-sky-300 !shadow-none hover:!text-white"
                  >
                    {fondoCortina ? "Cambiar imagen" : "Elegir imagen"}
                  </button>
                  {fondoCortina && (
                    <button
                      type="button"
                      onClick={quitarFondoSeleccionado}
                      className="!border-0 !bg-transparent !px-1 !py-1 !text-left !text-xs !text-zinc-400 !shadow-none hover:!text-white"
                    >
                      Quitar fondo
                    </button>
                  )}
                </div>
              </div>
              {mensajeFondoCortina && (
                <p
                  role={errorFondoCortina ? "alert" : "status"}
                  className={`mb-2 text-xs ${
                    errorFondoCortina ? "text-red-300" : "text-zinc-400"
                  }`}
                >
                  {mensajeFondoCortina}
                </p>
              )}
              <div className="my-3 border-t border-zinc-700" />
              <h2 className="mb-2 text-sm font-semibold text-white">
                Planilla local
              </h2>
              {rutaPlanilla && (
                <p className="mb-2 break-all text-xs text-zinc-400">
                  {rutaPlanilla}
                </p>
              )}
              <p
                role={estadoPlanilla.estado === "error" ? "alert" : "status"}
                className={`mb-2 text-xs ${
                  estadoPlanilla.estado === "error" ||
                  estadoPlanilla.estado === "conflicto"
                    ? "text-amber-300"
                    : "text-zinc-400"
                }`}
              >
                {estadoPlanilla.mensaje}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void seleccionarPlanillaLocal()}
                  className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-sky-300 hover:text-white"
                >
                  {rutaPlanilla ? "Cambiar archivo" : "Conectar Excel local"}
                </button>
                {rutaPlanilla && (
                  <button
                    type="button"
                    onClick={() => void sincronizarAhora()}
                    className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-sky-300 hover:text-white"
                  >
                    Sincronizar ahora
                  </button>
                )}
              </div>
              {estadoPlanilla.estado === "conflicto" && (
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void resolverConflicto("app")}
                    className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-sky-300 hover:text-white"
                  >
                    Conservar app
                  </button>
                  <button
                    type="button"
                    onClick={() => void resolverConflicto("excel")}
                    className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-sky-300 hover:text-white"
                  >
                    Conservar Excel
                  </button>
                </div>
              )}
              <div className="my-3 border-t border-zinc-700" />
              <h2 className="mb-2 text-sm font-semibold text-white">
                Google Sheets
              </h2>
              <label className="mb-1 block text-xs text-zinc-400" htmlFor="google-oauth-client-id">
                OAuth Client ID (aplicación de escritorio)
              </label>
              <input
                id="google-oauth-client-id"
                type="text"
                value={clientIdGoogle}
                onChange={(event) => setClientIdGoogle(event.target.value)}
                placeholder="…apps.googleusercontent.com"
                autoComplete="off"
                className="mb-2 w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-white"
              />
              <label
                className="mb-1 block text-xs text-zinc-400"
                htmlFor="google-oauth-client-secret"
              >
                Client Secret (si Google lo exige)
              </label>
              <input
                id="google-oauth-client-secret"
                type="password"
                value={clientSecretGoogle}
                onChange={(event) => setClientSecretGoogle(event.target.value)}
                placeholder={
                  configuracionGoogle?.clientSecretCifrado
                    ? "Secreto guardado cifrado; deja vacío para reutilizarlo"
                    : "Opcional"
                }
                autoComplete="new-password"
                className="mb-2 w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-white"
              />
              <label className="mb-1 block text-xs text-zinc-400" htmlFor="google-spreadsheet-id">
                Enlace o ID de la hoja de cálculo
              </label>
              <input
                id="google-spreadsheet-id"
                type="text"
                value={spreadsheetGoogle}
                onChange={(event) => setSpreadsheetGoogle(event.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/…"
                autoComplete="off"
                className="mb-2 w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-white"
              />
              <p
                role={estadoGoogle.estado === "error" ? "alert" : "status"}
                className={`mb-2 text-xs ${
                  estadoGoogle.estado === "error"
                    ? "text-red-300"
                    : "text-zinc-400"
                }`}
              >
                {estadoGoogle.mensaje}
              </p>
              <p className="mb-2 text-[10px] leading-relaxed text-zinc-500">
                La app enviará datos familiares a Google. OAuth concede acceso
                de edición a las hojas de cálculo de la cuenta; la app solo usa
                el ID configurado. Sincroniza mientras esté abierta. La hoja
                debe incluir “EJES” y “En Acompañamiento{" "}
                {new Date().getFullYear()} con la estructura actual.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={estadoGoogle.estado === "sincronizando"}
                  onClick={() => void conectarGoogle()}
                  className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-sky-300 hover:text-white disabled:opacity-50"
                >
                  {configuracionGoogle ? "Cambiar conexión" : "Autorizar y conectar"}
                </button>
                {configuracionGoogle && (
                  <>
                    <button
                      type="button"
                      disabled={estadoGoogle.estado === "sincronizando"}
                      onClick={() => void sincronizarGoogleAhora()}
                      className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-sky-300 hover:text-white disabled:opacity-50"
                    >
                      Sincronizar ahora
                    </button>
                    <button
                      type="button"
                      onClick={() => void abrirHojaGoogle()}
                      className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-sky-300 hover:text-white"
                    >
                      Abrir hoja configurada
                    </button>
                    <button
                      type="button"
                      disabled={estadoGoogle.estado === "sincronizando"}
                      onClick={() => void desconectarGoogle()}
                      className="!border-0 !bg-transparent !px-1 !py-1 !text-left !shadow-none text-xs text-zinc-400 hover:text-white disabled:opacity-50"
                    >
                      Desconectar
                    </button>
                  </>
                )}
              </div>
              {errorConfiguracion && (
                <p role="alert" className="mt-2 text-xs text-red-300">
                  {errorConfiguracion}
                </p>
              )}
              <div className="my-3 border-t border-zinc-700" />
              <button
                type="button"
                onClick={() => {
                  setConfiguracionAbierta(false);
                  onCerrarSesion();
                }}
                className="!w-full !border-0 !bg-transparent !px-2 !py-2 !text-left !shadow-none text-sm text-zinc-300 hover:text-white"
              >
                Cerrar sesión
              </button>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}

export default Navbar;

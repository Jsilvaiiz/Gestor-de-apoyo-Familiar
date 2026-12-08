
import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  Menu,
  Settings,
} from "lucide-react";
import SnippetAlertas from "./SnippetAlertas";
import SnippetAlertasNinoSano from "./SnippetAlertasNinoSano";
import type { Vista } from "./BarraLateral";
import type { SesionProgramada } from "../utils/rutaRegular";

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
  const configuracionRef = useRef<HTMLDivElement>(null);
  const configuracionBotonRef = useRef<HTMLButtonElement>(null);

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
              className="absolute right-0 top-full z-50 mt-2 w-64 rounded-lg border border-zinc-700 bg-neutral-900 p-4 text-left shadow-xl"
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

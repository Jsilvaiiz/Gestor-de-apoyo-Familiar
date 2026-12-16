import {useEffect} from "react";
import {CalendarDays, Tags, Users, UserPlus, X} from "lucide-react";
import VisitasList from "./VisitasList";
import type {SesionProgramada} from "../utils/rutaRegular";

export type Vista =
  | "calendario"
  | "FamiliaList"
  | "FamiliaDetalle"
  | "FamiliaForm"
  | "AdministradorEtiquetas"
  | "VisitasList"
  | "GoogleSheets";

interface BarraLateralProps {
  abierta: boolean;
  anchoFlexible: boolean;
  vistaActual: Vista;
  familiasSeleccionadas: string[] | null;
  onCambiarVista: (vista: Vista) => void;
  onCerrar: () => void;
  onIrASesion: (sesion: SesionProgramada) => void;
}

export default function BarraLateral({
  abierta,
  anchoFlexible,
  vistaActual,
  familiasSeleccionadas,
  onCambiarVista,
  onCerrar,
  onIrASesion,
}: BarraLateralProps) {
  useEffect(() => {
    if (!abierta) return;

    function cerrarConEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onCerrar();
    }

    document.addEventListener("keydown", cerrarConEscape);
    return () => document.removeEventListener("keydown", cerrarConEscape);
  }, [abierta, onCerrar]);

  const estiloOpcion = (vista: Vista) =>
    `flex w-full items-center gap-3 !border-0 !px-3 !py-2.5 !text-left !shadow-none ${
      vistaActual === vista ||
      (vista === "FamiliaList" && vistaActual === "FamiliaDetalle")
        ? "!bg-zinc-800 text-white"
        : "!bg-transparent text-zinc-300 hover:!bg-zinc-800 hover:text-white"
    }`;

  function elegirVista(vista: Vista) {
    onCambiarVista(vista);
    onCerrar();
  }

  return (
    <div
      className={`${
        abierta ? "fixed inset-0 z-[90] bg-black/60" : "hidden"
      } min-[1100px]:relative min-[1100px]:inset-auto min-[1100px]:z-auto min-[1100px]:block min-[1100px]:h-full min-[1100px]:w-72 min-[1100px]:shrink-0 min-[1100px]:bg-transparent ${
        anchoFlexible ? "min-[1100px]:min-w-0 min-[1100px]:flex-1" : ""
      }`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCerrar();
      }}
    >
      <aside
        className="sidebar-shell flex h-full min-h-0 w-72 max-w-[85vw] min-w-0 flex-col overflow-hidden bg-neutral-900 p-4 text-white shadow-2xl min-[1100px]:w-full min-[1100px]:max-w-none min-[1100px]:shadow-none"
        role={abierta ? "dialog" : undefined}
        aria-modal={abierta ? true : undefined}
        aria-label="Navegación principal"
      >
        <div className="mb-5 flex items-center justify-between border-b border-zinc-700 pb-3">
          <h2 className="sidebar-label text-sm font-semibold">Navegación</h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar menú"
            className="!border-0 !bg-transparent !p-2 !shadow-none text-zinc-400 hover:text-white min-[1100px]:hidden"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <section className="flex min-h-0 flex-1 flex-col">
          <h3 className="sidebar-label mb-2 px-3 text-xs font-medium uppercase tracking-wide text-zinc-500">
            Visitas
          </h3>
          <VisitasList
            compact
            familiasSeleccionadas={familiasSeleccionadas}
            onSeleccionarSesion={(sesion) => {
              onIrASesion(sesion);
              onCerrar();
            }}
          />
        </section>

        <section className="mt-6 shrink-0 border-t border-zinc-700 pt-4">
          <h3 className="sidebar-label mb-2 px-3 text-xs font-medium uppercase tracking-wide text-zinc-500">
            Otros componentes
          </h3>
          <button
            type="button"
            onClick={() => elegirVista("calendario")}
            title="Calendario"
            className={`sidebar-menu-option ${estiloOpcion("calendario")}`}
          >
            <CalendarDays size={18} aria-hidden="true" />
            <span className="sidebar-label">Calendario</span>
          </button>
          <button
            type="button"
            onClick={() => elegirVista("AdministradorEtiquetas")}
            title="Administrar etiquetas"
            className={`sidebar-menu-option ${estiloOpcion("AdministradorEtiquetas")}`}
          >
            <Tags size={18} aria-hidden="true" />
            <span className="sidebar-label">Administrar etiquetas</span>
          </button>
          <button
            type="button"
            onClick={() => elegirVista("FamiliaList")}
            title="Administrar familias"
            className={`sidebar-menu-option ${estiloOpcion("FamiliaList")}`}
          >
            <Users size={18} aria-hidden="true" />
            <span className="sidebar-label">Administrar familias</span>
          </button>
          <button
            type="button"
            onClick={() => elegirVista("FamiliaForm")}
            title="Registrar familia"
            className={`sidebar-menu-option ${estiloOpcion("FamiliaForm")}`}
          >
            <UserPlus size={18} aria-hidden="true" />
            <span className="sidebar-label">Registrar familia</span>
          </button>

          <button
            type="button"
            onClick={() => elegirVista("GoogleSheets")}
            title="Google Sheets"
            className={`sidebar-menu-option ${estiloOpcion("GoogleSheets")}`}
          >
            <UserPlus size={18} aria-hidden="true" />
            <span className="sidebar-label">Google Sheets</span>
          </button>
        </section>
      </aside>
    </div>
  );
}

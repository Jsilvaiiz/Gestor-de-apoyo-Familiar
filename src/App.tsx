import { useEffect, useState } from "react";

import SnippetCalendar from "./components/SnippetCalendar";
import FamiliaList from "./components/FamiliaList";
import FamiliaDetalle from "./components/FamiliaDetalle";
import FamiliaForm from "./components/FamiliaForm";
import AdministradorEtiquetas from "./components/AdministradorEtiquetas";
import Navbar from "./components/Navbar";
import BarraLateral, { type Vista } from "./components/BarraLateral";
import FamiliasExcelSync from "./components/FamiliasExcelSync";
import BarraInferior from "./components/BarraInferior";
import VisitasList from "./components/VisitasList";
import type { SesionProgramada } from "./utils/rutaRegular";

import { migrarEtiquetasAntiguas } from "./utils/migrarEtiquetas";

function App() {
  const [vista, setVista] = useState<Vista>("calendario");
  const [familiaDetalleId, setFamiliaDetalleId] = useState<string | null>(null);
  const [barraLateralAbierta, setBarraLateralAbierta] = useState(false);
  const [errorMigracion, setErrorMigracion] = useState("");
  const [familiasSeleccionadasCalendario, setFamiliasSeleccionadasCalendario] =
    useState<string[] | null>(null);

  useEffect(() => {
    void migrarEtiquetasAntiguas().catch((error) => {
      setErrorMigracion(
        "No se pudieron actualizar las etiquetas antiguas: " +
          String(error)
      );
    });
  }, []);

  // Fecha seleccionada por la usuaria
  const [fechaSeleccionada, setFechaSeleccionada] =
    useState(() => new Date());

  // Mes que actualmente muestra el calendario
  const [mesVisible, setMesVisible] = useState(() => {
    const hoy = new Date();

    return new Date(
      hoy.getFullYear(),
      hoy.getMonth(),
      1
    );
  });

  // Regresa a la fecha y al mes actuales
  function volverAHoy() {
    const hoy = new Date();

    setFechaSeleccionada(hoy);

    setMesVisible(
      new Date(hoy.getFullYear(), hoy.getMonth(), 1)
    );

    setVista("calendario");
  }

  function irASesion(sesion: SesionProgramada) {
    const fecha = new Date(sesion.fecha);
    setFechaSeleccionada(fecha);
    setMesVisible(new Date(fecha.getFullYear(), fecha.getMonth(), 1));
    setVista("calendario");
  }

  function abrirFichaFamilia(familiaId: string) {
    setFamiliaDetalleId(familiaId);
    setVista("FamiliaDetalle");
  }

  function volverAListaFamilias() {
    setFamiliaDetalleId(null);
    setVista("FamiliaList");
  }

  return (
    <div className="flex h-screen flex-col bg-neutral-950 text-white">

      {/* Barra de navegación */}
      <Navbar
        vistaActual={vista}
        barraLateralAbierta={barraLateralAbierta}
        onAbrirBarraLateral={() => setBarraLateralAbierta(true)}
        fechaSeleccionada={fechaSeleccionada}
        onCambiarVista={setVista}
        onVolverAHoy={volverAHoy}
        onIrASesion={irASesion}
        onIrARecordatorio={(fecha) => {
          setFechaSeleccionada(fecha)
          setMesVisible(new Date(fecha.getFullYear(), fecha.getMonth(), 1))
          setVista("calendario")
        }}
        onSeleccionarFamilia={abrirFichaFamilia}
      />

      {errorMigracion && (
        <p
          role="alert"
          className="bg-red-900/40 px-5 py-2 text-sm text-red-300"
        >
          {errorMigracion}
        </p>
      )}
      <FamiliasExcelSync />
      {/* Contenido principal */}
      <div className="flex min-h-0 flex-1">
        <BarraLateral
          abierta={barraLateralAbierta}
          anchoFlexible={vista === "calendario"}
          vistaActual={vista}
          familiasSeleccionadas={familiasSeleccionadasCalendario}
          onCambiarVista={setVista}
          onCerrar={() => setBarraLateralAbierta(false)}
          onIrASesion={irASesion}
        />
        <main
          className={`min-h-0 min-w-0 flex-1 overflow-y-auto bg-zinc-800 text-white ${
            vista === "calendario"
              ? "min-[1100px]:w-[1200px] min-[1100px]:flex-none"
              : ""
          }`}
        >

        {vista === "calendario" ? (
          <SnippetCalendar
            selectedDate={fechaSeleccionada}
            onSelectDate={setFechaSeleccionada}
            visibleMonth={mesVisible}
            onVisibleMonthChange={setMesVisible}
            familiasSeleccionadas={familiasSeleccionadasCalendario}
            onFamiliasSeleccionadasChange={setFamiliasSeleccionadasCalendario}
            onVerFichaFamilia={abrirFichaFamilia}
          />
        ) : vista === "FamiliaList" ? (
          <FamiliaList onVerFicha={abrirFichaFamilia} />
        ) : vista === "FamiliaDetalle" ? (
          familiaDetalleId ? (
            <FamiliaDetalle
              familiaId={familiaDetalleId}
              onVolver={volverAListaFamilias}
            />
          ) : (
            <FamiliaList onVerFicha={abrirFichaFamilia} />
          )
        ) : vista === "FamiliaForm" ? (
          <FamiliaForm />
        ) : vista === "AdministradorEtiquetas" ? (
          <AdministradorEtiquetas />
        ) : vista === "VisitasList" ? (
          <VisitasList
            onSeleccionarSesion={irASesion}
            familiasSeleccionadas={familiasSeleccionadasCalendario}
          />
        ) : null}

        </main>
      </div>
      <BarraInferior />
    </div>
  );
}

export default App;

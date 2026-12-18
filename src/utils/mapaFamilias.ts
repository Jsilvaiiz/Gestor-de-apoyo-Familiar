import type { Familia, UbicacionFamilia } from "./familias";

export const CENTRO_MAPA_INICIAL: [number, number] = [-33.4489, -70.6693];
export const RADIO_GRUPO_KM = 3;
export const COLOR_PIN_DEFECTO = "#38bdf8";
export const COLORES_PIN_RECOMENDADOS = [
  "#ef4444",
  "#f97316",
  "#22c55e",
  "#3b82f6",
  "#ec4899",
  "#8b5cf6",
] as const;

export function distanciaEnKilometros(
  primera: UbicacionFamilia,
  segunda: UbicacionFamilia
): number {
  const radianes = Math.PI / 180;
  const diferenciaLatitud = (segunda.latitud - primera.latitud) * radianes;
  const diferenciaLongitud = (segunda.longitud - primera.longitud) * radianes;
  const latitudPrimera = primera.latitud * radianes;
  const latitudSegunda = segunda.latitud * radianes;
  const haversine =
    Math.sin(diferenciaLatitud / 2) ** 2 +
    Math.cos(latitudPrimera) *
      Math.cos(latitudSegunda) *
      Math.sin(diferenciaLongitud / 2) ** 2;
  const angulo = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  return 6371 * angulo;
}

export function agruparFamiliasCercanas(
  familias: Familia[],
  radioKm = RADIO_GRUPO_KM
): Familia[][] {
  const restantes = familias
    .filter(
      (familia): familia is Familia & { ubicacion: UbicacionFamilia } =>
        familia.ubicacion !== undefined
    )
    .sort((a, b) => a.numeroFamilia - b.numeroFamilia);
  const grupos: Familia[][] = [];

  while (restantes.length > 0) {
    const [centro] = restantes.splice(0, 1);
    if (!centro?.ubicacion) continue;

    const grupo = [centro];
    for (let indice = 0; indice < restantes.length; ) {
      const candidata = restantes[indice];
      if (
        candidata.ubicacion &&
        grupo.every(
          (miembro) =>
            miembro.ubicacion &&
            distanciaEnKilometros(miembro.ubicacion, candidata.ubicacion) <=
              radioKm
        )
      ) {
        grupo.push(...restantes.splice(indice, 1));
      } else {
        indice += 1;
      }
    }

    if (grupo.length > 1) grupos.push(grupo);
  }

  return grupos;
}

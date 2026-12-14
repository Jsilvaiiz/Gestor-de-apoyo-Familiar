import { createDir } from "@tauri-apps/api/fs";
import { join } from "@tauri-apps/api/path";
import { obtenerDirectorioFamilias } from "./rutasFamilias";
import {
  exportarCopiaPlanillaLocal,
  obtenerRutaPlanillaLocal,
} from "./planillaLocal";

const NOMBRE_ARCHIVO = "familias.xlsx";

export async function sincronizarFamiliasExcel(): Promise<void> {
  if (!obtenerRutaPlanillaLocal()) return;

  const directorio = await obtenerDirectorioFamilias();
  await createDir(directorio, { recursive: true });

  const rutaExcel = await join(directorio, NOMBRE_ARCHIVO);
  await exportarCopiaPlanillaLocal(rutaExcel);
}

import type { CSSProperties } from "react";

const CLAVE_FONDO_CORTINA = "fondo-cortina-inicial";
const TAMANO_MAXIMO_ARCHIVO = 20 * 1024 * 1024;
const TAMANO_MAXIMO_FONDO = 1_500_000;
const DIMENSION_MAXIMA = 1920;

export function obtenerFondoCortina(): string | null {
  const fondo = localStorage.getItem(CLAVE_FONDO_CORTINA);
  if (fondo === null) return null;
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(fondo)) {
    throw new Error("El fondo de pantalla guardado no es válido.");
  }
  return fondo;
}

export async function guardarFondoCortina(archivo: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(archivo.type)) {
    throw new Error("Elige una imagen JPG, PNG o WebP.");
  }
  if (archivo.size > TAMANO_MAXIMO_ARCHIVO) {
    throw new Error("La imagen debe pesar menos de 20 MB.");
  }

  const urlTemporal = URL.createObjectURL(archivo);
  try {
    const imagen = await new Promise<HTMLImageElement>((resolve, reject) => {
      const elemento = new Image();
      elemento.onload = () => resolve(elemento);
      elemento.onerror = () =>
        reject(new Error("No se pudo abrir la imagen seleccionada."));
      elemento.src = urlTemporal;
    });
    if (!imagen.naturalWidth || !imagen.naturalHeight) {
      throw new Error("La imagen seleccionada no tiene dimensiones válidas.");
    }

    const escalaInicial = Math.min(
      1,
      DIMENSION_MAXIMA / Math.max(imagen.naturalWidth, imagen.naturalHeight)
    );
    const canvas = document.createElement("canvas");
    const contexto = canvas.getContext("2d");
    if (!contexto) {
      throw new Error("No se pudo preparar la imagen para guardarla.");
    }

    let escala = escalaInicial;
    let imagenComprimida: Blob | null = null;
    for (let intento = 0; intento < 6; intento += 1) {
      canvas.width = Math.max(1, Math.round(imagen.naturalWidth * escala));
      canvas.height = Math.max(1, Math.round(imagen.naturalHeight * escala));
      contexto.fillStyle = "#11161d";
      contexto.fillRect(0, 0, canvas.width, canvas.height);
      contexto.drawImage(imagen, 0, 0, canvas.width, canvas.height);
      imagenComprimida = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) =>
            blob
              ? resolve(blob)
              : reject(new Error("No se pudo comprimir la imagen.")),
          "image/jpeg",
          Math.max(0.48, 0.84 - intento * 0.08)
        );
      });
      if (imagenComprimida.size <= TAMANO_MAXIMO_FONDO) break;
      escala *= 0.8;
    }

    const imagenFinal = imagenComprimida;
    if (!imagenFinal || imagenFinal.size > TAMANO_MAXIMO_FONDO) {
      throw new Error(
        "No se pudo reducir la imagen lo suficiente. Prueba con otra imagen."
      );
    }

    const fondo = await new Promise<string>((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () =>
        typeof lector.result === "string"
          ? resolve(lector.result)
          : reject(new Error("No se pudo leer la imagen comprimida."));
      lector.onerror = () =>
        reject(lector.error ?? new Error("No se pudo leer la imagen comprimida."));
      lector.readAsDataURL(imagenFinal);
    });

    try {
      localStorage.setItem(CLAVE_FONDO_CORTINA, fondo);
    } catch (error) {
      throw new Error(
        `No se pudo guardar el fondo en este dispositivo: ${String(error)}`
      );
    }
    return fondo;
  } finally {
    URL.revokeObjectURL(urlTemporal);
  }
}

export function quitarFondoCortina(): void {
  localStorage.removeItem(CLAVE_FONDO_CORTINA);
}

export function estiloFondoCortina(
  fondo: string | null
): CSSProperties | undefined {
  if (!fondo) return undefined;
  return {
    backgroundImage: `linear-gradient(rgba(8, 13, 20, 0.42), rgba(8, 13, 20, 0.56)), url("${fondo}")`,
    backgroundPosition: "center",
    backgroundSize: "cover",
  };
}

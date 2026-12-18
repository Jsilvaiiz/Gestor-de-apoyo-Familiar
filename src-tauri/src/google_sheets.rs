use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand::{distributions::Alphanumeric, Rng};
use reqwest::blocking::{Client, Response};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};
use url::Url;

const GOOGLE_SCOPE: &str = "https://www.googleapis.com/auth/spreadsheets";
const OAUTH_TIMEOUT: Duration = Duration::from_secs(180);

#[derive(Deserialize)]
struct TokenResponse {
    access_token: Option<String>,
    refresh_token: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ValuesBatchResponse {
    value_ranges: Vec<ValuesRange>,
}

#[derive(Deserialize)]
struct ValuesRange {
    values: Option<Vec<Vec<Value>>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FamiliaParaGoogle {
    id_externo: Option<String>,
    nombre: String,
    representante: String,
    telefono: Option<String>,
    direccion: Option<String>,
    fecha_inicio: Option<String>,
    numero_cohorte: Option<String>,
    fechas_acompanamiento: Option<HashMap<String, String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResultadoSincronizacion {
    familias_actualizadas: usize,
    familias_sin_id_externo: usize,
    filas_google_actualizadas: usize,
    celdas_google_actualizadas: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CredencialesGoogle {
    token_cifrado: String,
    client_secret_cifrado: String,
}

fn generar_aleatorio(longitud: usize) -> String {
    rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(longitud)
        .map(char::from)
        .collect()
}

fn responder_callback(stream: &mut TcpStream, texto: &str) -> Result<(), String> {
    let cuerpo = format!(
        "<!doctype html><html><meta charset=\"utf-8\"><title>Google Sheets</title>\
         <body style=\"font-family:sans-serif;padding:2rem\"><h2>{texto}</h2>\
         <p>Puedes volver a la aplicación.</p></body></html>"
    );
    write!(
        stream,
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n\
         Content-Length: {}\r\nConnection: close\r\n\r\n{}",
        cuerpo.len(),
        cuerpo
    )
    .map_err(|error| format!("No se pudo responder al navegador: {error}"))
}

fn leer_callback(
    listener: &TcpListener,
    puerto: u16,
    estado_esperado: &str,
) -> Result<(String, String), String> {
    listener
        .set_nonblocking(true)
        .map_err(|error| format!("No se pudo configurar OAuth local: {error}"))?;
    let limite = Instant::now() + OAUTH_TIMEOUT;

    while Instant::now() < limite {
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                let mut solicitud = [0_u8; 8192];
                let leidos = stream
                    .read(&mut solicitud)
                    .map_err(|error| format!("No se recibió la respuesta de Google: {error}"))?;
                let solicitud = String::from_utf8_lossy(&solicitud[..leidos]);
                let ruta = solicitud
                    .lines()
                    .next()
                    .and_then(|linea| linea.split_whitespace().nth(1))
                    .unwrap_or("/");
                let url = Url::parse(&format!("http://127.0.0.1:{puerto}{ruta}"))
                    .map_err(|error| format!("Respuesta OAuth inválida: {error}"))?;
                let parametros: HashMap<String, String> = url.query_pairs().into_owned().collect();

                if parametros.is_empty() {
                    responder_callback(&mut stream, "Autorización recibida")?;
                    continue;
                }

                if parametros.get("state").map(String::as_str) != Some(estado_esperado) {
                    responder_callback(&mut stream, "La autorización no pudo validarse")?;
                    return Err("La respuesta OAuth no coincide con la solicitud.".into());
                }

                if let Some(error) = parametros.get("error") {
                    responder_callback(&mut stream, "No se autorizó la conexión")?;
                    return Err(format!("Google rechazó la autorización: {error}"));
                }

                let codigo = parametros
                    .get("code")
                    .cloned()
                    .ok_or_else(|| "Google no devolvió un código de autorización.".to_string())?;
                responder_callback(&mut stream, "Google Sheets quedó autorizado")?;
                return Ok((codigo, format!("http://127.0.0.1:{puerto}")));
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(100));
            }
            Err(error) => {
                return Err(format!("No se pudo recibir la respuesta OAuth: {error}"));
            }
        }
    }

    Err("Se agotó el tiempo de espera del inicio de sesión de Google.".into())
}

fn respuesta_json(respuesta: Response, operacion: &str) -> Result<Value, String> {
    let estado = respuesta.status();
    let contenido = respuesta
        .text()
        .map_err(|error| format!("No se pudo leer la respuesta de Google: {error}"))?;
    if !estado.is_success() {
        return Err(format!(
            "Google rechazó {operacion} (HTTP {estado}): {contenido}"
        ));
    }
    serde_json::from_str(&contenido)
        .map_err(|error| format!("Google devolvió una respuesta inválida: {error}"))
}

fn validar_cliente(client_id: &str) -> Result<(), String> {
    if !client_id.ends_with(".apps.googleusercontent.com") {
        return Err("Ingresa un OAuth Client ID de Google válido.".into());
    }
    Ok(())
}

fn cliente_http() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|error| format!("No se pudo preparar la conexión HTTPS: {error}"))
}

fn obtener_client_secret(
    client_secret: &str,
    client_secret_cifrado: &str,
) -> Result<String, String> {
    if !client_secret.trim().is_empty() {
        return Ok(client_secret.trim().to_string());
    }
    if client_secret_cifrado.is_empty() {
        return Ok(String::new());
    }

    let secreto = crate::descifrar_datos(client_secret_cifrado.to_string())?;
    if !secreto.cifrado {
        return Err("El client secret de Google no está cifrado localmente.".into());
    }
    Ok(secreto.contenido)
}

#[tauri::command]
pub fn autorizar_google_sheets(
    app: AppHandle,
    client_id: String,
    client_secret: String,
    client_secret_cifrado: String,
) -> Result<CredencialesGoogle, String> {
    validar_cliente(&client_id)?;
    let client_secret = obtener_client_secret(&client_secret, &client_secret_cifrado)?;
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|error| format!("No se pudo iniciar el retorno OAuth local: {error}"))?;
    let puerto = listener
        .local_addr()
        .map_err(|error| format!("No se pudo obtener el puerto OAuth: {error}"))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{puerto}");
    let verifier = generar_aleatorio(64);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let estado = generar_aleatorio(32);

    let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|error| format!("No se pudo preparar el inicio OAuth: {error}"))?;
    url.query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", GOOGLE_SCOPE)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("state", &estado)
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256");

    tauri::api::shell::open(&app.shell_scope(), url.as_str(), None)
        .map_err(|error| format!("No se pudo abrir el navegador: {error}"))?;
    let (codigo, redirect_uri) = leer_callback(&listener, puerto, &estado)?;

    let mut parametros = vec![
        ("client_id", client_id.as_str()),
        ("code", codigo.as_str()),
        ("code_verifier", verifier.as_str()),
        ("grant_type", "authorization_code"),
        ("redirect_uri", redirect_uri.as_str()),
    ];
    if !client_secret.is_empty() {
        parametros.push(("client_secret", client_secret.as_str()));
    }
    let respuesta = cliente_http()?
        .post("https://oauth2.googleapis.com/token")
        .form(&parametros)
        .send()
        .map_err(|error| format!("No se pudo intercambiar el código OAuth: {error}"))?;
    let datos = respuesta_json(respuesta, "la autorización")?;
    let tokens: TokenResponse = serde_json::from_value(datos)
        .map_err(|error| format!("La respuesta de autorización no es válida: {error}"))?;
    if let Some(error) = tokens.error {
        return Err(format!(
            "Google no entregó tokens: {} ({error})",
            tokens.error_description.unwrap_or_default()
        ));
    }
    let refresh_token = tokens.refresh_token.ok_or_else(|| {
        "Google no entregó un token de renovación. Revoca el acceso anterior y vuelve a conectar.".to_string()
    })?;

    Ok(CredencialesGoogle {
        token_cifrado: crate::cifrar_datos(refresh_token)?,
        client_secret_cifrado: if client_secret.is_empty() {
            String::new()
        } else {
            crate::cifrar_datos(client_secret)?
        },
    })
}

fn renovar_token(
    client_id: &str,
    client_secret_cifrado: &str,
    token_cifrado: &str,
) -> Result<String, String> {
    let token = crate::descifrar_datos(token_cifrado.to_string())?;
    if !token.cifrado {
        return Err("El token de Google no está cifrado localmente.".into());
    }
    let client_secret = obtener_client_secret("", client_secret_cifrado)?;
    let mut parametros = vec![
        ("client_id", client_id),
        ("refresh_token", token.contenido.as_str()),
        ("grant_type", "refresh_token"),
    ];
    if !client_secret.is_empty() {
        parametros.push(("client_secret", client_secret.as_str()));
    }
    let respuesta = cliente_http()?
        .post("https://oauth2.googleapis.com/token")
        .form(&parametros)
        .send()
        .map_err(|error| format!("No se pudo renovar la sesión de Google: {error}"))?;
    let datos = respuesta_json(respuesta, "la renovación de sesión")?;
    let tokens: TokenResponse = serde_json::from_value(datos)
        .map_err(|error| format!("Google devolvió un token inválido: {error}"))?;
    if let Some(error) = tokens.error {
        return Err(format!(
            "La sesión de Google expiró o fue revocada: {} ({error})",
            tokens.error_description.unwrap_or_default()
        ));
    }
    tokens
        .access_token
        .ok_or_else(|| "Google no devolvió un token de acceso.".into())
}

fn texto_celda(valor: Option<&Value>) -> String {
    match valor {
        Some(Value::String(texto)) => texto.trim().to_string(),
        Some(Value::Number(numero)) => numero.to_string(),
        Some(Value::Bool(valor)) => valor.to_string(),
        _ => String::new(),
    }
}

fn normalizar_encabezado(valor: &str) -> String {
    valor
        .replace('á', "a")
        .replace('Á', "a")
        .replace('é', "e")
        .replace('É', "e")
        .replace('í', "i")
        .replace('Í', "i")
        .replace('ó', "o")
        .replace('Ó', "o")
        .replace('ú', "u")
        .replace('Ú', "u")
        .replace('°', "")
        .replace('º', "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn buscar_columna(encabezados: &[Value], nombre: &str) -> Option<usize> {
    let buscado = normalizar_encabezado(nombre);
    encabezados
        .iter()
        .position(|valor| normalizar_encabezado(&texto_celda(Some(valor))) == buscado)
}

fn columna_a_letras(mut indice: usize) -> String {
    let mut letras = String::new();
    indice += 1;
    while indice > 0 {
        let residuo = (indice - 1) % 26;
        letras.insert(0, char::from(b'A' + residuo as u8));
        indice = (indice - 1) / 26;
    }
    letras
}

fn celda_mutable(fila: &mut Vec<Value>, columna: usize) -> &mut Value {
    if fila.len() <= columna {
        fila.resize(columna + 1, Value::Null);
    }
    &mut fila[columna]
}

fn buscar_fila_por_id(
    filas: &[Vec<Value>],
    fila_encabezado: usize,
    columna_id: usize,
    id_externo: &str,
) -> Option<usize> {
    filas
        .iter()
        .enumerate()
        .skip(fila_encabezado + 1)
        .find(|(_, fila)| texto_celda(fila.get(columna_id)) == id_externo)
        .map(|(indice, _)| indice)
}

fn fila_vacia(filas: &[Vec<Value>], fila_encabezado: usize) -> usize {
    filas
        .iter()
        .enumerate()
        .skip(fila_encabezado + 1)
        .find(|(_, fila)| fila.iter().all(|valor| texto_celda(Some(valor)).is_empty()))
        .map(|(indice, _)| indice)
        .unwrap_or(filas.len().max(fila_encabezado + 1))
}

fn anio_de_dias_desde_unix(dias: i64) -> i32 {
    let z = dias + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let dia_era = z - era * 146_097;
    let anio_era = (dia_era - dia_era / 1_460 + dia_era / 36_524 - dia_era / 146_096) / 365;
    let mut anio = anio_era + era * 400;
    let dia_anio = dia_era - (365 * anio_era + anio_era / 4 - anio_era / 100);
    let mes_parte = (5 * dia_anio + 2) / 153;
    let mes = mes_parte + if mes_parte < 10 { 3 } else { -9 };
    anio += if mes <= 2 { 1 } else { 0 };
    anio as i32
}

fn anio_fecha_celda(valor: Option<&Value>) -> Option<i32> {
    match valor {
        Some(Value::String(texto)) => {
            let texto = texto.trim();
            if let Some(anio) = texto
                .get(..4)
                .filter(|parte| parte.chars().all(|caracter| caracter.is_ascii_digit()))
            {
                anio.parse().ok()
            } else {
                texto
                    .rsplit(['/', '-'])
                    .next()
                    .filter(|parte| parte.len() == 4)
                    .and_then(|parte| parte.parse().ok())
            }
        }
        Some(Value::Number(numero)) => numero
            .as_f64()
            .map(|serial| anio_de_dias_desde_unix(serial.floor() as i64 - 25_569)),
        _ => None,
    }
}

fn agregar_actualizacion(
    salida: &mut Vec<Value>,
    titulo_hoja: &str,
    indice_fila: usize,
    fila: &[Value],
) {
    let mut fila = fila.to_vec();
    while fila.last().is_some_and(Value::is_null) {
        fila.pop();
    }
    if fila.is_empty() {
        return;
    }
    let fila_google = indice_fila + 1;
    let ultima_columna = columna_a_letras(fila.len() - 1);
    salida.push(json!({
        "range": format!("'{titulo_hoja}'!A{fila_google}:{ultima_columna}{fila_google}"),
        "values": [fila],
    }));
}

fn preparar_actualizaciones(
    valores: &mut Vec<Vec<Value>>,
    hoja: &str,
    fila_encabezado: usize,
    familias: &[FamiliaParaGoogle],
    anio: i32,
    ids_actualizados: &mut HashSet<String>,
    salida: &mut Vec<Value>,
) -> Result<(), String> {
    let encabezados = valores
        .get(fila_encabezado)
        .ok_or_else(|| format!("No se encontraron encabezados en la hoja {hoja}."))?
        .clone();
    let columna_id = buscar_columna(&encabezados, "Id Familia")
        .ok_or_else(|| format!("La hoja {hoja} no contiene la columna Id Familia."))?;
    let columna_nombre = buscar_columna(&encabezados, "Nombre Familia")
        .ok_or_else(|| format!("La hoja {hoja} no contiene Nombre Familia."))?;
    let columna_representante = buscar_columna(&encabezados, "Representante de Familia")
        .ok_or_else(|| format!("La hoja {hoja} no contiene Representante de Familia."))?;
    let columna_fecha_ejes = if hoja == "EJES" {
        Some(
            buscar_columna(&encabezados, "Fecha eje")
                .ok_or_else(|| "La hoja EJES no contiene la columna Fecha eje.".to_string())?,
        )
    } else {
        None
    };

    for familia in familias {
        let Some(id_externo) = familia
            .id_externo
            .as_deref()
            .filter(|id| !id.trim().is_empty())
        else {
            continue;
        };
        let fecha_actual = familia
            .fecha_inicio
            .as_deref()
            .is_some_and(|fecha| fecha.starts_with(&format!("{anio}-")));

        let fila_existente = if hoja == "EJES" {
            valores
                .iter()
                .enumerate()
                .skip(fila_encabezado + 1)
                .find(|(_, fila)| {
                    texto_celda(fila.get(columna_id)) == id_externo
                        && columna_fecha_ejes.map_or(false, |columna| {
                            anio_fecha_celda(fila.get(columna)) == Some(anio)
                        })
                })
                .map(|(indice, _)| indice)
        } else {
            buscar_fila_por_id(valores, fila_encabezado, columna_id, id_externo)
        };

        let Some(fila_indice) =
            fila_existente.or_else(|| fecha_actual.then(|| fila_vacia(valores, fila_encabezado)))
        else {
            continue;
        };

        if fila_indice >= valores.len() {
            valores.resize_with(fila_indice + 1, Vec::new);
        }
        let fila = &mut valores[fila_indice];
        let ancho = fila.len().max(encabezados.len());
        fila.resize(ancho, Value::Null);
        if fila_existente.is_none() {
            *celda_mutable(fila, 0) = json!(fila_indice - fila_encabezado);
            *celda_mutable(fila, columna_id) = json!(id_externo);
        }
        *celda_mutable(fila, columna_nombre) = json!(familia.nombre);
        *celda_mutable(fila, columna_representante) = json!(familia.representante);

        if hoja == "EJES" {
            if let Some(columna) = buscar_columna(&encabezados, "Teléfono") {
                *celda_mutable(fila, columna) =
                    json!(familia.telefono.as_deref().unwrap_or_default());
            }
            if let Some(columna) = buscar_columna(&encabezados, "Dirección") {
                *celda_mutable(fila, columna) =
                    json!(familia.direccion.as_deref().unwrap_or_default());
            }
            if let Some(columna) = columna_fecha_ejes {
                *celda_mutable(fila, columna) = familia
                    .fecha_inicio
                    .as_ref()
                    .map(|fecha| json!(fecha))
                    .unwrap_or(Value::Null);
            }
        } else {
            if let Some(columna) = buscar_columna(&encabezados, "N° Cohorte") {
                *celda_mutable(fila, columna) =
                    json!(familia.numero_cohorte.as_deref().unwrap_or_default());
            }
            for (columna, encabezado) in encabezados.iter().enumerate() {
                let nombre = texto_celda(Some(encabezado));
                let mut caracteres = nombre.chars();
                if !matches!(caracteres.next(), Some('S' | 's'))
                    || !caracteres
                        .next()
                        .is_some_and(|caracter| caracter.is_ascii_digit())
                {
                    continue;
                }
                let clave = format!("columna-{}:{nombre}", columna + 1);
                let fecha = familia
                    .fechas_acompanamiento
                    .as_ref()
                    .and_then(|fechas| fechas.get(&clave))
                    .filter(|fecha| !fecha.is_empty());
                *celda_mutable(fila, columna) =
                    fecha.map(|fecha| json!(fecha)).unwrap_or_else(|| json!(""));
            }
        }

        ids_actualizados.insert(id_externo.to_string());
        agregar_actualizacion(salida, hoja, fila_indice, fila);
    }

    Ok(())
}

#[tauri::command]
pub fn sincronizar_google_sheets(
    client_id: String,
    spreadsheet_id: String,
    token_cifrado: String,
    client_secret_cifrado: String,
    familias: Vec<FamiliaParaGoogle>,
    anio: i32,
) -> Result<ResultadoSincronizacion, String> {
    validar_cliente(&client_id)?;
    if spreadsheet_id.len() < 20
        || !spreadsheet_id
            .chars()
            .all(|caracter| caracter.is_ascii_alphanumeric() || matches!(caracter, '-' | '_'))
    {
        return Err("Ingresa el ID de una hoja de cálculo de Google válido.".into());
    }

    let access_token = renovar_token(&client_id, &client_secret_cifrado, &token_cifrado)?;
    let cliente = cliente_http()?;
    let nombre_anual = format!("En Acompañamiento {anio}");
    let rango_anual = format!("'{nombre_anual}'!A1:ZZ");
    let rango_ejes = "'EJES'!A1:ZZ";
    let url =
        format!("https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values:batchGet");
    let respuesta = cliente
        .get(url)
        .bearer_auth(&access_token)
        .query(&[
            ("ranges", rango_anual.as_str()),
            ("ranges", rango_ejes),
            ("valueRenderOption", "FORMULA"),
        ])
        .send()
        .map_err(|error| format!("No se pudieron leer las hojas de Google: {error}"))?;
    let datos = respuesta_json(respuesta, "la lectura de la hoja")?;
    let mut libro: ValuesBatchResponse = serde_json::from_value(datos)
        .map_err(|error| format!("Las hojas de Google tienen un formato inesperado: {error}"))?;
    if libro.value_ranges.len() != 2 {
        return Err("Google no devolvió las dos pestañas requeridas.".into());
    }
    let mut filas_anuales = libro.value_ranges.remove(0).values.unwrap_or_default();
    let mut filas_ejes = libro.value_ranges.remove(0).values.unwrap_or_default();
    let mut actualizadas = HashSet::new();
    let mut escrituras = Vec::new();

    preparar_actualizaciones(
        &mut filas_anuales,
        &nombre_anual,
        2,
        &familias,
        anio,
        &mut actualizadas,
        &mut escrituras,
    )?;
    preparar_actualizaciones(
        &mut filas_ejes,
        "EJES",
        0,
        &familias,
        anio,
        &mut actualizadas,
        &mut escrituras,
    )?;

    let mut filas_google_actualizadas = 0;
    let mut celdas_google_actualizadas = 0;
    if !escrituras.is_empty() {
        let respuesta = cliente
            .post(format!(
                "https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values:batchUpdate"
            ))
            .bearer_auth(&access_token)
            .json(&json!({
                "valueInputOption": "USER_ENTERED",
                "data": escrituras,
            }))
            .send()
            .map_err(|error| {
                format!("No se pudieron guardar los cambios en Google Sheets: {error}")
            })?;
        let datos = respuesta_json(respuesta, "la actualización de la hoja")?;
        filas_google_actualizadas = datos
            .get("totalUpdatedRows")
            .and_then(Value::as_u64)
            .ok_or("Google no confirmó cuántas filas actualizó.")?
            as usize;
        celdas_google_actualizadas = datos
            .get("totalUpdatedCells")
            .and_then(Value::as_u64)
            .ok_or("Google no confirmó cuántas celdas actualizó.")?
            as usize;
    }

    let familias_sin_id_externo = familias
        .iter()
        .filter(|familia| {
            familia
                .id_externo
                .as_deref()
                .map_or(true, |id| id.trim().is_empty())
        })
        .count();

    Ok(ResultadoSincronizacion {
        familias_actualizadas: actualizadas.len(),
        familias_sin_id_externo,
        filas_google_actualizadas,
        celdas_google_actualizadas,
    })
}

#[tauri::command]
pub fn desconectar_google_sheets(token_cifrado: String) -> Result<(), String> {
    let token = crate::descifrar_datos(token_cifrado)?;
    if !token.cifrado {
        return Err("El token de Google no está cifrado localmente.".into());
    }
    let respuesta = cliente_http()?
        .post("https://oauth2.googleapis.com/revoke")
        .form(&[("token", token.contenido.as_str())])
        .send()
        .map_err(|error| format!("No se pudo revocar el acceso de Google: {error}"))?;
    if !respuesta.status().is_success() {
        return Err(format!(
            "Google no pudo revocar el acceso (HTTP {}).",
            respuesta.status()
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn familia() -> FamiliaParaGoogle {
        FamiliaParaGoogle {
            id_externo: Some("EXT-1".into()),
            nombre: "Familia actualizada".into(),
            representante: "Representante".into(),
            telefono: Some("123".into()),
            direccion: Some("Calle 1".into()),
            fecha_inicio: Some("2026-01-15".into()),
            numero_cohorte: Some("Cohorte 1".into()),
            fechas_acompanamiento: Some(HashMap::from([(
                "columna-6:S1".into(),
                "2026-02-15".into(),
            )])),
        }
    }

    #[test]
    fn actualiza_la_fila_por_id_y_conserva_las_otras_celdas() {
        let encabezados = vec![
            json!("N°"),
            json!("Id Familia"),
            json!("Nombre Familia"),
            json!("Representante de Familia"),
            json!("N° Cohorte"),
            json!("S1"),
            json!("Nota manual"),
        ];
        let mut filas = vec![
            vec![],
            vec![],
            encabezados,
            vec![
                json!(1),
                json!("EXT-1"),
                json!("Nombre anterior"),
                json!("Representante"),
                json!("Cohorte anterior"),
                json!("2026-01-01"),
                json!("No modificar"),
            ],
        ];
        let mut ids = HashSet::new();
        let mut escrituras = Vec::new();

        preparar_actualizaciones(
            &mut filas,
            "En Acompañamiento 2026",
            2,
            &[familia()],
            2026,
            &mut ids,
            &mut escrituras,
        )
        .expect("debe actualizar una fila válida");

        assert_eq!(filas[3][2], json!("Familia actualizada"));
        assert_eq!(filas[3][5], json!("2026-02-15"));
        assert_eq!(filas[3][6], json!("No modificar"));
        assert_eq!(ids.len(), 1);
        assert_eq!(
            escrituras[0]["range"],
            json!("'En Acompañamiento 2026'!A4:G4")
        );
    }

    #[test]
    fn agrega_familia_del_anio_y_omite_una_de_otro_anio() {
        let mut filas = vec![
            vec![],
            vec![],
            vec![
                json!("N°"),
                json!("Id Familia"),
                json!("Nombre Familia"),
                json!("Representante de Familia"),
            ],
        ];
        let mut ids = HashSet::new();
        let mut escrituras = Vec::new();
        let mut registro = familia();

        preparar_actualizaciones(
            &mut filas,
            "En Acompañamiento 2026",
            2,
            std::slice::from_ref(&registro),
            2026,
            &mut ids,
            &mut escrituras,
        )
        .expect("debe agregar la familia del año");
        assert_eq!(filas[3][0], json!(1));
        assert_eq!(filas[3][1], json!("EXT-1"));

        registro.fecha_inicio = Some("2025-12-15".into());
        let mut filas_vacias = vec![
            vec![],
            vec![],
            vec![
                json!("N°"),
                json!("Id Familia"),
                json!("Nombre Familia"),
                json!("Representante de Familia"),
            ],
        ];
        let mut ids_vacios = HashSet::new();
        let mut escrituras_vacias = Vec::new();
        preparar_actualizaciones(
            &mut filas_vacias,
            "En Acompañamiento 2026",
            2,
            std::slice::from_ref(&registro),
            2026,
            &mut ids_vacios,
            &mut escrituras_vacias,
        )
        .expect("no debe fallar para una familia de otro año");
        assert!(escrituras_vacias.is_empty());
    }

    #[test]
    fn reconoce_fechas_de_google_y_columnas_mas_alla_de_z() {
        assert_eq!(anio_fecha_celda(Some(&json!(46023.0))), Some(2026));
        assert_eq!(columna_a_letras(25), "Z");
        assert_eq!(columna_a_letras(26), "AA");
    }

    #[test]
    fn interpreta_la_respuesta_oauth_en_el_formato_de_google() {
        let tokens: TokenResponse =
            serde_json::from_str(r#"{"access_token":"access","refresh_token":"refresh"}"#)
                .expect("debe leer las claves snake_case de Google");
        assert_eq!(tokens.access_token.as_deref(), Some("access"));
        assert_eq!(tokens.refresh_token.as_deref(), Some("refresh"));
    }
}

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use keyring::Entry;
use oauth2::{
    basic::BasicClient, AuthType, AuthUrl, AuthorizationCode, ClientId, ClientSecret,
    PkceCodeVerifier, RedirectUrl, RequestTokenError, TokenResponse as OAuth2TokenResponse,
    TokenUrl,
};
use rand::{rngs::OsRng, RngCore};
use reqwest::{Method, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    net::{IpAddr, Ipv4Addr, SocketAddr},
    path::PathBuf,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, State};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::Mutex,
};
use url::Url;

const GOOGLE_SCOPE: &str = "https://www.googleapis.com/auth/spreadsheets";
const AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const SHEETS_ENDPOINT: &str = "https://sheets.googleapis.com/v4/spreadsheets";
const KEYRING_SERVICE: &str = "Gestor-de-apoyo-Familiar Google";
const KEYRING_ACCOUNT: &str = "refresh-token";

mod oauth_config {
    include!(concat!(env!("OUT_DIR"), "/google_oauth_config.rs"));
}

#[derive(Default)]
pub struct GoogleState {
    access_token: Mutex<Option<CachedAccessToken>>,
}

struct CachedAccessToken {
    value: String,
    expires_at: Instant,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStatus {
    connected: bool,
}

#[derive(Serialize, Deserialize)]
struct SpreadsheetConfig {
    spreadsheet_id: String,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: u64,
}

#[derive(Deserialize)]
struct OAuthErrorResponse {
    error: Option<String>,
}

fn client_id() -> Result<&'static str, String> {
    oauth_config::GOOGLE_OAUTH_CLIENT_ID
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            "Falta configurar GOOGLE_OAUTH_CLIENT_ID para habilitar Google OAuth".to_string()
        })
}

fn client_secret() -> Result<&'static str, String> {
    oauth_config::GOOGLE_OAUTH_CLIENT_SECRET
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            "Falta configurar GOOGLE_OAUTH_CLIENT_SECRET para habilitar Google OAuth".to_string()
        })
}

fn oauth_exchange_error(code: &str, description: Option<&str>) -> String {
    let description = description.unwrap_or_default();
    let normalized_description = description.to_ascii_lowercase();

    if normalized_description.contains("client_secret")
        && normalized_description.contains("missing")
    {
        return "Falta GOOGLE_OAUTH_CLIENT_SECRET en la configuración del backend".to_string();
    }

    if normalized_description.contains("client_secret")
        && (normalized_description.contains("invalid")
            || normalized_description.contains("incorrect"))
    {
        return "GOOGLE_OAUTH_CLIENT_SECRET fue rechazado; verifica el secreto configurado"
            .to_string();
    }

    if code == "invalid_client" {
        return "Google rechazó el client_secret o el client_id no corresponde; verifica que ambos sean de la misma credencial OAuth".to_string();
    }

    if description.is_empty() {
        format!("Google rechazó el intercambio OAuth ({code})")
    } else {
        format!("Google rechazó el intercambio OAuth ({code}: {description})")
    }
}

fn refresh_token_entry() -> Result<Entry, String> {
    Entry::new(KEYRING_SERVICE, KEYRING_ACCOUNT)
        .map_err(|_| "No se pudo acceder al almacén seguro del sistema".to_string())
}

fn read_refresh_token() -> Result<Option<String>, String> {
    match refresh_token_entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("No se pudo acceder al almacén seguro del sistema".to_string()),
    }
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path_resolver()
        .app_config_dir()
        .ok_or_else(|| "No se pudo acceder a la configuración local".to_string())?;
    std::fs::create_dir_all(&directory)
        .map_err(|_| "No se pudo preparar la configuración local".to_string())?;
    Ok(directory.join("google-sheets.json"))
}

fn read_spreadsheet_config(app: &AppHandle) -> Result<Option<SpreadsheetConfig>, String> {
    let path = config_path(app)?;
    match std::fs::read_to_string(path) {
        Ok(contents) => serde_json::from_str(&contents)
            .map(Some)
            .map_err(|_| "La configuración local de Google Sheets no es válida".to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("No se pudo leer la configuración local".to_string()),
    }
}

fn remove_spreadsheet_config(app: &AppHandle) -> Result<(), String> {
    let path = config_path(app)?;
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("No se pudo eliminar la planilla configurada".to_string()),
    }
}

fn save_spreadsheet_config(app: &AppHandle, config: &SpreadsheetConfig) -> Result<(), String> {
    let path = config_path(app)?;
    let contents = serde_json::to_vec(config)
        .map_err(|_| "No se pudo preparar la configuración de la planilla".to_string())?;
    std::fs::write(path, contents)
        .map_err(|_| "No se pudo guardar la configuración de la planilla".to_string())
}

pub fn extract_spreadsheet_id(input: &str) -> Result<String, String> {
    let url = Url::parse(input.trim())
        .map_err(|_| "Ingresa una URL válida de Google Sheets".to_string())?;
    if url.scheme() != "https"
        || url.host_str() != Some("docs.google.com")
        || url.username() != ""
        || url.password().is_some()
        || url.port().is_some()
    {
        return Err("La URL debe pertenecer a https://docs.google.com".to_string());
    }
    let segments: Vec<_> = url.path_segments().into_iter().flatten().collect();
    let spreadsheets_index = segments
        .iter()
        .position(|segment| *segment == "spreadsheets")
        .ok_or_else(|| "La URL no contiene una planilla de Google Sheets".to_string())?;
    let id = segments
        .iter()
        .enumerate()
        .skip(spreadsheets_index + 1)
        .find(|(_, segment)| **segment == "d")
        .and_then(|(index, _)| segments.get(index + 1).copied())
        .filter(|id| {
            !id.is_empty()
                && id.len() <= 128
                && id
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
        })
        .ok_or_else(|| "La URL no contiene un ID de Google Sheets válido".to_string())?;
    Ok(id.to_string())
}

fn validate_spreadsheet_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 128
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
    {
        return Err("El ID de la planilla no es válido".to_string());
    }
    Ok(())
}

fn validate_range(range: &str) -> Result<(), String> {
    let trimmed = range.trim();
    if trimmed.is_empty()
        || trimmed.len() > 500
        || trimmed.chars().any(char::is_control)
        || trimmed.contains('?')
        || trimmed.contains('#')
    {
        return Err("El rango de celdas no es válido".to_string());
    }
    Ok(())
}

fn random_pkce_pair() -> (String, String) {
    let mut random = [0_u8; 64];
    OsRng.fill_bytes(&mut random);
    let verifier = URL_SAFE_NO_PAD.encode(random);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    (verifier, challenge)
}

async fn receive_oauth_callback(
    listener: TcpListener,
    expected_state: &str,
) -> Result<String, String> {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(180);
    loop {
        let (mut stream, peer) = tokio::time::timeout_at(deadline, listener.accept())
            .await
            .map_err(|_| "Se agotó el tiempo para autorizar Google".to_string())?
            .map_err(|_| "No se pudo recibir el callback de Google".to_string())?;
        if peer.ip() != IpAddr::V4(Ipv4Addr::LOCALHOST) {
            continue;
        }

        let mut request = Vec::with_capacity(1024);
        let mut chunk = [0_u8; 1024];
        while request.len() < 8192 {
            let length = tokio::time::timeout_at(deadline, stream.read(&mut chunk))
                .await
                .map_err(|_| "Se agotó el tiempo para recibir el callback de Google".to_string())?
                .map_err(|_| "No se pudo leer el callback de Google".to_string())?;
            if length == 0 {
                break;
            }
            request.extend_from_slice(&chunk[..length]);
            if request.windows(2).any(|window| window == b"\r\n") {
                break;
            }
        }
        let request_line = String::from_utf8_lossy(&request)
            .lines()
            .next()
            .unwrap_or_default()
            .to_string();
        let mut parts = request_line.split_whitespace();
        if parts.next() != Some("GET") {
            continue;
        }
        let target = parts.next().unwrap_or("/");
        let callback = Url::parse(&format!("http://127.0.0.1{target}"))
            .map_err(|_| "El callback de Google no es válido".to_string())?;
        if callback.path() != "/" {
            continue;
        }
        let parameters: std::collections::HashMap<_, _> =
            callback.query_pairs().into_owned().collect();

        if parameters.get("state").map(String::as_str) != Some(expected_state) {
            continue;
        }
        let response = b"HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\n\r\nAutorizacion completada. Puedes volver a la aplicacion.";
        stream
            .write_all(response)
            .await
            .map_err(|_| "No se pudo responder al callback OAuth".to_string())?;

        if let Some(error) = parameters.get("error") {
            return Err(if error == "access_denied" {
                "La autorización de Google fue cancelada".to_string()
            } else {
                "Google no pudo completar la autorización".to_string()
            });
        }
        return parameters
            .get("code")
            .cloned()
            .ok_or_else(|| "Google no devolvió un código de autorización".to_string());
    }
}

#[tauri::command]
pub async fn connect_google(app: AppHandle, state: State<'_, GoogleState>) -> Result<(), String> {
    let client_id = client_id()?;
    let client_secret = client_secret()?;
    let listener = TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, 0)))
        .await
        .map_err(|_| "No se pudo iniciar el callback OAuth local".to_string())?;
    let port = listener
        .local_addr()
        .map_err(|_| "No se pudo preparar el callback OAuth local".to_string())?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}");
    let client = BasicClient::new(
        ClientId::new(client_id.to_string()),
        Some(ClientSecret::new(client_secret.to_string())),
        AuthUrl::new(AUTH_ENDPOINT.to_string())
            .map_err(|_| "La URL de autorización OAuth no es válida".to_string())?,
        Some(
            TokenUrl::new(TOKEN_ENDPOINT.to_string())
                .map_err(|_| "La URL del token OAuth no es válida".to_string())?,
        ),
    )
        .set_redirect_uri(
            RedirectUrl::new(redirect_uri.clone())
                .map_err(|_| "La URL de callback OAuth no es válida".to_string())?,
        )
        .set_auth_type(AuthType::RequestBody);
    let (verifier, challenge) = random_pkce_pair();
    let oauth_state = uuid::Uuid::new_v4().to_string();

    let mut authorization_url = Url::parse(AUTH_ENDPOINT)
        .map_err(|_| "No se pudo preparar la autorización de Google".to_string())?;
    authorization_url.query_pairs_mut().extend_pairs([
        ("client_id", client_id),
        ("redirect_uri", redirect_uri.as_str()),
        ("response_type", "code"),
        ("scope", GOOGLE_SCOPE),
        ("access_type", "offline"),
        ("prompt", "consent"),
        ("state", oauth_state.as_str()),
        ("code_challenge", challenge.as_str()),
        ("code_challenge_method", "S256"),
    ]);

    tauri::api::shell::open(
        &app.shell_scope(),
        authorization_url.as_str(),
        None,
    )
        .map_err(|_| "No se pudo abrir el navegador para autorizar Google".to_string())?;
    let code = receive_oauth_callback(listener, &oauth_state).await?;
    let tokens = client
        .exchange_code(AuthorizationCode::new(code))
        .set_pkce_verifier(PkceCodeVerifier::new(verifier))
        .request_async(oauth2::reqwest::async_http_client)
        .await
        .map_err(|error| match error {
            RequestTokenError::ServerResponse(error) => oauth_exchange_error(
                error.error().as_ref(),
                error.error_description().map(String::as_str),
            ),
            RequestTokenError::Request(_) => {
                "No se pudo conectar con el endpoint OAuth de Google".to_string()
            }
            RequestTokenError::Parse(..) => {
                "Google devolvió una respuesta OAuth no válida".to_string()
            }
            RequestTokenError::Other(_) => "No se pudo completar el intercambio OAuth".to_string(),
        })?;
    let expires_in = tokens
        .expires_in()
        .ok_or_else(|| "Google no indicó la vigencia del access token".to_string())?;
    if let Some(refresh_token) = tokens.refresh_token() {
        refresh_token_entry()?
            .set_password(refresh_token.secret())
            .map_err(|_| "No se pudo guardar la conexión en el almacén seguro".to_string())?;
    } else if read_refresh_token()?.is_none() {
        return Err("Google no entregó un refresh token. Intenta autorizar de nuevo".to_string());
    }
    *state.access_token.lock().await = Some(CachedAccessToken {
        value: tokens.access_token().secret().to_string(),
        expires_at: Instant::now() + expires_in,
    });
    Ok(())
}

#[tauri::command]
pub fn get_google_connection_status() -> Result<ConnectionStatus, String> {
    Ok(ConnectionStatus {
        connected: read_refresh_token()?.is_some(),
    })
}

#[tauri::command]
pub async fn disconnect_google(
    app: AppHandle,
    state: State<'_, GoogleState>,
) -> Result<(), String> {
    match refresh_token_entry()?.delete_password() {
        Ok(()) | Err(keyring::Error::NoEntry) => {}
        Err(_) => return Err("No se pudo eliminar la conexión del almacén seguro".to_string()),
    }
    *state.access_token.lock().await = None;
    remove_spreadsheet_config(&app)
}

#[tauri::command]
pub fn get_spreadsheet(app: AppHandle) -> Result<Option<String>, String> {
    Ok(read_spreadsheet_config(&app)?.map(|config| config.spreadsheet_id))
}

#[tauri::command]
pub fn clear_spreadsheet(app: AppHandle) -> Result<(), String> {
    remove_spreadsheet_config(&app)
}

async fn sheets_request(
    state: &GoogleState,
    method: Method,
    url: Url,
    body: Option<Value>,
) -> Result<Value, String> {
    let retry_reads = method == Method::GET;
    let mut unauthorized_retries = 0;
    let mut transient_retries = 0;
    loop {
        let token = access_token(state).await?;
        let mut request = reqwest::Client::new()
            .request(method.clone(), url.clone())
            .bearer_auth(token);
        if let Some(body) = &body {
            request = request.json(body);
        }
        let response = request
            .send()
            .await
            .map_err(|_| "No se pudo conectar con Google Sheets".to_string())?;
        let status = response.status();

        if status == StatusCode::UNAUTHORIZED && unauthorized_retries == 0 {
            unauthorized_retries += 1;
            *state.access_token.lock().await = None;
            continue;
        }
        if retry_reads
            && (status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error())
            && transient_retries < 2
        {
            transient_retries += 1;
            tokio::time::sleep(Duration::from_millis(250 * transient_retries)).await;
            continue;
        }
        if !status.is_success() {
            return Err(sheets_error_message(status));
        }
        return response
            .json()
            .await
            .map_err(|_| "Google Sheets devolvió una respuesta no válida".to_string());
    }
}

async fn access_token(state: &GoogleState) -> Result<String, String> {
    let mut cached = state.access_token.lock().await;
    if let Some(token) = cached.as_ref() {
        if token.expires_at > Instant::now() + Duration::from_secs(60) {
            return Ok(token.value.clone());
        }
    }
    let refresh_token =
        read_refresh_token()?.ok_or_else(|| "Conecta primero una cuenta de Google".to_string())?;
    let response = reqwest::Client::new()
        .post(TOKEN_ENDPOINT)
        .form(&[
            ("client_id", client_id()?),
            ("refresh_token", refresh_token.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .await
        .map_err(|_| "No se pudo renovar la autorización de Google".to_string())?;
    if !response.status().is_success() {
        let error = response
            .json::<OAuthErrorResponse>()
            .await
            .ok()
            .and_then(|response| response.error);
        if error.as_deref() == Some("invalid_grant") {
            match refresh_token_entry()?.delete_password() {
                Ok(()) | Err(keyring::Error::NoEntry) => {}
                Err(_) => {
                    return Err(
                        "La autorización fue revocada y no se pudo limpiar del almacén seguro"
                            .to_string(),
                    )
                }
            }
            *cached = None;
            return Err(
                "La autorización de Google fue revocada; vuelve a conectar la cuenta".to_string(),
            );
        }
        return Err("No se pudo renovar la autorización de Google".to_string());
    }
    let tokens: TokenResponse = response
        .json()
        .await
        .map_err(|_| "Google devolvió una respuesta OAuth no válida".to_string())?;
    let expires_at = Instant::now() + Duration::from_secs(tokens.expires_in);
    *cached = Some(CachedAccessToken {
        value: tokens.access_token.clone(),
        expires_at,
    });
    Ok(tokens.access_token)
}

fn spreadsheet_url(spreadsheet_id: &str, range: Option<&str>) -> Result<Url, String> {
    validate_spreadsheet_id(spreadsheet_id)?;
    let mut url = Url::parse(SHEETS_ENDPOINT)
        .map_err(|_| "No se pudo preparar la solicitud de Google Sheets".to_string())?;
    {
        let mut segments = url
            .path_segments_mut()
            .map_err(|_| "No se pudo preparar la solicitud de Google Sheets".to_string())?;
        segments.pop_if_empty().push(spreadsheet_id);
        if let Some(range) = range {
            validate_range(range)?;
            segments.push("values").push(range);
        }
    }
    Ok(url)
}

fn values_write_url(
    spreadsheet_id: &str,
    range: &str,
    value_input_option: &str,
    append: bool,
) -> Result<Url, String> {
    let mut url = spreadsheet_url(spreadsheet_id, Some(range))?;
    let mut query = url.query_pairs_mut();
    query.append_pair("valueInputOption", value_input_option);
    if append {
        query.append_pair("insertDataOption", "INSERT_ROWS");
    }
    drop(query);
    Ok(url)
}

fn values_from_response(response: &Value) -> Vec<Vec<Value>> {
    let mut values: Vec<Vec<Value>> = response
        .get("values")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .map(|row| row.as_array().cloned().unwrap_or_default())
                .collect()
        })
        .unwrap_or_default();
    let width = values.iter().map(Vec::len).max().unwrap_or_default();
    for row in &mut values {
        if row.is_empty() && width > 0 {
            row.resize(width, Value::String(String::new()));
        }
    }
    values
}

fn sheets_error_message(status: StatusCode) -> String {
    match status {
        StatusCode::BAD_REQUEST => "Google Sheets rechazó el rango o los valores".to_string(),
        StatusCode::UNAUTHORIZED => "La autorización de Google expiró o fue revocada".to_string(),
        StatusCode::FORBIDDEN => {
            "La cuenta conectada no tiene permiso para esta planilla".to_string()
        }
        StatusCode::NOT_FOUND => "No se encontró la planilla o el rango solicitado".to_string(),
        StatusCode::TOO_MANY_REQUESTS => {
            "Google Sheets limitó temporalmente las solicitudes".to_string()
        }
        _ if status.is_server_error() => {
            "Google Sheets no está disponible temporalmente".to_string()
        }
        _ => "Google Sheets devolvió un error inesperado".to_string(),
    }
}

#[tauri::command]
pub async fn set_spreadsheet_url(
    app: AppHandle,
    state: State<'_, GoogleState>,
    url: String,
) -> Result<String, String> {
    let spreadsheet_id = extract_spreadsheet_id(&url)?;
    let mut metadata_url = spreadsheet_url(&spreadsheet_id, None)?;
    metadata_url
        .query_pairs_mut()
        .append_pair("fields", "spreadsheetId");
    sheets_request(&state, Method::GET, metadata_url, None).await?;
    save_spreadsheet_config(
        &app,
        &SpreadsheetConfig {
            spreadsheet_id: spreadsheet_id.clone(),
        },
    )?;
    Ok(spreadsheet_id)
}

#[tauri::command]
pub async fn google_sheets_read(
    state: State<'_, GoogleState>,
    spreadsheet_id: String,
    range: String,
) -> Result<Vec<Vec<Value>>, String> {
    let url = spreadsheet_url(&spreadsheet_id, Some(&range))?;
    let response = sheets_request(&state, Method::GET, url, None).await?;
    Ok(values_from_response(&response))
}

fn validate_values(values: &[Vec<Value>]) -> Result<(), String> {
    if values.is_empty()
        || values.len() > 1000
        || values.iter().any(|row| row.is_empty() || row.len() > 1000)
        || values.iter().map(Vec::len).sum::<usize>() > 100_000
    {
        return Err("La matriz de datos está vacía o excede el tamaño permitido".to_string());
    }
    Ok(())
}

fn parse_value_input_option(option: Option<String>) -> Result<&'static str, String> {
    match option.as_deref().unwrap_or("USER_ENTERED") {
        "USER_ENTERED" => Ok("USER_ENTERED"),
        "RAW" => Ok("RAW"),
        _ => Err("El modo de escritura debe ser USER_ENTERED o RAW".to_string()),
    }
}

#[tauri::command]
pub async fn google_sheets_write(
    state: State<'_, GoogleState>,
    spreadsheet_id: String,
    range: String,
    values: Vec<Vec<Value>>,
    value_input_option: Option<String>,
) -> Result<(), String> {
    validate_values(&values)?;
    let option = parse_value_input_option(value_input_option)?;
    let url = values_write_url(&spreadsheet_id, &range, option, false)?;
    sheets_request(&state, Method::PUT, url, Some(json!({ "values": values }))).await?;
    Ok(())
}

#[tauri::command]
pub async fn google_sheets_append(
    state: State<'_, GoogleState>,
    spreadsheet_id: String,
    range: String,
    values: Vec<Vec<Value>>,
    value_input_option: Option<String>,
) -> Result<(), String> {
    validate_values(&values)?;
    let option = parse_value_input_option(value_input_option)?;
    let url = values_write_url(&spreadsheet_id, &range, option, true)?;
    sheets_request(&state, Method::POST, url, Some(json!({ "values": values }))).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        extract_spreadsheet_id, oauth_exchange_error, parse_value_input_option, random_pkce_pair,
        receive_oauth_callback, sheets_error_message, spreadsheet_url, validate_range,
        validate_values, values_from_response, values_write_url,
    };
    use reqwest::StatusCode;
    use serde_json::Value;
    use tokio::{
        io::AsyncWriteExt,
        net::{TcpListener, TcpStream},
    };

    #[test]
    fn extracts_ids_from_standard_sheets_urls() {
        for url in [
            "https://docs.google.com/spreadsheets/d/abc_123-X/edit",
            "https://docs.google.com/spreadsheets/u/0/d/abc_123-X/edit?gid=2",
            "https://docs.google.com/spreadsheets/d/abc_123-X",
        ] {
            assert_eq!(extract_spreadsheet_id(url).unwrap(), "abc_123-X");
        }
    }

    #[test]
    fn rejects_non_sheets_urls_and_invalid_ids() {
        for url in [
            "http://docs.google.com/spreadsheets/d/abc/edit",
            "https://drive.google.com/spreadsheets/d/abc/edit",
            "https://docs.google.com/spreadsheets/d/abc%2Fdef/edit",
            "https://docs.google.com/spreadsheets/d//edit",
        ] {
            assert!(extract_spreadsheet_id(url).is_err());
        }
    }

    #[test]
    fn accepts_quoted_sheet_names_but_rejects_control_characters() {
        assert!(validate_range("'Mis datos'!A1:C10").is_ok());
        assert!(validate_range("Hoja1!A1\nB2").is_err());
    }

    #[test]
    fn creates_encoded_ranges_and_validates_write_options_and_values() {
        let url = spreadsheet_url("sheet_123", Some("'Mi hoja'!A1:D20")).unwrap();
        assert!(url.as_str().contains("%20"));
        assert_eq!(parse_value_input_option(None).unwrap(), "USER_ENTERED");
        assert_eq!(
            parse_value_input_option(Some("RAW".to_string())).unwrap(),
            "RAW"
        );
        assert!(parse_value_input_option(Some("invalid".to_string())).is_err());
        assert!(validate_values(&vec![vec![Value::String("ok".to_string())]]).is_ok());
        assert!(validate_values(&[]).is_err());
    }

    #[test]
    fn builds_reads_updates_and_appends_using_only_the_requested_range() {
        let read = spreadsheet_url("sheet_123", Some("'Mi hoja'!A1:D20")).unwrap();
        assert!(read.path().contains("/values/"));
        assert!(read.path().contains("Mi%20hoja"));
        assert!(read.path().ends_with("D20"));

        let update = values_write_url("sheet_123", "Hoja1!A1:B2", "RAW", false).unwrap();
        let update_query: std::collections::HashMap<_, _> =
            update.query_pairs().into_owned().collect();
        assert_eq!(
            update_query.get("valueInputOption").map(String::as_str),
            Some("RAW")
        );
        assert!(!update_query.contains_key("insertDataOption"));

        let append = values_write_url("sheet_123", "Hoja1!A:B", "USER_ENTERED", true).unwrap();
        let append_query: std::collections::HashMap<_, _> =
            append.query_pairs().into_owned().collect();
        assert_eq!(
            append_query.get("valueInputOption").map(String::as_str),
            Some("USER_ENTERED")
        );
        assert_eq!(
            append_query.get("insertDataOption").map(String::as_str),
            Some("INSERT_ROWS")
        );
    }

    #[test]
    fn maps_api_errors_and_preserves_returned_cell_types() {
        for (status, expected) in [
            (StatusCode::BAD_REQUEST, "rango o los valores"),
            (StatusCode::UNAUTHORIZED, "expiró o fue revocada"),
            (StatusCode::FORBIDDEN, "no tiene permiso"),
            (StatusCode::NOT_FOUND, "No se encontró"),
            (StatusCode::TOO_MANY_REQUESTS, "limitó temporalmente"),
            (StatusCode::SERVICE_UNAVAILABLE, "no está disponible"),
        ] {
            assert!(sheets_error_message(status).contains(expected));
        }

        let values = values_from_response(&serde_json::json!({
            "values": [["texto", 5, true]]
        }));
        assert_eq!(values[0][0], Value::String("texto".to_string()));
        assert_eq!(values[0][1], Value::from(5));
        assert_eq!(values[0][2], Value::Bool(true));
        assert!(values_from_response(&serde_json::json!({})).is_empty());
        assert_eq!(
            values_from_response(&serde_json::json!({
                "values": [["first", "second"], [], ["third", "fourth"]]
            }))[1],
            vec![Value::String(String::new()), Value::String(String::new())]
        );
    }

    #[test]
    fn pkce_pair_uses_a_url_safe_verifier_and_sha256_challenge() {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
        use sha2::{Digest, Sha256};

        let (verifier, challenge) = random_pkce_pair();
        assert_eq!(verifier.len(), 86);
        assert_eq!(
            challenge,
            URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
        );
    }

    #[test]
    fn oauth_exchange_errors_distinguish_missing_and_rejected_client_secrets() {
        assert!(
            oauth_exchange_error("invalid_request", Some("client_secret is missing"))
                .contains("Falta GOOGLE_OAUTH_CLIENT_SECRET")
        );
        assert!(oauth_exchange_error("invalid_client", None).contains("client_secret"));
        assert!(
            oauth_exchange_error("invalid_request", Some("client_secret is invalid"))
                .contains("fue rechazado")
        );
    }

    #[tokio::test]
    async fn oauth_callback_returns_code_only_for_matching_state() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let request_task = tokio::spawn(async move {
            for state in ["wrong", "expected"] {
                let mut stream = TcpStream::connect(address).await.unwrap();
                let request = format!(
                    "GET /?code=auth-code&state={state} HTTP/1.1\r\nHost: localhost\r\n\r\n"
                );
                stream.write_all(request.as_bytes()).await.unwrap();
            }
        });

        let code = receive_oauth_callback(listener, "expected").await.unwrap();
        request_task.await.unwrap();
        assert_eq!(code, "auth-code");
    }
}

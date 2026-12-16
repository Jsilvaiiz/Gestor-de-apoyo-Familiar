use std::{
  collections::HashMap,
  env, fs,
  path::PathBuf,
};

fn main() {
  tauri_build::build();

  let manifest_dir =
    PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR no está definido"));
  let env_file = manifest_dir.join("..").join(".env");
  println!("cargo:rerun-if-changed={}", env_file.display());

  let mut dotenv_values = HashMap::new();
  if env_file.is_file() {
    let entries =
      dotenvy::from_path_iter(&env_file).expect("No se pudo leer el archivo .env del proyecto");
    for entry in entries {
      let (key, value) = entry.expect("El archivo .env contiene una entrada no válida");
      if matches!(
        key.as_str(),
        "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET"
      ) {
        dotenv_values.insert(key, value);
      }
    }
  }

  let client_id = env::var("GOOGLE_OAUTH_CLIENT_ID")
    .ok()
    .or_else(|| dotenv_values.remove("GOOGLE_OAUTH_CLIENT_ID"));
  let client_secret = env::var("GOOGLE_OAUTH_CLIENT_SECRET")
    .ok()
    .or_else(|| dotenv_values.remove("GOOGLE_OAUTH_CLIENT_SECRET"));
  let rust_option = |value: Option<String>| {
    value.map_or_else(|| "None".to_string(), |value| format!("Some({value:?})"))
  };
  let config = format!(
    "pub const GOOGLE_OAUTH_CLIENT_ID: Option<&str> = {};\n\
     pub const GOOGLE_OAUTH_CLIENT_SECRET: Option<&str> = {};\n",
    rust_option(client_id),
    rust_option(client_secret),
  );

  let out_dir = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR no está definido"));
  fs::write(
    out_dir.join("google_oauth_config.rs"),
    config,
  )
  .expect("No se pudo generar la configuración OAuth de Google");

  println!("cargo:rerun-if-env-changed=GOOGLE_OAUTH_CLIENT_ID");
  println!("cargo:rerun-if-env-changed=GOOGLE_OAUTH_CLIENT_SECRET");
}

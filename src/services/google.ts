import {invoke} from "@tauri-apps/api/tauri";
import type {
  GoogleConnectionStatus,
  GoogleRows,
} from "../types/google";

export function connectGoogle(): Promise<void> {
  return invoke("connect_google");
}

export function getGoogleConnectionStatus(): Promise<GoogleConnectionStatus> {
  return invoke("get_google_connection_status");
}

export function disconnectGoogle(): Promise<void> {
  return invoke("disconnect_google");
}

export function setSpreadsheetUrl(url: string): Promise<string> {
  return invoke("set_spreadsheet_url", { url });
}

export function getSpreadsheet(): Promise<string | null> {
  return invoke("get_spreadsheet");
}

export function clearSpreadsheet(): Promise<void> {
  return invoke("clear_spreadsheet");
}

export function readGoogleSheet(
  spreadsheetId: string,
  range: string
): Promise<GoogleRows> {
  return invoke("google_sheets_read", { spreadsheetId, range });
}

export function writeGoogleSheet(
  spreadsheetId: string,
  range: string,
  values: GoogleRows
): Promise<void> {
  return invoke("google_sheets_write", {
    spreadsheetId,
    range,
    values,
    valueInputOption: "USER_ENTERED",
  });
}

export function appendGoogleSheet(
  spreadsheetId: string,
  range: string,
  values: GoogleRows
): Promise<void> {
  return invoke("google_sheets_append", {
    spreadsheetId,
    range,
    values,
    valueInputOption: "USER_ENTERED",
  });
}

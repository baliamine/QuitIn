const SECRET_KEY = /SECRET|API_KEY|PASSWORD|DATABASE_URL|TOKEN|SMTP_PASS|PRIVATE/i;

/** Removes known secret values from a log line. Short values are left alone. */
export function redactSecrets(text: string): string {
  let output = text;
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || value.length < 8) continue;
    if (!SECRET_KEY.test(key)) continue;
    output = output.split(value).join('[redacted]');
  }
  return output;
}

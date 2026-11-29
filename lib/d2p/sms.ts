import "server-only";

// SMS through Twilio's REST API, used only for Landra's SOS alert. Off until TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN
// and TWILIO_FROM are all set; until then the member's own phone sends the text.
export const smsConfigured = () => Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);

/** A number that can be texted: "+", a country code and 8 to 15 digits in all. */
export function internationalNumber(value: string): string | null {
  const compact = value.replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
}

export async function sendSms(to: string, body: string): Promise<boolean> {
  if (!smsConfigured()) return false;
  const account = process.env.TWILIO_ACCOUNT_SID as string;
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(account)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${account}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM as string, Body: body.slice(0, 320) }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) console.error("SOS text was not accepted:", response.status);
    return response.ok;
  } catch {
    console.error("SOS text could not be sent.");
    return false;
  }
}

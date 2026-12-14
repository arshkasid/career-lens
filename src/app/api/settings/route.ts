import { fail } from "@/lib/http";
import { getSettings, maskSettings, mergeIncoming, saveSettings } from "@/lib/settings";

export async function GET() {
  return Response.json(maskSettings(getSettings()));
}

export async function PUT(request: Request) {
  try {
    const incoming = await request.json();
    return Response.json(maskSettings(saveSettings(mergeIncoming(incoming))));
  } catch (err) {
    return fail(err);
  }
}

import { fail } from "@/lib/http";
import { structureResume } from "@/lib/resume";

/** Turn the stored resume text into a structured profile with the selected model. */
export async function POST(request: Request) {
  try {
    return Response.json(await structureResume(request.signal));
  } catch (err) {
    return fail(err, 502);
  }
}

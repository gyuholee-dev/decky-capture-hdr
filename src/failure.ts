// A failure as it is handed on: its category and code, given where it happens, and the message in English, which is
// for the code and the log only. What the user reads is chosen by the category and code from the language files
// (message.tsx). Nothing here reads the screen's language: the web viewer's workers use it too.
export interface Failure {
  category: string;
  code: string;
  message: string;
}

export class AppError extends Error implements Failure {
  constructor(readonly category: string, readonly code: string, message: string) {
    super(message);
  }
}

// `error` as a Failure: its own category and code, else those of the stage it came out of.
export function failureOf(error: unknown, category: string, code = "unknown"): Failure {
  if (error instanceof AppError) return { category: error.category, code: error.code, message: error.message };
  return { category, code, message: String(error) };
}

// The web server says what failed; where it gives a status alone, that tells it.
export async function responseFailure(response: Response): Promise<AppError> {
  const said = await response.json().catch(() => null);
  if (said?.category) return new AppError(said.category, said.code, said.message);
  const message = `${response.url}: ${response.status}`;
  return response.status === 404 ? new AppError("storage", "missing", message) : new AppError("network", "load", message);
}

export async function fetchFile(url: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new AppError("network", "offline", `${url}: ${error}`);
  }
  if (!response.ok) throw await responseFailure(response);
  return response;
}

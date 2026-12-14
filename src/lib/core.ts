/** An error whose message is safe to show; status is the HTTP status it maps to. */
export class AppError extends Error { status: number; code: string; constructor(message: string, status = 400, code = "invalid_request") { super(message); this.status = status; this.code = code; } }

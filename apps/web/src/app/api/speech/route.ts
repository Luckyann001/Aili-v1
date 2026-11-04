import { handleSpeech, handleSpeechInfo } from "../../../voice/speechServer";

// GET /api/speech: which voice the page should use. POST: one line's audio and word timings.
export const GET = handleSpeechInfo;
export const POST = (request: Request) => handleSpeech(request);

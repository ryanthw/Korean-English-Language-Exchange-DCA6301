// The AI Assistant's optional voice clip (POST /api/v1/ai-assistant/chat, field "audioFile";
// D6KELE-127, task 090). The clip stays in memory and is sent inline to Gemini (base64, about a
// third larger, up to three times per message), and Gemini takes only about 20 MB of inline data per
// request. The old 100 MB limit let a few uploads exhaust a shared-hosting Node process.
import multer from 'multer';

export const ASSISTANT_AUDIO_MAX_BYTES = 10 * 1024 * 1024;

export const FILE_TOO_LARGE_ERROR = 'That voice message is too long. Please send a shorter one.';
export const INVALID_FILE_TYPE_ERROR = 'Only audio recordings can be sent to the assistant.';
export const INVALID_UPLOAD_ERROR = 'Please send one audio recording at a time.';

const assistantAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ASSISTANT_AUDIO_MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('audio/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      const err = new Error(INVALID_FILE_TYPE_ERROR);
      err.code = 'INVALID_FILE_TYPE';
      cb(err);
    }
  },
}).single('audioFile');

/**
 * Parses the optional clip. Over the limit → 413 FILE_TOO_LARGE; not audio/video → 400
 * INVALID_FILE_TYPE; any other upload problem (a second file, another field) → 400 INVALID_UPLOAD.
 * The app's error handler used to turn all of these into a generic 500.
 */
export function assistantAudioUpload() {
  return (req, res, next) => {
    assistantAudio(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ code: 'FILE_TOO_LARGE', error: FILE_TOO_LARGE_ERROR });
      }
      if (err.code === 'INVALID_FILE_TYPE') {
        return res.status(400).json({ code: 'INVALID_FILE_TYPE', error: INVALID_FILE_TYPE_ERROR });
      }
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ code: 'INVALID_UPLOAD', error: INVALID_UPLOAD_ERROR });
      }
      return next(err);
    });
  };
}

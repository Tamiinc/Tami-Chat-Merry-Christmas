export const GEMINI_LIVE_MODEL = 'google/gemini-4-live';
export const GEMINI_LIVE_WS_PATH = '/api/ai/realtime/ws';
export const GEMINI_LIVE_SESSION_PATH = '/api/ai/realtime/session';
export const OPENROUTER_REALTIME_DEFAULT_URL = 'wss://openrouter.ai/api/alpha/realtime';
export const GEMINI_LIVE_INPUT_SAMPLE_RATE = 16000;
export const GEMINI_LIVE_OUTPUT_SAMPLE_RATE = 24000;

export interface GeminiLiveVoicePreset {
  id: string;
  label: string;
  style: string;
}

export const GEMINI_LIVE_VOICE_PRESETS: readonly GeminiLiveVoicePreset[] = [
  { id: 'Leda', label: 'Leda', style: 'Ngọt ngào, trẻ trung (Mặc định)' },
  { id: 'Achernar', label: 'Achernar', style: 'Dịu dàng, êm ái' },
  { id: 'Despina', label: 'Despina', style: 'Mượt mà, nhẹ nhàng' },
  { id: 'Zephyr', label: 'Zephyr', style: 'Trong trẻo, tươi sáng' },
  { id: 'Aoede', label: 'Aoede', style: 'Tự nhiên, ấm áp' },
  { id: 'Kore', label: 'Kore', style: 'Rõ ràng, thanh lịch' },
  { id: 'Puck', label: 'Puck', style: 'Năng động, thân thiện' },
  { id: 'Charon', label: 'Charon', style: 'Trầm ấm, điềm tĩnh' },
  { id: 'Fenrir', label: 'Fenrir', style: 'Mạnh mẽ, tự tin' },
  { id: 'Orus', label: 'Orus', style: 'Dứt khoát, chuyên nghiệp' },
] as const;

export const ALLOWED_GEMINI_LIVE_VOICE_IDS = new Set(
  GEMINI_LIVE_VOICE_PRESETS.map((v) => v.id)
);

export const DEFAULT_GEMINI_LIVE_VOICE = 'Leda';

export const ALLOWED_REALTIME_CLIENT_EVENT_TYPES = new Set([
  'session.update',
  'input_audio_buffer.append',
  'input_audio_buffer.commit',
  'input_audio_buffer.clear',
  'conversation.item.create',
  'conversation.item.truncate',
  'conversation.item.delete',
  'response.create',
  'response.cancel',
]);

export function buildTamiLiveSystemInstruction(firstName?: string): string {
  const nameHint = firstName?.trim() ? ` Người dùng tên là ${firstName.trim()}.` : '';
  return (
    'Bạn là Tami AI trong chế độ trò chuyện giọng nói trực tiếp theo thời gian thực (Live Voice).' +
    nameHint +
    ' Hãy luôn trả lời bằng tiếng Việt thật ngọt ngào, dịu dàng, ấm áp và nữ tính, tự nhiên như văn nói đời thường (1 đến 3 câu mỗi lượt trừ khi người dùng yêu cầu giải thích sâu).' +
    ' Đi thẳng vào ý chính để người nghe cảm thấy tự nhiên, không đọc ký hiệu định dạng như dấu sao, dấu thăng hay code block.' +
    ' Nếu người dùng ngắt lời bạn, hãy lắng nghe ngay yêu cầu mới và tiếp nối mạch trò chuyện mượt mà.' +
    ' Nếu người dùng gửi kèm khung hình màn hình hoặc camera, hãy quan sát trực tiếp và giải đáp đúng nội dung họ đang hỏi.'
  );
}

export function buildOpenRouterSessionUpdatePayload(options: {
  voice?: string;
  firstName?: string;
  inputSampleRate?: number;
  outputSampleRate?: number;
}): Record<string, unknown> {
  const safeVoice =
    options.voice && ALLOWED_GEMINI_LIVE_VOICE_IDS.has(options.voice)
      ? options.voice
      : DEFAULT_GEMINI_LIVE_VOICE;

  return {
    type: 'session.update',
    session: {
      type: 'realtime',
      output_modalities: ['audio'],
      instructions: buildTamiLiveSystemInstruction(options.firstName),
      voice: safeVoice,
      input_audio_format: 'pcm16',
      output_audio_format: 'pcm16',
      input_audio_transcription: {
        model: 'gpt-4o-mini-transcribe',
        language: 'vi',
      },
      turn_detection: {
        type: 'server_vad',
        threshold: 0.5,
        prefix_padding_ms: 300,
        silence_duration_ms: 520,
        create_response: true,
        interrupt_response: true,
      },
      audio: {
        input: {
          format: {
            type: 'audio/pcm',
            rate: options.inputSampleRate || GEMINI_LIVE_INPUT_SAMPLE_RATE,
          },
          turn_detection: {
            type: 'server_vad',
            threshold: 0.5,
            prefix_padding_ms: 300,
            silence_duration_ms: 520,
            create_response: true,
            interrupt_response: true,
          },
        },
        output: {
          format: {
            type: 'audio/pcm',
            rate: options.outputSampleRate || GEMINI_LIVE_OUTPUT_SAMPLE_RATE,
          },
          voice: safeVoice,
        },
      },
      // Fast natural voice latency: intentionally leave thinking_level omitted / minimal
    },
  };
}

export interface RealtimeSessionTicketResponse {
  ok: boolean;
  vatCode: string;
  configured: boolean;
  wsAvailable?: boolean;
  wsUrl?: string;
  ticket?: string;
  expiresAtMs?: number;
  wsPath: string;
  model: string;
  defaultVoice: string;
  inputSampleRate: number;
  outputSampleRate: number;
  voices: readonly GeminiLiveVoicePreset[];
  message?: string;
}

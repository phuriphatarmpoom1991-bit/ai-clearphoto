import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-2.5-flash';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : undefined;
      const isRetryable = status === 429 || status === 503 || status === 500;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 700 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { statusCode: number; message: string; code: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage === 'MISSING_API_KEY') {
    return {
      statusCode: 500,
      code: 'MISSING_API_KEY',
      message: 'ไม่พบ GEMINI_API_KEY บนเซิร์ฟเวอร์ กรุณาตรวจสอบการตั้งค่า Secrets ของแอป',
    };
  }
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status)
      : undefined;

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      statusCode: 403,
      code: 'AUTH_ERROR',
      message: 'ไม่สามารถยืนยันสิทธิ์ Gemini API Key ได้ กรุณาตรวจสอบคีย์ในแผง Settings > Secrets',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      statusCode: 429,
      code: 'RATE_LIMIT',
      message: 'ใช้งานเกินโควตาชั่วคราว (Rate Limit) กรุณารอสักครู่แล้วกดวิเคราะห์ใหม่อีกครั้ง',
    };
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      statusCode: 404,
      code: 'MODEL_NOT_FOUND',
      message: `ไม่พบโมเดล ${MODEL_NAME} กรุณาตรวจสอบความพร้อมใช้งานของโมเดล`,
    };
  }
  return {
    statusCode: 502,
    code: 'UPSTREAM_ERROR',
    message: `ไม่สามารถวิเคราะห์ไฟล์ด้วย AI ได้ในขณะนี้ (${rawMessage.slice(0, 140)})`,
  };
}

const VALID_CATEGORIES = new Set([
  'qr_code',
  'slip_bank',
  'document',
  'person',
  'screenshot',
  'other',
]);

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, model: MODEL_NAME });
  });

  // Analyze uploaded image, video frame, PDF, or text file with Gemini 2.5 Flash
  app.post('/api/analyze-image', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, fileName, mediaType, rawText, folderName } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        fileName?: string;
        mediaType?: string;
        rawText?: string;
        folderName?: string;
      };

      const hasBinaryPayload = typeof imageBase64 === 'string' && imageBase64.length > 0;
      const hasRawText = typeof rawText === 'string' && rawText.trim().length > 0;

      if (!hasBinaryPayload && !hasRawText) {
        res.status(400).json({ error: 'กรุณาส่งข้อมูลรูปภาพหรือเนื้อหาไฟล์' });
        return;
      }

      const ai = getGeminiClient();

      const prompt = `คุณคือระบบ AI Smart Gallery, Face & Visual Indexing และตัวสกัดข้อมูลสลิป/เอกสารระดับมืออาชีพสำหรับผู้ใช้ชาวไทย
วิเคราะห์สื่อนี้ (${mediaType === 'video' ? 'ภาพเฟรมจากวิดีโอ' : mediaType === 'file' ? 'ไฟล์เอกสาร' : 'รูปภาพ'}) อย่างละเอียดและสกัดข้อมูลเป็น JSON ตามโครงสร้างที่กำหนด:

1. shortTitle: ตั้งชื่อสั้นๆ ภาษาไทยที่สื่อความหมายชัดเจน (ไม่เกิน 55 ตัวอักษร) เช่น "สลิปโอนเงิน ฿145 คาเฟ่ อเมซอน" หรือ "ชายใส่เสื้อเชิ้ตสีแดงในสวน"
2. category: เลือกหมวดหมู่หลักที่ตรงที่สุดเพียง 1 ค่าจาก:
   - "qr_code": ภาพที่มี QR Code, PromptPay QR, บาร์โค้ดสำหรับสแกนเป็นจุดเด่น
   - "slip_bank": สลิปโอนเงิน, สมุดบัญชีธนาคาร, บัตรธนาคาร, รายการโอนเงิน/เดินบัญชี
   - "document": บัตรประชาชน, พาสปอร์ต, เอกสาร, ใบเสร็จรับเงิน, ใบแจ้งหนี้/Invoice, นามบัตร, หนังสือ, ไฟล์ PDF/เอกสาร
   - "person": ภาพถ่ายบุคคล, ใบหน้า, ภาพกลุ่มคน, เซลฟี่
   - "screenshot": ภาพแคปหน้าจอมือถือ/คอมพิวเตอร์, ข้อความแชท, รหัสผ่าน/Wi-Fi, โน้ตบนหน้าจอ
   - "other": สัตว์เลี้ยง, รถยนต์, อาหาร, วิวทิวทัศน์, สิ่งของทั่วไป
3. ocrText: อ่านและคัดลอกข้อความทั้งหมดที่ปรากฏทั้งภาษาไทยและภาษาอังกฤษให้ครบถ้วน แม่นยำที่สุด (ชื่อบัญชี เลขบัญชี จำนวนเงิน เลขที่อ้างอิง วันที่ ข้อความแชท รหัสผ่าน ฯลฯ) รักษาการขึ้นบรรทัดใหม่ตามจริง หากไม่มีข้อความให้ส่ง ""
4. keyEntities: สกัดข้อมูลสำคัญที่ผู้ใช้มักกดคัดลอก เช่น เลขบัญชี, ชื่อบัญชี, จำนวนเงิน, เลขที่อ้างอิง, รหัสผ่าน, เบอร์โทร, อีเมล, วันที่, ชื่อร้านค้า (ถ้าไม่มีส่ง [])
5. detectedObjects: ระบุแท็กประเภทภาพ วัตถุสำคัญ สีเด่น สถานที่ และคำค้นหาที่เกี่ยวข้อง 5–14 คำ (ทั้งภาษาไทยและภาษาอังกฤษ)
6. sceneDescription: เขียนคำอธิบายโดยละเอียดเป็นภาษาไทย 2–4 ประโยค ระบุใบหน้า บุคคล สีเสื้อผ้า สิ่งของหลัก เอกสาร สภาพแวดล้อม และบริบท เพื่อให้ค้นหาอะไรก็เจอ
7. faceCount: จำนวนใบหน้าบุคคลที่มองเห็นได้ชัดเจนในภาพ (0 หากไม่มีบุคคล/ใบหน้า)
8. faceDescriptions: อาร์เรย์อธิบายลักษณะบุคคล/ใบหน้าที่เห็นแต่ละคนเป็นภาษาไทย เช่น ["ชายหนุ่มชาวไทย ผมสั้นสีดำ ยิ้มแย้ม สวมเสื้อเชิ้ตสีแดง"] (ส่ง [] หากไม่มีใบหน้า)
9. accountNumbers: อาร์เรย์ของเลขบัญชีธนาคาร เลขพร้อมเพย์ เบอร์โทรพร้อมเพย์ หรือเลขที่อ้างอิงสลิปทั้งหมดที่พบในภาพ/เอกสาร เช่น ["1045009871", "xxx-x-x1234-x", "1234567890"] (ส่ง [] หากไม่พบ)
10. accountNames: อาร์เรย์ของชื่อบัญชี ชื่อผู้โอน ชื่อผู้รับโอน หรือชื่อร้านค้าบนสลิป/สมุดบัญชีทั้งหมดที่พบ เช่น ["นายสมชาย ใจดี", "คาเฟ่ อเมซอน"] (ส่ง [] หากไม่พบ)
11. bankNames: อาร์เรย์ของชื่อธนาคารหรือผู้ให้บริการชำระเงินที่พบ เช่น ["ธนาคารกสิกรไทย", "PromptPay", "SCB"] (ส่ง [] หากไม่พบ)${fileName ? `\n(ชื่อไฟล์: ${fileName})` : ''}${folderName ? `\n(โฟลเดอร์: ${folderName})` : ''}`;

      const parts: Array<
        { inlineData: { mimeType: string; data: string } } | { text: string }
      > = [];

      if (hasBinaryPayload) {
        const cleanedBase64 = imageBase64!.includes(',')
          ? imageBase64!.split(',')[1]
          : imageBase64!;
        const safeMimeType =
          typeof mimeType === 'string' &&
          (mimeType.startsWith('image/') || mimeType === 'application/pdf')
            ? mimeType
            : 'image/jpeg';
        parts.push({
          inlineData: {
            mimeType: safeMimeType,
            data: cleanedBase64,
          },
        });
      }

      if (hasRawText) {
        parts.push({
          text: `เนื้อหาข้อความจากไฟล์:\n${rawText!.slice(0, 12000)}`,
        });
      }

      parts.push({ text: prompt });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                shortTitle: { type: Type.STRING },
                category: { type: Type.STRING },
                ocrText: { type: Type.STRING },
                keyEntities: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      value: { type: Type.STRING },
                    },
                    required: ['label', 'value'],
                  },
                },
                detectedObjects: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                sceneDescription: { type: Type.STRING },
                faceCount: { type: Type.INTEGER },
                faceDescriptions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                accountNumbers: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                accountNames: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                bankNames: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'shortTitle',
                'category',
                'ocrText',
                'keyEntities',
                'detectedObjects',
                'sceneDescription',
                'faceCount',
                'faceDescriptions',
                'accountNumbers',
                'accountNames',
                'bankNames',
              ],
            },
          },
        }),
      );

      const rawResponseText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawResponseText) as {
        shortTitle?: string;
        category?: string;
        ocrText?: string;
        keyEntities?: Array<{ label: string; value: string }>;
        detectedObjects?: string[];
        sceneDescription?: string;
        faceCount?: number;
        faceDescriptions?: string[];
        accountNumbers?: string[];
        accountNames?: string[];
        bankNames?: string[];
      };

      const normalizedCategory = VALID_CATEGORIES.has(parsed.category ?? '')
        ? parsed.category!
        : mediaType === 'file'
          ? 'document'
          : 'other';

      const cleanStringArray = (arr: unknown, limit = 15): string[] =>
        Array.isArray(arr)
          ? Array.from(new Set(arr.map((s) => String(s).trim()).filter(Boolean))).slice(0, limit)
          : [];

      res.json({
        shortTitle: (parsed.shortTitle || fileName || 'ไฟล์ที่วิเคราะห์แล้ว').trim(),
        category: normalizedCategory,
        ocrText: (parsed.ocrText || (hasRawText ? rawText!.slice(0, 4000) : '')).trim(),
        keyEntities: Array.isArray(parsed.keyEntities)
          ? parsed.keyEntities
              .filter(
                (item) =>
                  item &&
                  typeof item.label === 'string' &&
                  typeof item.value === 'string' &&
                  item.value.trim(),
              )
              .slice(0, 14)
          : [],
        detectedObjects: cleanStringArray(parsed.detectedObjects, 16),
        sceneDescription: (parsed.sceneDescription || '').trim(),
        faceCount: Math.max(0, Math.round(Number(parsed.faceCount) || 0)),
        faceDescriptions: cleanStringArray(parsed.faceDescriptions, 10),
        accountNumbers: cleanStringArray(parsed.accountNumbers, 10),
        accountNames: cleanStringArray(parsed.accountNames, 10),
        bankNames: cleanStringArray(parsed.bankNames, 8),
        analyzedAt: Date.now(),
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message, code: formatted.code });
    }
  });

  // Smart Semantic Search with Gemini 2.5 Flash across all metadata, folders, dates, faces, and bank accounts
  app.post('/api/semantic-search', async (req: Request, res: Response) => {
    try {
      const { query, items } = req.body as {
        query?: string;
        items?: Array<{
          id: string;
          shortTitle: string;
          category: string;
          mediaType: string;
          folderName: string;
          fileCreatedDate: string;
          ocrText: string;
          detectedObjects: string[];
          sceneDescription: string;
          faceCount: number;
          faceDescriptions: string[];
          accountNumbers: string[];
          accountNames: string[];
          bankNames: string[];
        }>;
      };

      if (!query || typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'กรุณาระบุคำค้นหา' });
        return;
      }

      if (!Array.isArray(items) || items.length === 0) {
        res.json({ matches: [] });
        return;
      }

      const ai = getGeminiClient();

      const catalog = items.slice(0, 140).map((item) => ({
        id: item.id,
        title: item.shortTitle,
        category: item.category,
        mediaType: item.mediaType,
        folder: item.folderName,
        date: item.fileCreatedDate,
        faces: item.faceCount > 0 ? { count: item.faceCount, desc: item.faceDescriptions } : undefined,
        accounts:
          item.accountNumbers.length || item.accountNames.length || item.bankNames.length
            ? {
                numbers: item.accountNumbers,
                names: item.accountNames,
                banks: item.bankNames,
              }
            : undefined,
        objects: item.detectedObjects,
        ocr: item.ocrText.slice(0, 800),
        scene: item.sceneDescription.slice(0, 450),
      }));

      const prompt = `คุณคือระบบ Smart Semantic Search สำหรับคลังรูปภาพ วิดีโอ และไฟล์ในโทรศัพท์ทุกโฟลเดอร์
คำค้นหาของผู้ใช้: "${query.trim()}"

จงค้นหารายการที่ตรงกับคำค้นหามากที่สุด (รองรับการค้นหาสลิปโอนเงินด้วยชื่อบัญชี/เลขบัญชี/ยอดเงิน, ค้นหาใบหน้า/ลักษณะคน, ค้นหาชื่อโฟลเดอร์, วันที่สร้าง, สิ่งที่เห็นในภาพ, หรือข้อความ OCR)
เลือกเฉพาะรายการที่เกี่ยวข้องจริง เรียงลำดับจากตรงที่สุดไปน้อยที่สุด พร้อมระบุ:
- id: รหัสรายการ
- relevanceScore: คะแนนความเกี่ยวข้อง 1 ถึง 100
- matchField: แหล่งที่พบหลัก ("account" | "ocr" | "face" | "folder" | "date" | "object" | "scene" | "combined")
- matchReason: เหตุผลสั้นๆ กระชับเป็นภาษาไทยว่าทำไมถึงตรง (เช่น "พบเลขบัญชี 1045009871 และชื่อ Sarah J. Thompson ในโฟลเดอร์ Documents")
- matchedSnippet: ข้อความหรือรายละเอียดสั้นๆ ที่ตรงกับคำค้นหามากที่สุด

รายการข้อมูลทั้งหมด:
${JSON.stringify(catalog)}`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                matches: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      relevanceScore: { type: Type.NUMBER },
                      matchField: { type: Type.STRING },
                      matchReason: { type: Type.STRING },
                      matchedSnippet: { type: Type.STRING },
                    },
                    required: ['id', 'relevanceScore', 'matchField', 'matchReason', 'matchedSnippet'],
                  },
                },
              },
              required: ['matches'],
            },
          },
        }),
      );

      const rawText = (response.text ?? '{"matches":[]}').trim();
      const parsed = JSON.parse(rawText) as {
        matches?: Array<{
          id: string;
          relevanceScore: number;
          matchField: string;
          matchReason: string;
          matchedSnippet: string;
        }>;
      };

      const validIds = new Set(items.map((i) => i.id));
      const cleanMatches = (parsed.matches ?? [])
        .filter((m) => m && validIds.has(m.id) && (m.relevanceScore ?? 0) >= 35)
        .sort((a, b) => b.relevanceScore - a.relevanceScore);

      res.json({ matches: cleanMatches });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message, code: formatted.code });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KlangAI server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

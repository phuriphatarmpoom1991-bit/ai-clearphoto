import type { PhotoRecord } from '../types/gallery';
import { prepareFromUrl } from './imageUtils';

interface SampleBlueprint {
  id: string;
  fileName: string;
  folderName: string;
  assetUrl: string;
  offsetDays: number;
  offsetMinutes: number;
  analysis: NonNullable<PhotoRecord['analysis']>;
}

const SAMPLE_BLUEPRINTS: SampleBlueprint[] = [
  {
    id: 'sample-transfer-slip',
    fileName: 'promptpay_slip_cafe_amazon.jpg',
    folderName: 'K PLUS / สลิปโอนเงิน',
    assetUrl: '/src/assets/images/sample_transfer_slip_1795704800059.jpg',
    offsetDays: 0,
    offsetMinutes: 15,
    analysis: {
      shortTitle: 'สลิปโอนเงิน PromptPay ฿145.00 คาเฟ่ อเมซอน',
      category: 'slip_bank',
      ocrText: `09:56
PromptPay
โอนเงินสำเร็จ
Successful Transfer
฿145.00
Total Paid
วันที่: 14 ต.ค. 2566 | เวลา: 09:15 น.
From: จาก: ธนาคารกสิกรไทย (xxxxxx)
To: ถึง: คาเฟ่ อเมซอน (xxxxxx)
เลขที่อ้างอิง: 1234567890`,
      keyEntities: [
        { label: 'จำนวนเงิน', value: '฿145.00' },
        { label: 'ผู้รับโอน', value: 'คาเฟ่ อเมซอน' },
        { label: 'ธนาคารต้นทาง', value: 'ธนาคารกสิกรไทย' },
        { label: 'เลขที่อ้างอิง', value: '1234567890' },
        { label: 'วันและเวลา', value: '14 ต.ค. 2566 09:15 น.' },
      ],
      detectedObjects: [
        'สลิปโอนเงิน',
        'PromptPay',
        'ธนาคารกสิกรไทย',
        'คาเฟ่ อเมซอน',
        'ใบเสร็จ',
        'สมาร์ทโฟน',
        'กาแฟ',
        'โอนเงิน',
      ],
      sceneDescription:
        'ภาพถ่ายมุมสูงของหน้าจอสมาร์ทโฟนที่วางบนโต๊ะไม้ร้านกาแฟข้างแก้วลาเต้ แสดงหน้าจอสลิปโอนเงินสำเร็จผ่าน PromptPay ยอดเงิน 145.00 บาท จากธนาคารกสิกรไทยไปยังร้านคาเฟ่ อเมซอน วันที่ 14 ตุลาคม 2566 เวลา 09:15 น.',
      faceCount: 0,
      faceDescriptions: [],
      accountNumbers: ['1234567890'],
      accountNames: ['คาเฟ่ อเมซอน', 'ธนาคารกสิกรไทย'],
      bankNames: ['ธนาคารกสิกรไทย', 'PromptPay'],
      analyzedAt: Date.now() - 15 * 60 * 1000,
    },
  },
  {
    id: 'sample-qr-stand',
    fileName: 'cafe_qr_payment_stand.jpg',
    folderName: 'DCIM / Camera',
    assetUrl: '/src/assets/images/sample_qr_payment_1795704801248.jpg',
    offsetDays: 0,
    offsetMinutes: 65,
    analysis: {
      shortTitle: 'ป้าย QR Code ชำระเงินเคาน์เตอร์ร้านกาแฟ',
      category: 'qr_code',
      ocrText: `SCAN TO PAY
PayPal
WE ACCEPT ALL METHODS`,
      keyEntities: [
        { label: 'หัวข้อป้าย', value: 'SCAN TO PAY' },
        { label: 'ช่องทางชำระเงิน', value: 'PayPal / QR Payment' },
      ],
      detectedObjects: [
        'QR Code',
        'คิวอาร์โค้ด',
        'ป้ายสแกนจ่าย',
        'ร้านกาแฟ',
        'กาแฟลาเต้',
        'เคาน์เตอร์',
        'PayPal',
      ],
      sceneDescription:
        'ป้ายตั้งโต๊ะอะคริลิกสีขาวแสดงคิวอาร์โค้ดสำหรับสแกนชำระเงิน (SCAN TO PAY) วางอยู่บนเคาน์เตอร์ไม้ข้างแก้วกาแฟลาเต้อาร์ตในร้านกาแฟบรรยากาศอบอุ่น มีบาริสต้าและเครื่องชงกาแฟเป็นฉากหลัง',
      faceCount: 0,
      faceDescriptions: [],
      accountNumbers: [],
      accountNames: [],
      bankNames: ['PayPal'],
      analyzedAt: Date.now() - 65 * 60 * 1000,
    },
  },
  {
    id: 'sample-red-shirt',
    fileName: 'bangkok_park_red_shirt.jpg',
    folderName: 'LINE / รูปเพื่อนและทริป',
    assetUrl: '/src/assets/images/sample_red_shirt_person_1795704801917.jpg',
    offsetDays: 1,
    offsetMinutes: 30,
    analysis: {
      shortTitle: 'ชายใส่เสื้อเชิ้ตสีแดงเดินในสวนสาธารณะ',
      category: 'person',
      ocrText: '',
      keyEntities: [],
      detectedObjects: [
        'บุคคล',
        'ใบหน้า',
        'ผู้ชาย',
        'เสื้อสีแดง',
        'เสื้อเชิ้ตสีแดง',
        'กางเกงสีเขียว',
        'กาแฟเย็น',
        'สวนสาธารณะ',
        'กระเป๋าสะพายสีดำ',
      ],
      sceneDescription:
        'ชายหนุ่มชาวไทยยิ้มแย้มสวมเสื้อเชิ้ตผ้าลินินแขนสั้นสีแดงสด กางเกงขายาวสีเขียวขี้ม้า และรองเท้าผ้าใบสีขาว สะพายกระเป๋าผ้าสีดำและถือแก้วกาแฟเย็นกำลังเดินเล่นบนทางเดินในสวนสาธารณะใจกลางเมืองช่วงบ่ายแดดอุ่น',
      faceCount: 1,
      faceDescriptions: ['ชายหนุ่มชาวไทย ผมสั้นสีดำ ยิ้มแย้ม ไว้หนวดเคราจางๆ สวมเสื้อเชิ้ตสีแดง'],
      accountNumbers: [],
      accountNames: [],
      bankNames: [],
      analyzedAt: Date.now() - 24 * 60 * 60 * 1000,
    },
  },
  {
    id: 'sample-bankbook-invoice',
    fileName: 'passbook_and_invoice_sc24105.jpg',
    folderName: 'Downloads / เอกสารบัญชี',
    assetUrl: '/src/assets/images/sample_bankbook_desk_1795704802866.jpg',
    offsetDays: 3,
    offsetMinutes: 20,
    analysis: {
      shortTitle: 'สมุดบัญชีธนาคารและใบแจ้งหนี้ #SC24105',
      category: 'slip_bank',
      ocrText: `METRO SAVINGS BANK
SAVINGS ACCOUNT PASSBOOK
Account Holder: Sarah J. Thompson
A/C No: 1045009871
Balance: $8,945.60

SUMMIT CREATIVE SERVICES
INVOICE #SC24105
February 12, 2024
Client: Sarah Thompson
Web Design — $1,475.00
Content — $96.00
Total: $1,475.00`,
      keyEntities: [
        { label: 'เลขบัญชี (A/C No)', value: '1045009871' },
        { label: 'ชื่อบัญชี', value: 'Sarah J. Thompson' },
        { label: 'เลขที่ใบแจ้งหนี้', value: 'SC24105' },
        { label: 'ยอดรวมใบแจ้งหนี้', value: '$1,475.00' },
        { label: 'ยอดคงเหลือสมุดบัญชี', value: '$8,945.60' },
      ],
      detectedObjects: [
        'สมุดบัญชีธนาคาร',
        'สมุดบัญชี',
        'เอกสาร',
        'ใบแจ้งหนี้',
        'Invoice',
        'เลขบัญชี',
        'ปากกา',
        'โต๊ะทำงาน',
      ],
      sceneDescription:
        'ภาพถ่ายมุมบนของสมุดบัญชีออมทรัพย์ธนาคาร Metro Savings Bank ชื่อบัญชี Sarah J. Thompson เลขบัญชี 1045009871 วางคู่กับเอกสารใบแจ้งหนี้ (Invoice #SC24105) ของ Summit Creative Services และปากกาสีเงินบนโต๊ะไม้สีอ่อน',
      faceCount: 0,
      faceDescriptions: [],
      accountNumbers: ['1045009871', 'SC24105'],
      accountNames: ['Sarah J. Thompson', 'Sarah Thompson', 'Summit Creative Services'],
      bankNames: ['Metro Savings Bank'],
      analyzedAt: Date.now() - 3 * 24 * 60 * 60 * 1000,
    },
  },
];

export async function buildSamplePhotoRecords(): Promise<PhotoRecord[]> {
  const now = Date.now();
  const settled = await Promise.allSettled(
    SAMPLE_BLUEPRINTS.map(async (sample) => {
      const prepared = await prepareFromUrl(sample.assetUrl);
      const timestamp =
        now - sample.offsetDays * 24 * 60 * 60 * 1000 - sample.offsetMinutes * 60 * 1000;
      const record: PhotoRecord = {
        id: sample.id,
        fileName: sample.fileName,
        mimeType: 'image/jpeg',
        mediaType: 'image',
        folderName: sample.folderName,
        fileCreatedAt: timestamp,
        sizeBytes: prepared.sizeBytes,
        width: prepared.width,
        height: prepared.height,
        dHash: prepared.dHash,
        createdAt: timestamp,
        imageDataUrl: prepared.imageDataUrl,
        thumbnailDataUrl: prepared.thumbnailDataUrl,
        status: 'indexed',
        isSample: true,
        analysis: {
          ...sample.analysis,
          analyzedAt: timestamp,
        },
      };
      return record;
    }),
  );

  return settled
    .filter((res): res is PromiseFulfilledResult<PhotoRecord> => res.status === 'fulfilled')
    .map((res) => res.value);
}

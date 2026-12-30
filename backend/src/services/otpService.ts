import crypto from 'crypto';
import QRCode from 'qrcode';
import { env } from '../config/env';

export function generateSixDigitOtp(): string {
  const num = crypto.randomInt(100000, 999999);
  return String(num);
}

export function generateStaffPassCode(): string {
  const num = crypto.randomInt(100, 999);
  return `STF${num}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
}

export function generateTicketCode(prefix: string): string {
  const stamp = Date.now().toString(36).slice(-4).toUpperCase();
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${stamp}${rand}`;
}

export async function generateQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 280,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export interface VehicleQrPayload {
  type: 'SOCIETYMITRA_VEHICLE';
  vehicleId: number;
  plate: string;
  flat: string;
  rfid: string;
  society: string;
  sig: string;
}

function signVehicleData(vehicleId: number, plate: string, flat: string): string {
  return crypto
    .createHmac('sha256', env.jwtSecret)
    .update(`VEHICLE:${vehicleId}:${plate}:${flat}`)
    .digest('hex')
    .slice(0, 16);
}

export function createVehicleQrPayload(vehicle: {
  id: number;
  registrationNumber: string;
  flatNumber: string;
  rfidTag?: string | null;
}): VehicleQrPayload {
  const plate = vehicle.registrationNumber.toUpperCase().trim();
  const sig = signVehicleData(vehicle.id, plate, vehicle.flatNumber);
  return {
    type: 'SOCIETYMITRA_VEHICLE',
    vehicleId: vehicle.id,
    plate,
    flat: vehicle.flatNumber,
    rfid: vehicle.rfidTag || '',
    society: env.societyName,
    sig,
  };
}

export function verifyVehicleQrSignature(payload: Partial<VehicleQrPayload>): boolean {
  if (
    payload?.type !== 'SOCIETYMITRA_VEHICLE' ||
    typeof payload.vehicleId !== 'number' ||
    typeof payload.plate !== 'string' ||
    typeof payload.flat !== 'string' ||
    typeof payload.sig !== 'string'
  ) {
    return false;
  }
  const expected = signVehicleData(
    payload.vehicleId,
    payload.plate.toUpperCase().trim(),
    payload.flat
  );
  const a = Buffer.from(payload.sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

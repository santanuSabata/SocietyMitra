import { and, eq, ne } from 'drizzle-orm';
import { db, units, maintenanceInvoices } from '../../../src/db';

export interface GenerateMonthlyInput {
  billingMonth: number;
  billingYear: number;
  baseAmount: number;
  perSqftRate: number;
  waterCharge: number;
  sinkingFund: number;
  latePenalty: number;
  dueDate: string;
}

export function calculateInvoiceBreakdown(
  areaSqft: number,
  monthlyParkingFee: number,
  input: Pick<
    GenerateMonthlyInput,
    'baseAmount' | 'perSqftRate' | 'waterCharge' | 'sinkingFund' | 'latePenalty'
  >
) {
  const baseAmount = Number(input.baseAmount.toFixed(2));
  const areaCharge = Number((areaSqft * input.perSqftRate).toFixed(2));
  const waterCharge = Number(input.waterCharge.toFixed(2));
  const parkingCharge = Number(monthlyParkingFee.toFixed(2));
  const sinkingFund = Number(input.sinkingFund.toFixed(2));
  const latePenalty = Number(input.latePenalty.toFixed(2));
  const totalAmount = Number(
    (baseAmount + areaCharge + waterCharge + parkingCharge + sinkingFund + latePenalty).toFixed(2)
  );
  return {
    baseAmount,
    areaCharge,
    waterCharge,
    parkingCharge,
    sinkingFund,
    latePenalty,
    totalAmount,
  };
}

export async function generateMonthlyInvoices(input: GenerateMonthlyInput) {
  const occupiedUnits = await db
    .select()
    .from(units)
    .where(ne(units.occupancyStatus, 'vacant'));

  const created = [];
  const skipped = [];

  for (const unit of occupiedUnits) {
    const existing = await db
      .select({ id: maintenanceInvoices.id })
      .from(maintenanceInvoices)
      .where(
        and(
          eq(maintenanceInvoices.unitId, unit.id),
          eq(maintenanceInvoices.billingMonth, input.billingMonth),
          eq(maintenanceInvoices.billingYear, input.billingYear)
        )
      );

    if (existing.length > 0) {
      skipped.push(unit.flatNumber);
      continue;
    }

    const breakdown = calculateInvoiceBreakdown(
      unit.areaSqft,
      Number(unit.monthlyParkingFee),
      input
    );

    const invoiceNumber = `INV-${input.billingYear}${String(input.billingMonth).padStart(
      2,
      '0'
    )}-${unit.flatNumber}`;

    const [inserted] = await db
      .insert(maintenanceInvoices)
      .values({
        invoiceNumber,
        unitId: unit.id,
        billingMonth: input.billingMonth,
        billingYear: input.billingYear,
        baseAmount: breakdown.baseAmount.toFixed(2),
        areaCharge: breakdown.areaCharge.toFixed(2),
        waterCharge: breakdown.waterCharge.toFixed(2),
        parkingCharge: breakdown.parkingCharge.toFixed(2),
        sinkingFund: breakdown.sinkingFund.toFixed(2),
        latePenalty: breakdown.latePenalty.toFixed(2),
        totalAmount: breakdown.totalAmount.toFixed(2),
        dueDate: input.dueDate,
        status: 'pending',
      })
      .returning();

    created.push(inserted);
  }

  return { createdCount: created.length, skippedFlats: skipped, invoices: created };
}

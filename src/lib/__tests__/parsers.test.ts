import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { isValidISODate } from '../finance';
import { buildExcelWorkbook, guessCategory, parseUpiSms, parseWorkbookArrayBuffer } from '../parsers';

describe('BHIM / UPI SMS parser & category guesser', () => {
  it('parses BHIM UPI, bank debit, and GPay formats cleanly', () => {
    const bhim = parseUpiSms('Paid Rs.245.50 to Zomato via BHIM UPI on 28-12-2026');
    expect(bhim.amount).toBe(245.5);
    expect(bhim.paymentMethod).toBe('BHIM UPI');
    expect(bhim.categoryName).toBe('Food');
    expect(bhim.expenseDate).toBe('2026-12-28');

    const uber = parseUpiSms('INR 1,250.00 debited to Uber India via UPI Ref 12345');
    expect(uber.amount).toBe(1250);
    expect(uber.paymentMethod).toBe('UPI');
    expect(uber.categoryName).toBe('Travel');
  });

  it('rejects invalid calendar dates like 31-02-2026', () => {
    const badDate = parseUpiSms('Paid Rs.100 to Chai Point on 31-02-2026');
    expect(badDate.amount).toBe(100);
    expect(isValidISODate(badDate.expenseDate)).toBe(true);
    expect(badDate.expenseDate).not.toBe('2026-02-31');
  });

  it('guesses categories accurately from merchant keywords', () => {
    expect(guessCategory('Blinkit order')).toBe('Groceries');
    expect(guessCategory('Amazon Pay shopping')).toBe('Shopping');
    expect(guessCategory('Airtel Fiber bill')).toBe('Bills');
    expect(guessCategory('Apollo Pharmacy')).toBe('Health');
  });
});

describe('Excel import & round-trip export', () => {
  it('imports the real Expense_Tracker_Final 2026.xlsx accurately with valid dates only', () => {
    const filePath = path.resolve(__dirname, '../../../../spreadsheets/Expense_Tracker_Final 2026.xlsx');
    const rawBuf = fs.readFileSync(filePath);
    const arrayBuf = rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength);

    const result = parseWorkbookArrayBuffer(arrayBuf, 'Expense_Tracker_Final 2026.xlsx', 2026);
    expect(result.expenses.length).toBe(274);

    const dailyTotal = result.expenses.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
    const extraTotal = result.expenses.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
    expect(Math.round(dailyTotal * 100) / 100).toBe(56492.86);
    expect(Math.round(extraTotal * 100) / 100).toBe(20018);
    expect(Math.round((dailyTotal + extraTotal) * 100) / 100).toBe(76510.86);

    for (const e of result.expenses) {
      expect(isValidISODate(e.expenseDate)).toBe(true);
    }
  });

  it('exports and re-imports Transaction Log round-trip cleanly', () => {
    const sample = [
      {
        id: '1',
        amount: 420.5,
        expenseDate: '2026-02-28',
        categoryName: 'Food',
        isExtra: false,
        paymentMethod: 'BHIM UPI',
        note: 'Dinner',
        tags: ['friends'],
        createdAt: '2026-02-28T20:00:00Z',
      },
      {
        id: '2',
        amount: 2000,
        expenseDate: '2026-04-30',
        categoryName: 'Extra',
        isExtra: true,
        paymentMethod: 'Card',
        note: 'Headphones',
        tags: [],
        createdAt: '2026-04-30T12:00:00Z',
      },
    ];

    const wb = buildExcelWorkbook(sample, 2026);
    expect(wb.SheetNames).toEqual(['Summary & KPIs', 'Transaction Log', '2026 Matrix']);
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const reimported = parseWorkbookArrayBuffer(out, 'LekkaChara_Expenses_2026.xlsx', 2026);

    expect(reimported.expenses).toHaveLength(2);
    expect(reimported.expenses.reduce((s, e) => s + e.amount, 0)).toBe(2420.5);
  });
});

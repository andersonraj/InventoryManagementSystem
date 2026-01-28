import type { FastifyInstance, FastifyReply } from 'fastify';
import ExcelJS from 'exceljs';
import { prisma } from '../lib/prisma.js';

type CsvRow = Record<string, unknown>;
type XlsxColumn = { header: string; key: string; numFmt?: string };

function escapeCsv(value: string) {
  const escaped = value.replace(/"/g, '""');
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped}"`;
  }
  return escaped;
}

function toCsvValue(value: unknown) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return escapeCsv(value);
  if (typeof value === 'number' || typeof value === 'boolean') return escapeCsv(String(value));
  return escapeCsv(JSON.stringify(value));
}

function buildCsv(rows: CsvRow[], columns: string[]) {
  const header = columns.join(',');
  const lines = rows.map((row) => columns.map((column) => toCsvValue(row[column])).join(','));
  return [header, ...lines].join('\n');
}

function buildColumnWidths(columns: XlsxColumn[], rows: CsvRow[]) {
  return columns.map((column) => {
    let maxLen = column.header.length;
    for (const row of rows) {
      const value = row[column.key];
      const text = value === null || value === undefined ? '' : String(value);
      if (text.length > maxLen) {
        maxLen = text.length;
      }
    }
    return Math.max(maxLen + 2, 8);
  });
}

async function sendXlsx(reply: FastifyReply, filename: string, sheetName: string, columns: XlsxColumn[], rows: CsvRow[]) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName);
  const widths = buildColumnWidths(columns, rows);

  worksheet.columns = columns.map((column, index) => ({
    header: column.header,
    key: column.key,
    width: widths[index]
  }));

  for (const column of columns) {
    if (column.numFmt) {
      worksheet.getColumn(column.key).numFmt = column.numFmt;
    }
  }

  rows.forEach((row) => worksheet.addRow(row));

  const buffer = await workbook.xlsx.writeBuffer();
  reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  reply.header('Content-Disposition', `attachment; filename="${filename}"`);
  reply.send(Buffer.from(buffer));
}

function sendExport(reply: FastifyReply, filename: string, payload: unknown) {
  reply.header('Content-Type', 'application/json');
  reply.header('Content-Disposition', `attachment; filename="${filename}"`);
  reply.send({ exportedAt: new Date().toISOString(), data: payload });
}

function sendCsv(reply: FastifyReply, filename: string, rows: CsvRow[], columns: string[]) {
  const csv = buildCsv(rows, columns);
  reply.header('Content-Type', 'text/csv; charset=utf-8');
  reply.header('Content-Disposition', `attachment; filename="${filename}"`);
  reply.send(csv);
}

export default async function adminExportsRoutes(app: FastifyInstance) {
  app.get('/exports/categories', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const categories = await prisma.category.findMany();
    sendExport(reply, 'categories.json', categories);
  });

  app.get('/exports/categories.csv', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const categories = await prisma.category.findMany({
      include: { createdBy: { select: { username: true } } },
      orderBy: { createdAt: 'asc' }
    });
    const rows = categories.map((category, index) => {
      const createdDate = new Date(
        category.createdAt.getFullYear(),
        category.createdAt.getMonth(),
        category.createdAt.getDate()
      ).toISOString().slice(0, 10);
      return {
        id: index + 1,
        name: category.name,
        isActive: category.isActive,
        createdBy: category.createdBy.username,
        createdAt: createdDate
      };
    });
    sendCsv(reply, 'categories.csv', rows, ['id', 'name', 'isActive', 'createdBy', 'createdAt']);
  });

  app.get('/exports/categories.xlsx', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const categories = await prisma.category.findMany({
      include: { createdBy: { select: { username: true } } },
      orderBy: { createdAt: 'asc' }
    });
    const rows = categories.map((category, index) => {
      const createdDate = new Date(
        category.createdAt.getFullYear(),
        category.createdAt.getMonth(),
        category.createdAt.getDate()
      ).toISOString().slice(0, 10);
      return {
        id: index + 1,
        name: category.name,
        isActive: category.isActive,
        createdBy: category.createdBy.username,
        createdAt: createdDate
      };
    });
    await sendXlsx(reply, 'categories.xlsx', 'Categories', [
      { header: 'id', key: 'id' },
      { header: 'name', key: 'name' },
      { header: 'isActive', key: 'isActive' },
      { header: 'createdBy', key: 'createdBy' },
      { header: 'createdAt', key: 'createdAt' }
    ], rows);
  });

  app.get('/exports/products', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const products = await prisma.product.findMany({
      include: {
        barcodes: true,
        category: true
      }
    });
    const payload = products.map((product) => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      categoryId: product.categoryId,
      categoryName: product.category?.name ?? null,
      createdById: product.createdById,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      barcodes: product.barcodes
    }));
    sendExport(reply, 'products.json', payload);
  });

  app.get('/exports/products.csv', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const batches = await prisma.productBatch.findMany({
      include: {
        product: {
          include: {
            barcodes: true,
            category: true,
            createdBy: { select: { username: true } }
          }
        }
      },
      orderBy: [
        { product: { name: 'asc' } },
        { expiryDate: 'asc' },
        { createdAt: 'asc' }
      ]
    });

    if (batches.length === 0) {
      sendCsv(reply, 'products.csv', [], [
        'slNo',
        'barcode',
        'category',
        'name',
        'batchQty',
        'expiryDate',
        'createdBy'
      ]);
      return;
    }

    const batchIds = batches.map((batch) => batch.id);
    const qtyRows = await prisma.transaction.groupBy({
      by: ['batchId'],
      where: { batchId: { in: batchIds } },
      _sum: { qty: true }
    });
    const qtyMap = new Map<string, number>();
    for (const row of qtyRows) {
      if (row.batchId) {
        qtyMap.set(row.batchId, row._sum.qty ?? 0);
      }
    }

    const transactions = await prisma.transaction.findMany({
      where: { batchId: { in: batchIds } },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { username: true } } }
    });
    const createdByMap = new Map<string, string>();
    for (const tx of transactions) {
      if (tx.batchId && !createdByMap.has(tx.batchId)) {
        createdByMap.set(tx.batchId, tx.user.username);
      }
    }

    const rows = batches.map((batch, index) => {
      const barcode = batch.product.barcodes[0]?.code ?? '';
      return {
        slNo: index + 1,
        barcode: barcode ? `="${barcode}"` : '',
        category: batch.product.category?.name ?? '',
        name: batch.product.name,
        batchQty: qtyMap.get(batch.id) ?? 0,
        expiryDate: batch.expiryDate ? batch.expiryDate.toISOString().slice(0, 10) : '',
        createdBy: createdByMap.get(batch.id) ?? batch.product.createdBy.username
      };
    });

    sendCsv(reply, 'products.csv', rows, [
      'slNo',
      'barcode',
      'category',
      'name',
      'batchQty',
      'expiryDate',
      'createdBy'
    ]);
  });

  app.get('/exports/products.xlsx', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const batches = await prisma.productBatch.findMany({
      include: {
        product: {
          include: {
            barcodes: true,
            category: true,
            createdBy: { select: { username: true } }
          }
        }
      },
      orderBy: [
        { product: { name: 'asc' } },
        { expiryDate: 'asc' },
        { createdAt: 'asc' }
      ]
    });

    if (batches.length === 0) {
      await sendXlsx(reply, 'products.xlsx', 'Products', [
        { header: 'slNo', key: 'slNo' },
        { header: 'barcode', key: 'barcode', numFmt: '@' },
        { header: 'category', key: 'category' },
        { header: 'name', key: 'name' },
        { header: 'batchQty', key: 'batchQty' },
        { header: 'expiryDate', key: 'expiryDate' },
        { header: 'createdBy', key: 'createdBy' }
      ], []);
      return;
    }

    const batchIds = batches.map((batch) => batch.id);
    const qtyRows = await prisma.transaction.groupBy({
      by: ['batchId'],
      where: { batchId: { in: batchIds } },
      _sum: { qty: true }
    });
    const qtyMap = new Map<string, number>();
    for (const row of qtyRows) {
      if (row.batchId) {
        qtyMap.set(row.batchId, row._sum.qty ?? 0);
      }
    }

    const transactions = await prisma.transaction.findMany({
      where: { batchId: { in: batchIds } },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { username: true } } }
    });
    const createdByMap = new Map<string, string>();
    for (const tx of transactions) {
      if (tx.batchId && !createdByMap.has(tx.batchId)) {
        createdByMap.set(tx.batchId, tx.user.username);
      }
    }

    const rows = batches.map((batch, index) => {
      const barcode = batch.product.barcodes[0]?.code ?? '';
      return {
        slNo: index + 1,
        barcode,
        category: batch.product.category?.name ?? '',
        name: batch.product.name,
        batchQty: qtyMap.get(batch.id) ?? 0,
        expiryDate: batch.expiryDate ? batch.expiryDate.toISOString().slice(0, 10) : '',
        createdBy: createdByMap.get(batch.id) ?? batch.product.createdBy.username
      };
    });

    await sendXlsx(reply, 'products.xlsx', 'Products', [
      { header: 'slNo', key: 'slNo' },
      { header: 'barcode', key: 'barcode', numFmt: '@' },
      { header: 'category', key: 'category' },
      { header: 'name', key: 'name' },
      { header: 'batchQty', key: 'batchQty' },
      { header: 'expiryDate', key: 'expiryDate' },
      { header: 'createdBy', key: 'createdBy' }
    ], rows);
  });

  app.get('/exports/transactions', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const transactions = await prisma.transaction.findMany();
    sendExport(reply, 'transactions.json', transactions);
  });

  app.get('/exports/transactions.csv', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const transactions = await prisma.transaction.findMany({
      include: {
        user: { select: { username: true } },
        product: {
          include: {
            barcodes: true,
            category: true
          }
        },
        batch: true
      },
      orderBy: { createdAt: 'desc' }
    });
    const rows = transactions.map((transaction, index) => {
      const barcode = transaction.product?.barcodes?.[0]?.code ?? '';
      const dateOnly = new Date(
        transaction.createdAt.getFullYear(),
        transaction.createdAt.getMonth(),
        transaction.createdAt.getDate()
      ).toISOString().slice(0, 10);
      return {
        slNo: index + 1,
        barcode: barcode ? `="${barcode}"` : '',
        productName: transaction.product?.name ?? '',
        category: transaction.product?.category?.name ?? '',
        batchExpiry: transaction.batch?.expiryDate
          ? transaction.batch.expiryDate.toISOString().slice(0, 10)
          : '',
        qty: transaction.qty,
        kind: transaction.kind,
        note: transaction.note ?? '',
        user: transaction.user?.username ?? '',
        createdAt: dateOnly
      };
    });
    sendCsv(reply, 'transactions.csv', rows, [
      'slNo',
      'barcode',
      'productName',
      'category',
      'batchExpiry',
      'qty',
      'kind',
      'note',
      'user',
      'createdAt'
    ]);
  });

  app.get('/exports/transactions.xlsx', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const transactions = await prisma.transaction.findMany({
      include: {
        user: { select: { username: true } },
        product: {
          include: {
            barcodes: true,
            category: true
          }
        },
        batch: true
      },
      orderBy: { createdAt: 'desc' }
    });
    const rows = transactions.map((transaction, index) => {
      const dateOnly = new Date(
        transaction.createdAt.getFullYear(),
        transaction.createdAt.getMonth(),
        transaction.createdAt.getDate()
      ).toISOString().slice(0, 10);
      return {
        slNo: index + 1,
        barcode: transaction.product?.barcodes?.[0]?.code ?? '',
        productName: transaction.product?.name ?? '',
        category: transaction.product?.category?.name ?? '',
        batchExpiry: transaction.batch?.expiryDate
          ? transaction.batch.expiryDate.toISOString().slice(0, 10)
          : '',
        qty: transaction.qty,
        kind: transaction.kind,
        note: transaction.note ?? '',
        user: transaction.user?.username ?? '',
        createdAt: dateOnly
      };
    });
    await sendXlsx(reply, 'transactions.xlsx', 'Transactions', [
      { header: 'slNo', key: 'slNo' },
      { header: 'barcode', key: 'barcode', numFmt: '@' },
      { header: 'productName', key: 'productName' },
      { header: 'category', key: 'category' },
      { header: 'batchExpiry', key: 'batchExpiry' },
      { header: 'qty', key: 'qty' },
      { header: 'kind', key: 'kind' },
      { header: 'note', key: 'note' },
      { header: 'user', key: 'user' },
      { header: 'createdAt', key: 'createdAt' }
    ], rows);
  });

  app.get('/exports/incidents', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const incidents = await prisma.incident.findMany({ include: { photos: true } });
    sendExport(reply, 'incidents.json', incidents);
  });

  app.get('/exports/incidents.csv', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const incidents = await prisma.incident.findMany({ include: { photos: true } });
    const rows = incidents.map((incident) => ({
      id: incident.id,
      type: incident.type ?? '',
      note: incident.note,
      status: incident.status,
      createdById: incident.createdById,
      createdAt: incident.createdAt.toISOString()
    }));
    sendCsv(reply, 'incidents.csv', rows, [
      'id',
      'type',
      'note',
      'status',
      'createdById',
      'createdAt'
    ]);
  });

  app.get('/exports/incidents.xlsx', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const incidents = await prisma.incident.findMany({ include: { photos: true } });
    const rows = incidents.map((incident) => ({
      id: incident.id,
      type: incident.type ?? '',
      note: incident.note,
      status: incident.status,
      createdById: incident.createdById,
      createdAt: incident.createdAt.toISOString()
    }));
    await sendXlsx(reply, 'incidents.xlsx', 'Incidents', [
      { header: 'id', key: 'id' },
      { header: 'type', key: 'type' },
      { header: 'note', key: 'note' },
      { header: 'status', key: 'status' },
      { header: 'createdById', key: 'createdById' },
      { header: 'createdAt', key: 'createdAt' }
    ], rows);
  });

  app.get('/exports/users', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true
      }
    });
    sendExport(reply, 'users.json', users);
  });

  app.get('/exports/users.csv', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true
      }
    });
    const rows = users.map((user, index) => {
      const createdDate = new Date(
        user.createdAt.getFullYear(),
        user.createdAt.getMonth(),
        user.createdAt.getDate()
      ).toISOString().slice(0, 10);
      const lastLoginDate = user.lastLoginAt
        ? new Date(
          user.lastLoginAt.getFullYear(),
          user.lastLoginAt.getMonth(),
          user.lastLoginAt.getDate()
        ).toISOString().slice(0, 10)
        : '';
      return {
        id: index + 1,
      username: user.username,
      role: user.role,
      isActive: user.isActive,
        createdAt: createdDate,
        lastLoginAt: lastLoginDate
      };
    });
    sendCsv(reply, 'users.csv', rows, [
      'id',
      'username',
      'role',
      'isActive',
      'createdAt',
      'lastLoginAt'
    ]);
  });

  app.get('/exports/users.xlsx', { preHandler: app.requireAdmin }, async (_request, reply) => {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true
      }
    });
    const rows = users.map((user, index) => {
      const createdDate = new Date(
        user.createdAt.getFullYear(),
        user.createdAt.getMonth(),
        user.createdAt.getDate()
      ).toISOString().slice(0, 10);
      const lastLoginDate = user.lastLoginAt
        ? new Date(
          user.lastLoginAt.getFullYear(),
          user.lastLoginAt.getMonth(),
          user.lastLoginAt.getDate()
        ).toISOString().slice(0, 10)
        : '';
      return {
        id: index + 1,
        username: user.username,
        role: user.role,
        isActive: user.isActive,
        createdAt: createdDate,
        lastLoginAt: lastLoginDate
      };
    });
    await sendXlsx(reply, 'users.xlsx', 'Users', [
      { header: 'id', key: 'id' },
      { header: 'username', key: 'username' },
      { header: 'role', key: 'role' },
      { header: 'isActive', key: 'isActive' },
      { header: 'createdAt', key: 'createdAt' },
      { header: 'lastLoginAt', key: 'lastLoginAt' }
    ], rows);
  });
}

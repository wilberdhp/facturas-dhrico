/* eslint-disable no-console */
/**
 * Seed de demostración: catálogo de monedas, unidades, usuario demo,
 * negocio con roles/ajustes/secuencias, tasas de cambio, categorías,
 * productos con stock, clientes y una venta de ejemplo (consistente).
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("→ Sembrando monedas…");
  const currencies = [
    { id: "USD", name: "Dólar estadounidense", symbol: "$", decimals: 2 },
    { id: "EUR", name: "Euro", symbol: "€", decimals: 2 },
    { id: "HNL", name: "Lempira hondureño", symbol: "L", decimals: 2 },
    { id: "GTQ", name: "Quetzal guatemalteco", symbol: "Q", decimals: 2 },
    { id: "MXN", name: "Peso mexicano", symbol: "$", decimals: 2 },
    { id: "COP", name: "Peso colombiano", symbol: "$", decimals: 2 },
    { id: "CRC", name: "Colón costarricense", symbol: "₡", decimals: 2 },
    { id: "PEN", name: "Sol peruano", symbol: "S/", decimals: 2 },
    { id: "CLP", name: "Peso chileno", symbol: "$", decimals: 0 },
    { id: "ARS", name: "Peso argentino", symbol: "$", decimals: 2 },
    { id: "BRL", name: "Real brasileño", symbol: "R$", decimals: 2 },
    { id: "DOP", name: "Peso dominicano", symbol: "RD$", decimals: 2 },
    { id: "GBP", name: "Libra esterlina", symbol: "£", decimals: 2 },
    { id: "JPY", name: "Yen japonés", symbol: "¥", decimals: 0 },
    { id: "CAD", name: "Dólar canadiense", symbol: "C$", decimals: 2 },
  ];
  for (const c of currencies) {
    await prisma.currency.upsert({ where: { id: c.id }, create: c, update: c });
  }

  console.log("→ Sembrando unidades de medida…");
  const units = [
    { key: "unit", name: "Unidad", symbol: "u" },
    { key: "kg", name: "Kilogramo", symbol: "kg" },
    { key: "g", name: "Gramo", symbol: "g" },
    { key: "liter", name: "Litro", symbol: "L" },
    { key: "ml", name: "Mililitro", symbol: "ml" },
    { key: "box", name: "Caja", symbol: "cja" },
    { key: "pack", name: "Paquete", symbol: "paq" },
    { key: "dozen", name: "Docena", symbol: "dz" },
    { key: "meter", name: "Metro", symbol: "m" },
  ];
  for (const u of units) {
    const existing = await prisma.unitOfMeasure.findUnique({ where: { key: u.key } });
    if (!existing) await prisma.unitOfMeasure.create({ data: u });
  }
  const unitIds = Object.fromEntries(
    (await prisma.unitOfMeasure.findMany()).map((u) => [u.key, u.id])
  );

  console.log("→ Usuario demo…");
  const passwordHash = await bcrypt.hash("Demo1234!", 10);
  const demoUser = await prisma.user.upsert({
    where: { email: "demo@dhrico.app" },
    create: { email: "demo@dhrico.app", name: "Wilber (Demo)", passwordHash },
    update: {},
  });

  console.log("→ Negocio demo…");
  let business = await prisma.business.findUnique({ where: { slug: "tienda-dhrico" } });
  if (!business) {
    const { SYSTEM_ROLES } = await import("../src/lib/permissions");
    const permissions = ["dashboard:view","pos:use","products:read","products:write","inventory:read","inventory:adjust","customers:read","customers:write","sales:read","sales:create","sales:void","sales:refund","payments:read","payments:create","invoices:read","invoices:create","invoices:void","fiscal:submit","fiscal:configure","currencies:manage","reports:read","cash:manage","team:manage","settings:write"];
    for (const key of permissions) {
      await prisma.permission.upsert({ where: { key }, create: { key, description: `Permiso ${key}` }, update: {} });
    }
    const permIds = Object.fromEntries((await prisma.permission.findMany()).map((p) => [p.key, p.id]));

    business = await prisma.business.create({
      data: {
        name: "Tienda Dhrico",
        slug: "tienda-dhrico",
        legalName: "Dhrico S. de R.L.",
        taxId: "08019022123456",
        email: "contacto@dhrico.app",
        phone: "+504 9999-9999",
        address: "Tegucigalpa, Honduras",
        country: "HN",
        defaultCurrencyId: "USD",
        ownerId: demoUser.id,
        businessCurrencies: {
          create: [
            { currencyId: "USD", isPrimary: true },
            { currencyId: "HNL", isPrimary: false },
            { currencyId: "EUR", isPrimary: false },
          ],
        },
        settings: { create: { timezone: "America/Tegucigalpa", locale: "es", defaultTaxRate: 15 } },
      },
    });

    const roleIdByKey = new Map<string, string>();
    for (const roleDef of SYSTEM_ROLES) {
      const role = await prisma.role.create({
        data: { businessId: business.id, key: roleDef.key, name: roleDef.name, isSystem: true },
      });
      roleIdByKey.set(roleDef.key, role.id);
      for (const p of roleDef.permissions) {
        await prisma.rolePermission.create({ data: { roleId: role.id, permissionId: permIds[p]! } });
      }
    }
    const membership = await prisma.businessMembership.create({
      data: { businessId: business.id, userId: demoUser.id, isActive: true },
    });
    await prisma.membershipRole.create({
      data: { membershipId: membership.id, roleId: roleIdByKey.get("OWNER")! },
    });

    await prisma.documentSequence.createMany({
      data: [
        { businessId: business.id, type: "SALE", series: "A", prefix: "V" },
        { businessId: business.id, type: "COMMERCIAL_INVOICE", series: "A", prefix: "F" },
        { businessId: business.id, type: "FISCAL_INVOICE", series: "A", prefix: "FE" },
      ],
    });

    await prisma.fiscalConfiguration.create({ data: { businessId: business.id } });

    console.log("→ Tasas de cambio demo…");
    await prisma.exchangeRate.createMany({
      data: [
        { businessId: business.id, baseCurrencyId: "USD", quoteCurrencyId: "HNL", rate: 24.75, source: "MANUAL" },
        { businessId: business.id, baseCurrencyId: "EUR", quoteCurrencyId: "USD", rate: 1.08, source: "MANUAL" },
        { businessId: business.id, baseCurrencyId: "EUR", quoteCurrencyId: "HNL", rate: 26.73, source: "MANUAL" },
      ],
    });
  }

  console.log("→ Categorías y productos…");
  const catNames = ["Bebidas", "Snacks", "Aseo", "Papelería"];
  const catIds: Record<string, string> = {};
  for (const name of catNames) {
    const cat = await prisma.category.upsert({
      where: { businessId_name: { businessId: business.id, name } },
      create: { businessId: business.id, name },
      update: {},
    });
    catIds[name] = cat.id;
  }

  const products: Array<{ name: string; sku: string; barcode: string; cat: string; salePrice: number; purchase: number; stock: number; low: number }> = [
    { name: "Coca-Cola 600 ml", sku: "BEB-001", barcode: "7501055300001", cat: "Bebidas", salePrice: 1.25, purchase: 0.85, stock: 120, low: 24 },
    { name: "Agua pura 1 L", sku: "BEB-002", barcode: "7501055300002", cat: "Bebidas", salePrice: 0.95, purchase: 0.55, stock: 200, low: 36 },
    { name: "Jugo naranja 1 L", sku: "BEB-003", barcode: "7501055300003", cat: "Bebidas", salePrice: 1.80, purchase: 1.20, stock: 48, low: 12 },
    { name: "Papas fritas 150 g", sku: "SNK-001", barcode: "7501055310001", cat: "Snacks", salePrice: 1.10, purchase: 0.70, stock: 90, low: 20 },
    { name: "Galletas chocolate", sku: "SNK-002", barcode: "7501055310002", cat: "Snacks", salePrice: 0.85, purchase: 0.50, stock: 8, low: 12 },
    { name: "Jabón de barra", sku: "ASE-001", barcode: "7501055320001", cat: "Aseo", salePrice: 0.75, purchase: 0.40, stock: 60, low: 15 },
    { name: "Detergente 1 kg", sku: "ASE-002", barcode: "7501055320002", cat: "Aseo", salePrice: 3.50, purchase: 2.40, stock: 25, low: 6 },
    { name: "Cuaderno 100 hojas", sku: "PAP-001", barcode: "7501055330001", cat: "Papelería", salePrice: 2.25, purchase: 1.50, stock: 40, low: 10 },
    { name: "Lapicero azul", sku: "PAP-002", barcode: "7501055330002", cat: "Papelería", salePrice: 0.45, purchase: 0.20, stock: 150, low: 30 },
  ];

  const productIds: Record<string, string> = {};
  for (const p of products) {
    const existing = await prisma.product.findFirst({ where: { businessId: business.id, sku: p.sku } });
    if (existing) {
      productIds[p.sku] = existing.id;
      continue;
    }
    const product = await prisma.product.create({
      data: {
        businessId: business.id,
        name: p.name,
        sku: p.sku,
        barcode: p.barcode,
        categoryId: catIds[p.cat]!,
        unitId: unitIds["unit"]!,
        purchasePrice: p.purchase,
        purchaseCurrencyId: "USD",
        salePrice: p.salePrice,
        saleCurrencyId: "USD",
        trackInventory: true,
        prices: {
          create: [
            { currencyId: "HNL", price: Math.round(p.salePrice * 24.75 * 100) / 100 },
          ],
        },
      },
    });
    productIds[p.sku] = product.id;
    const inv = await prisma.inventory.create({
      data: { businessId: business.id, productId: product.id, quantity: p.stock, lowStockThreshold: p.low },
    });
    await prisma.inventoryMovement.create({
      data: {
        businessId: business.id, inventoryId: inv.id, type: "IN", refType: "OPENING",
        quantity: p.stock, balanceAfter: p.stock, note: "Stock inicial", unitCost: p.purchase,
      },
    });
  }

  console.log("→ Clientes…");
  const customers: Array<{ name: string; taxId?: string; email?: string; phone?: string }> = [
    { name: "Cliente general" },
    { name: "María Fernández", taxId: "0801199700123", email: "maria@example.com", phone: "+504 8888-1111" },
    { name: "Comercial La Esperanza", taxId: "0801902200555", email: "ventas@esperanza.example", phone: "+504 2222-3333" },
  ];
  const customerIds: string[] = [];
  for (const c of customers) {
    const existing = await prisma.customer.findFirst({ where: { businessId: business.id, name: c.name } });
    if (existing) {
      customerIds.push(existing.id);
      continue;
    }
    const created = await prisma.customer.create({
      data: { businessId: business.id, ...c, address: c.name === "Comercial La Esperanza" ? "Comayagüela, Honduras" : null },
    });
    customerIds.push(created.id);
  }

  console.log("→ Venta de ejemplo (consistente, si no existe)…");
  const saleCount = await prisma.sale.count({ where: { businessId: business.id } });
  if (saleCount === 0) {
    const seq = await prisma.documentSequence.findFirstOrThrow({
      where: { businessId: business.id, type: "SALE", series: "A" },
    });
    const seqNumber = seq.nextNumber;
    const year = new Date().getFullYear();
    const saleNumber = `V${seq.series}-${year}-${String(seqNumber).padStart(6, "0")}`;
    await prisma.documentSequence.update({ where: { id: seq.id }, data: { nextNumber: seq.nextNumber + 1 } });

    // Línea 1: 3x Coca-Cola 1.25 (sin impuesto para simplicidad de demo), Línea 2: 1x Detergente 3.50
    const qty1 = 3, price1 = 1.25, qty2 = 1, price2 = 3.5;
    const line1 = qty1 * price1; // 3.75
    const line2 = qty2 * price2; // 3.50
    const subtotal = line1 + line2; // 7.25
    const total = subtotal;
    const customerId = customerIds[1]!;

    const sale = await prisma.sale.create({
      data: {
        businessId: business.id,
        number: saleNumber,
        customerId,
        userId: demoUser.id,
        currencyId: "USD",
        exchangeRate: 1,
        subtotal,
        discountTotal: 0,
        taxTotal: 0,
        total,
        totalInPrimary: total,
        paidTotal: total,
        paymentStatus: "PAID",
        status: "COMPLETED",
        notes: "Venta de demostración",
        items: {
          create: [
            { productId: productIds["BEB-001"]!, name: "Coca-Cola 600 ml", sku: "BEB-001", unitId: unitIds["unit"]!, quantity: qty1, unitPrice: price1, discountRate: 0, discountAmount: 0, taxRate: 0, taxAmount: 0, lineTotal: line1, unitCost: 0.85 },
            { productId: productIds["ASE-002"]!, name: "Detergente 1 kg", sku: "ASE-002", unitId: unitIds["unit"]!, quantity: qty2, unitPrice: price2, discountRate: 0, discountAmount: 0, taxRate: 0, taxAmount: 0, lineTotal: line2, unitCost: 2.40 },
          ],
        },
      },
    });

    const payment = await prisma.payment.create({
      data: {
        businessId: business.id, saleId: sale.id, customerId,
        amount: total, currencyId: "USD", exchangeRate: 1, convertedAmount: total,
        method: "CASH", status: "COMPLETED", userId: demoUser.id,
      },
    });
    await prisma.paymentAllocation.create({
      data: { paymentId: payment.id, saleId: sale.id, businessId: business.id, amount: total },
    });
    await prisma.currencyConversion.create({
      data: { businessId: business.id, sourceCurrencyId: "USD", targetCurrencyId: "USD", sourceAmount: total, convertedAmount: total, rate: 1, refType: "SALE", refId: sale.id },
    });

    const inv1 = await prisma.inventory.findUniqueOrThrow({ where: { productId: productIds["BEB-001"]! } });
    const inv2 = await prisma.inventory.findUniqueOrThrow({ where: { productId: productIds["ASE-002"]! } });
    await prisma.inventory.update({ where: { id: inv1.id }, data: { quantity: inv1.quantity.minus(qty1) } });
    await prisma.inventory.update({ where: { id: inv2.id }, data: { quantity: inv2.quantity.minus(qty2) } });
    await prisma.inventoryMovement.createMany({
      data: [
        { businessId: business.id, inventoryId: inv1.id, type: "OUT", refType: "SALE", refId: sale.id, quantity: qty1, balanceAfter: inv1.quantity.minus(qty1), userId: demoUser.id, note: `Venta ${saleNumber}` },
        { businessId: business.id, inventoryId: inv2.id, type: "OUT", refType: "SALE", refId: sale.id, quantity: qty2, balanceAfter: inv2.quantity.minus(qty2), userId: demoUser.id, note: `Venta ${saleNumber}` },
      ],
    });
  }

  console.log("✅ Seed completado. Demo: demo@dhrico.app / Demo1234!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

// POS Podda AI Agent — Validated Action Executor for All Shop Operations
import { getFirestoreModule, createSecondaryEmployeeAuth } from './firebase.js';
import { savePrintSettings } from './printing.js?v=20261224c';
import { validateText, validatePhone, validateVatNumber } from './validation.js?v=20261224c';

export const ALLOWED_ACTION_TYPES = new Set([
  'add_product',
  'add_to_cart',
  'update_stock',
  'update_product',
  'add_service',
  'add_expense',
  'add_customer',
  'settle_credit',
  'update_shop_settings',
  'update_printer_settings',
  'add_supplier',
  'add_employee',
  'navigate'
]);

export function formatActionSummary(action) {
  if (!action || !action.type) return [];
  const p = action.params || {};
  switch (action.type) {
    case 'add_to_cart':
      return [
        ['Product', p.productName],
        ['Quantity', `${p.qty || 1}${p.unit ? ' ' + p.unit : ''}`]
      ];
    case 'add_product':
      return [
        ['Product', p.name],
        ['Selling Price', `LKR ${Number(p.sellingPrice || 0).toLocaleString('en-US')}`],
        ['Cost Price', `LKR ${Number(p.costPrice || 0).toLocaleString('en-US')}`],
        ['Stock', `${p.currentStock ?? 0} ${p.baseUnit || 'pcs'}`],
        ...(p.expiryDate ? [['Expiry Date', p.expiryDate]] : []),
        ...(p.barcode ? [['Barcode', p.barcode]] : [])
      ];
    case 'update_stock':
      return [
        ['Product', p.productName],
        ['Change Qty', `${Number(p.deltaQty || 0) >= 0 ? '+' : ''}${p.deltaQty}`],
        ...(p.costPrice != null ? [['New Cost', `LKR ${Number(p.costPrice).toLocaleString('en-US')}`]] : []),
        ...(p.sellingPrice != null ? [['New Selling Price', `LKR ${Number(p.sellingPrice).toLocaleString('en-US')}`]] : []),
        ...(p.expiryDate ? [['Expiry Date', p.expiryDate]] : [])
      ];
    case 'update_product':
      return [
        ['Product', p.productName],
        ...(p.sellingPrice != null ? [['Selling Price', `LKR ${Number(p.sellingPrice).toLocaleString('en-US')}`]] : []),
        ...(p.costPrice != null ? [['Cost Price', `LKR ${Number(p.costPrice).toLocaleString('en-US')}`]] : []),
        ...(p.lowStockThreshold != null ? [['Low Stock Alert', String(p.lowStockThreshold)]] : []),
        ...(p.expiryDate ? [['Expiry Date', p.expiryDate]] : [])
      ];
    case 'add_service':
      return [
        ['Service', p.name],
        ['Price', p.isVariablePrice ? 'Set at Checkout' : `LKR ${Number(p.sellingPrice || 0).toLocaleString('en-US')}`],
        ...(p.costPrice != null ? [['Cost Price', `LKR ${Number(p.costPrice).toLocaleString('en-US')}`]] : [])
      ];
    case 'add_expense':
      return [
        ['Title', p.title],
        ['Amount', `LKR ${Number(p.amount || 0).toLocaleString('en-US')}`],
        ['Category', p.category || 'Other']
      ];
    case 'add_customer':
      return [
        ['Name', p.name],
        ...(p.mobile ? [['Mobile', p.mobile]] : []),
        ...(Number(p.openingBalance || 0) > 0 ? [['Opening Balance', `LKR ${Number(p.openingBalance).toLocaleString('en-US')}`]] : [])
      ];
    case 'settle_credit':
      return [
        ['Customer', p.customerName],
        ['Payment Amount', `LKR ${Number(p.amount || 0).toLocaleString('en-US')}`]
      ];
    case 'update_shop_settings':
      return Object.entries(p)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => [k, String(v)]);
    case 'update_printer_settings':
      return Object.entries(p)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => [k, String(v)]);
    case 'add_supplier':
      return [
        ['Company', p.companyName],
        ...(p.contactName ? [['Contact', p.contactName]] : []),
        ...(p.phone ? [['Phone', p.phone]] : [])
      ];
    case 'add_employee':
      return [
        ['Name', p.name],
        ['Username', p.username],
        ['Role', p.role || 'cashier']
      ];
    default:
      return Object.entries(p).map(([k, v]) => [k, String(v)]);
  }
}

export async function executeAiAction(action, { profile, navigate, onRefreshProfile }) {
  if (!action || !ALLOWED_ACTION_TYPES.has(action.type)) {
    throw new Error('Unsupported AI action.');
  }
  const p = action.params || {};
  const shopId = profile.shopId || profile.uid;
  const { db, collection, doc, setDoc, updateDoc, getDocs, query, where, increment, Timestamp } = await getFirestoreModule();

  if (action.type === 'navigate') {
    if (navigate && p.route) navigate(p.route);
    return { message: `Opened ${p.route}.` };
  }

  if (action.type === 'add_to_cart') {
    const qty = Number(p.qty || 1);
    const productName = String(p.productName || '').trim();
    if (!productName) throw new Error('Product name is required.');
    if (typeof window !== 'undefined' && typeof window.posAddItemByName === 'function') {
      const res = window.posAddItemByName(productName, qty);
      if (!res.ok) throw new Error(res.error);
      return { message: `Added ${res.qty} ${res.unit} of "${res.name}" to cart.` };
    }
    if (typeof window !== 'undefined') {
      window.__posPendingAdd = { productName, qty };
    }
    if (navigate) navigate('pos');
    return { message: `Opening POS Counter and adding ${qty} of "${productName}" to cart...` };
  }

  if (action.type === 'update_printer_settings') {
    const patch = {};
    if (['thermal80', 'thermal58', 'a4'].includes(p.paper)) {
      patch.paper = p.paper;
      if (p.paper === 'a4') patch.mode = 'browser';
    }
    if (['direct', 'browser'].includes(p.mode) && patch.paper !== 'a4') patch.mode = p.mode;
    if (typeof p.auto === 'boolean') patch.auto = p.auto;
    if (typeof p.drawer === 'boolean') patch.drawer = p.drawer;
    if (typeof p.printLogo === 'boolean') patch.printLogo = p.printLogo;
    if (typeof p.narrow80 === 'boolean') patch.narrow80 = p.narrow80;
    if (p.marginMm != null && [0, 2, 4, 6].includes(Number(p.marginMm))) patch.marginMm = Number(p.marginMm);
    savePrintSettings(patch);
    return { message: 'Printer settings updated on this device.' };
  }

  if (action.type === 'update_shop_settings') {
    const patch = {};
    if (p.shopName != null) {
      const c = validateText(p.shopName, { label: 'Shop name', required: true, min: 2, max: 100 });
      if (!c.ok) throw new Error(c.error);
      patch.shopName = c.value;
    }
    if (p.shopAddress != null) {
      const c = validateText(p.shopAddress, { label: 'Shop address', required: false, max: 300 });
      if (!c.ok) throw new Error(c.error);
      patch.shopAddress = c.value;
    }
    if (p.shopMobile != null) {
      const c = validatePhone(p.shopMobile, { label: 'Shop phone', required: false });
      if (!c.ok) throw new Error(c.error);
      patch.shopMobile = c.value;
    }
    if (p.invoiceFooterMessage != null) {
      const c = validateText(p.invoiceFooterMessage, { label: 'Receipt footer', required: false, max: 500 });
      if (!c.ok) throw new Error(c.error);
      patch.invoiceFooterMessage = c.value;
    }
    if (typeof p.isVatRegistered === 'boolean') patch.isVatRegistered = p.isVatRegistered;
    if (p.vatNumber != null) {
      const c = validateVatNumber(p.vatNumber);
      if (!c.ok) throw new Error(c.error);
      patch.vatNumber = c.value || null;
    }
    if (p.vatPercentage != null) {
      patch.vatPercentage = Math.max(0, Math.min(100, Number(p.vatPercentage)));
    }
    if (Object.keys(patch).length === 0) throw new Error('No valid shop settings provided.');
    await updateDoc(doc(db, 'users', profile.uid), patch);
    if (onRefreshProfile) await onRefreshProfile();
    return { message: 'Shop settings updated successfully.' };
  }

  if (action.type === 'add_product') {
    const nameCheck = validateText(p.name, { label: 'Product name', required: true, min: 1, max: 100 });
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    const sellingPrice = Number(p.sellingPrice);
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) throw new Error('Invalid selling price.');
    const costPrice = Number(p.costPrice || 0);
    const currentStock = Number(p.currentStock ?? 0);
    const stockType = p.stockType === 'weight' ? 'weight' : 'unit';
    const baseUnit = stockType === 'weight' ? (p.baseUnit === 'L' ? 'L' : 'kg') : 'pcs';
    const expiryDate = p.expiryDate ? Timestamp.fromDate(new Date(String(p.expiryDate).slice(0, 10) + 'T00:00:00')) : null;
    const ref = doc(collection(db, 'users', shopId, 'products'));
    await setDoc(ref, {
      id: ref.id,
      name: nameCheck.value,
      barcode: p.barcode ? String(p.barcode).trim() : null,
      sellingPrice,
      costPrice: Number.isFinite(costPrice) ? costPrice : 0,
      currentStock: Number.isFinite(currentStock) ? currentStock : 0,
      lowStockThreshold: Number(p.lowStockThreshold ?? 5),
      expiryDate,
      stockType,
      baseUnit,
      buyingOptions: [],
      productType: 'PHYSICAL',
      isVariablePrice: false,
      isActive: true,
      isTaxable: true,
      createdAt: Timestamp.now()
    });
    return { message: `Product "${nameCheck.value}" added successfully.` };
  }

  if (action.type === 'update_stock' || action.type === 'update_product') {
    const targetName = String(p.productName || '').trim().toLowerCase();
    if (!targetName) throw new Error('Product name is required.');
    const snap = await getDocs(query(collection(db, 'users', shopId, 'products'), where('isActive', '==', true)));
    const match = snap.docs.find((d) => String(d.data().name || '').trim().toLowerCase() === targetName)
      || snap.docs.find((d) => String(d.data().name || '').trim().toLowerCase().includes(targetName));
    if (!match) throw new Error(`Product "${p.productName}" not found.`);
    const patch = {};
    if (action.type === 'update_stock') {
      const delta = Number(p.deltaQty);
      if (!Number.isFinite(delta) || delta === 0) throw new Error('Enter a valid non-zero quantity.');
      patch.currentStock = increment(delta);
    }
    if (p.sellingPrice != null) patch.sellingPrice = Number(p.sellingPrice);
    if (p.costPrice != null) patch.costPrice = Number(p.costPrice);
    if (p.lowStockThreshold != null) patch.lowStockThreshold = Number(p.lowStockThreshold);
    if (p.expiryDate) patch.expiryDate = Timestamp.fromDate(new Date(String(p.expiryDate).slice(0, 10) + 'T00:00:00'));
    await updateDoc(match.ref, patch);
    return { message: `Updated "${match.data().name}".` };
  }

  if (action.type === 'add_service') {
    const nameCheck = validateText(p.name, { label: 'Service name', required: true, min: 1, max: 100 });
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    const ref = doc(collection(db, 'users', shopId, 'products'));
    await setDoc(ref, {
      id: ref.id,
      name: nameCheck.value,
      barcode: null,
      sellingPrice: p.isVariablePrice ? 0 : Number(p.sellingPrice || 0),
      costPrice: Number(p.costPrice || 0),
      currentStock: 0,
      lowStockThreshold: 0,
      stockType: 'service',
      baseUnit: 'service',
      productType: 'SERVICE',
      isVariablePrice: Boolean(p.isVariablePrice),
      linkedStock: [],
      isActive: true,
      isTaxable: true,
      createdAt: Timestamp.now()
    });
    return { message: `Service "${nameCheck.value}" added.` };
  }

  if (action.type === 'add_expense') {
    const titleCheck = validateText(p.title, { label: 'Expense title', required: true, min: 1, max: 120 });
    if (!titleCheck.ok) throw new Error(titleCheck.error);
    const amount = Number(p.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid expense amount.');
    const ref = doc(collection(db, 'shops', shopId, 'expenses'));
    await setDoc(ref, {
      id: ref.id,
      title: titleCheck.value,
      category: String(p.category || 'Other').slice(0, 40),
      amount,
      paymentMethod: 'CASH',
      date: Timestamp.now(),
      recordedById: profile.uid,
      recordedByName: profile.name || 'Owner'
    });
    return { message: `Expense "${titleCheck.value}" (LKR ${amount.toLocaleString('en-US')}) recorded.` };
  }

  if (action.type === 'add_customer') {
    const nameCheck = validateText(p.name, { label: 'Customer name', required: true, min: 2, max: 100 });
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    const mobCheck = validatePhone(p.mobile || '', { label: 'Mobile number', required: false });
    if (!mobCheck.ok) throw new Error(mobCheck.error);
    const ref = doc(collection(db, 'users', shopId, 'customers'));
    await setDoc(ref, {
      id: ref.id,
      name: nameCheck.value,
      mobile: mobCheck.value || '',
      currentBalance: Math.max(0, Number(p.openingBalance || 0)),
      createdAt: Timestamp.now()
    });
    return { message: `Customer "${nameCheck.value}" added to Naya Potha.` };
  }

  if (action.type === 'settle_credit') {
    const targetName = String(p.customerName || '').trim().toLowerCase();
    const amount = Number(p.amount);
    if (!targetName || !Number.isFinite(amount) || amount <= 0) throw new Error('Customer name and valid amount required.');
    const snap = await getDocs(collection(db, 'users', shopId, 'customers'));
    const match = snap.docs.find((d) => String(d.data().name || '').trim().toLowerCase() === targetName)
      || snap.docs.find((d) => String(d.data().name || '').trim().toLowerCase().includes(targetName));
    if (!match) throw new Error(`Customer "${p.customerName}" not found.`);
    await updateDoc(match.ref, { currentBalance: increment(-amount) });
    return { message: `Recorded LKR ${amount.toLocaleString('en-US')} payment for "${match.data().name}".` };
  }

  if (action.type === 'add_supplier') {
    const compCheck = validateText(p.companyName, { label: 'Company name', required: true, min: 2, max: 100 });
    if (!compCheck.ok) throw new Error(compCheck.error);
    const ref = doc(collection(db, 'shops', shopId, 'suppliers'));
    await setDoc(ref, {
      id: ref.id,
      shopId,
      companyName: compCheck.value,
      name: p.contactName ? String(p.contactName).trim() : compCheck.value,
      phone: p.phone ? String(p.phone).trim() : '',
      createdAt: Timestamp.now()
    });
    return { message: `Supplier "${compCheck.value}" added.` };
  }

  if (action.type === 'add_employee') {
    if (profile.role && profile.role !== 'owner') {
      throw new Error('Only the shop owner can create employee logins.');
    }
    const shopCode = String(profile.shopCode || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!shopCode) throw new Error('Set a Shop Code in Staff & Roles first before creating employee logins.');
    const nameCheck = validateText(p.name, { label: 'Employee name', required: true, min: 2, max: 80 });
    if (!nameCheck.ok) throw new Error(nameCheck.error);
    const username = String(p.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const password = String(p.password || '');
    if (!username || password.length < 6) throw new Error('Username and password (min 6 chars) are required.');
    const role = ['cashier', 'manager', 'stock keeper'].includes(String(p.role || '').toLowerCase()) ? String(p.role).toLowerCase() : 'cashier';
    const email = `${username}@${shopCode}.sme`;
    const newUid = await createSecondaryEmployeeAuth(email, password);
    const perms = role === 'manager'
      ? { CAN_CHECKOUT: true, CAN_VIEW_CREDIT: true, CAN_SETTLE_CREDIT: true, CAN_MANAGE_SHIFTS: true, CAN_MANAGE_INVENTORY: true, CAN_ADD_PRODUCTS: true, CAN_MANAGE_GRN: true, CAN_VIEW_SALES_REPORTS: false }
      : { CAN_CHECKOUT: true, CAN_VIEW_CREDIT: true, CAN_SETTLE_CREDIT: true, CAN_MANAGE_SHIFTS: true, CAN_MANAGE_INVENTORY: false, CAN_ADD_PRODUCTS: false, CAN_MANAGE_GRN: false, CAN_VIEW_SALES_REPORTS: false };
    await setDoc(doc(db, 'users', newUid), {
      uid: newUid,
      email,
      name: nameCheck.value,
      username,
      shopCode,
      role,
      shopId,
      permissions: perms,
      isActive: true,
      isDeleted: false,
      isVerified: true,
      createdAt: Timestamp.now()
    });
    return { message: `Employee login created for "${nameCheck.value}" (${username}@${shopCode}.sme).` };
  }

  throw new Error('Action not implemented.');
}

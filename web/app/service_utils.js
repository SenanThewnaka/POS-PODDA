export function isServiceItem(p) {
  return Boolean(
    p && (p.productType === 'SERVICE' || String(p.stockType || '').toLowerCase() === 'service')
  );
}

export function calcServiceCapacity(service, allProducts) {
  const links = (service?.linkedStock || []).filter((l) => Number(l.quantity || 0) > 0);
  if (links.length === 0) {
    return { unlimited: true, count: null, limitingItem: null };
  }

  let minCount = Infinity;
  let limitingItem = null;

  for (const link of links) {
    const prod = (allProducts || []).find((p) => p.id === link.productId);
    const avail = Math.max(0, Number(prod?.currentStock || 0));
    const req = Number(link.quantity);
    const possible = Math.floor((avail + 1e-9) / req);
    if (possible < minCount) {
      minCount = possible;
      limitingItem = prod?.name || link.productName || 'Linked Stock';
    }
  }

  return {
    unlimited: false,
    count: minCount === Infinity ? 0 : minCount,
    limitingItem
  };
}

export function calcWeightedAverageCost(oldStock, oldCost, addedQty, totalPaid, useLatestOnly = false) {
  const safeAdded = Math.max(0, Number(addedQty || 0));
  if (safeAdded <= 0) return Number(oldCost || 0);
  const safePaid = Math.max(0, Number(totalPaid || 0));
  const batchUnitCost = Number((safePaid / safeAdded).toFixed(2));
  const safeOldStock = Math.max(0, Number(oldStock || 0));
  const safeOldCost = Number(oldCost || 0);
  if (useLatestOnly || safeOldStock <= 0 || safeOldCost <= 0) {
    return batchUnitCost;
  }
  return Number((((safeOldStock * safeOldCost) + safePaid) / (safeOldStock + safeAdded)).toFixed(2));
}

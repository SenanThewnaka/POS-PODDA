import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:sme_buddy/features/inventory/product_model.dart';
import 'package:sme_buddy/features/inventory/product_repository.dart';
import 'package:sme_buddy/features/inventory/stock_adjustment_model.dart';
import 'package:sme_buddy/features/users/user_repository.dart';
import 'package:sme_buddy/utils/glass_card.dart';
import 'package:sme_buddy/utils/glass_scaffold.dart';
import 'package:sme_buddy/utils/unit_formatter.dart';

class StockAdjustmentsScreen extends ConsumerStatefulWidget {
  final int initialTab; // 0 = Adjustments & Wastage, 1 = Expiring Soon

  const StockAdjustmentsScreen({super.key, this.initialTab = 0});

  @override
  ConsumerState<StockAdjustmentsScreen> createState() => _StockAdjustmentsScreenState();
}

class _StockAdjustmentsScreenState extends ConsumerState<StockAdjustmentsScreen> {
  late int _selectedTab;

  @override
  void initState() {
    super.initState();
    _selectedTab = widget.initialTab;
  }

  void _showNewAdjustmentSheet({
    Product? preselectedProduct,
    double? prefilledQty,
    String? preselectedReason,
    String? batchId,
    int preselectedMode = 0, // 0: Remove (-), 1: Add (+), 2: Exact Count
  }) {
    final products = (ref.read(productsStreamProvider).value ?? [])
        .where((p) => p.isActive && !p.isService)
        .toList();

    if (products.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text("No physical products available to adjust.")),
      );
      return;
    }

    Product selectedProduct = preselectedProduct ?? products.first;
    int mode = preselectedMode;
    String reason = preselectedReason ?? StockAdjustmentReasons.all.first;
    final qtyCtrl = TextEditingController(
      text: prefilledQty != null
          ? (prefilledQty % 1 == 0 ? prefilledQty.toInt().toString() : prefilledQty.toString())
          : '',
    );
    final notesCtrl = TextEditingController();
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          final bg = isDark ? const Color(0xFF1C1C1E) : Colors.white;
          final subBg = isDark ? const Color(0xFF141416) : const Color(0xFFF3F4F6);

          return Padding(
            padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
            child: Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: bg,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          "Record Stock Adjustment",
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: isDark ? Colors.white : const Color(0xFF111827),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close),
                          onPressed: () => Navigator.pop(sheetCtx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: selectedProduct.id,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: "Product"),
                      items: products
                          .map((p) => DropdownMenuItem(
                                value: p.id,
                                child: Text(
                                  "${p.name} (Curr: ${UnitFormatter.format(p.currentStock, p.baseUnit)})",
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ))
                          .toList(),
                      onChanged: batchId != null
                          ? null
                          : (id) {
                              if (id == null) return;
                              setSheetState(() {
                                selectedProduct = products.firstWhere((p) => p.id == id);
                              });
                            },
                    ),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(
                        color: subBg,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          for (final entry in [(0, "Remove (-)"), (1, "Add (+)"), (2, "Exact Count")])
                            Expanded(
                              child: GestureDetector(
                                onTap: () => setSheetState(() => mode = entry.$1),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(vertical: 10),
                                  decoration: BoxDecoration(
                                    color: mode == entry.$1
                                        ? (entry.$1 == 0 ? Colors.redAccent : const Color(0xFF6366F1))
                                        : Colors.transparent,
                                    borderRadius: BorderRadius.circular(9),
                                  ),
                                  child: Text(
                                    entry.$2,
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: mode == entry.$1
                                          ? Colors.white
                                          : (isDark ? Colors.white60 : Colors.black54),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: qtyCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(
                        labelText: mode == 2 ? "Actual Counted Stock" : "Quantity",
                        hintText: mode == 2 ? "Enter physical count" : "e.g., 5",
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      "Reason",
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: isDark ? Colors.white70 : Colors.black87,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: StockAdjustmentReasons.all.map((r) {
                        return ChoiceChip(
                          label: Text(r, style: const TextStyle(fontSize: 12)),
                          selected: reason == r,
                          onSelected: (_) => setSheetState(() => reason = r),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: notesCtrl,
                      decoration: const InputDecoration(
                        labelText: "Notes (Optional)",
                        hintText: "Details for audit log",
                      ),
                    ),
                    const SizedBox(height: 18),
                    ElevatedButton(
                      onPressed: isSaving
                          ? null
                          : () async {
                              final inputQty = double.tryParse(qtyCtrl.text.trim());
                              if (inputQty == null || inputQty < 0 || (mode != 2 && inputQty == 0)) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text("Please enter a valid quantity."),
                                    backgroundColor: Colors.redAccent,
                                  ),
                                );
                                return;
                              }

                              double delta;
                              if (mode == 0) {
                                delta = -inputQty;
                              } else if (mode == 1) {
                                delta = inputQty;
                              } else {
                                delta = inputQty - selectedProduct.currentStock;
                              }

                              if (delta.abs() < 0.0001) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text("Stock count already matches current stock.")),
                                );
                                return;
                              }

                              setSheetState(() => isSaving = true);
                              try {
                                final user = ref.read(userProfileProvider).value;
                                await ref.read(productRepositoryProvider).recordStockAdjustment(
                                      product: selectedProduct,
                                      quantityChange: delta,
                                      reason: reason,
                                      batchId: batchId,
                                      notes: notesCtrl.text,
                                      adjustedById: user?.uid,
                                      adjustedByName: user?.name,
                                    );
                                ref.invalidate(expiringBatchesProvider);
                                if (mounted) {
                                  Navigator.pop(sheetCtx);
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(
                                      content: Text("Stock adjustment recorded."),
                                      backgroundColor: Colors.green,
                                    ),
                                  );
                                }
                              } catch (e) {
                                setSheetState(() => isSaving = false);
                                if (mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(content: Text("Error: $e"), backgroundColor: Colors.redAccent),
                                  );
                                }
                              }
                            },
                      child: isSaving
                          ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                          : const Text("Save Adjustment"),
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final subBg = isDark ? const Color(0xFF141416) : const Color(0xFFE5E7EB);

    return GlassScaffold(
      appBar: AppBar(
        title: const Text("Stock Adjustments & Expiry", style: TextStyle(fontWeight: FontWeight.bold)),
        backgroundColor: Colors.transparent,
        actions: [
          if (_selectedTab == 0)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: FilledButton.icon(
                onPressed: () => _showNewAdjustmentSheet(),
                icon: const Icon(Icons.add, size: 18),
                label: const Text("Adjust"),
              ),
            ),
        ],
      ),
      body: Column(
        children: [
          // Segmented Tab Toggle
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
            child: Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: subBg,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Row(
                children: [
                  for (final entry in [(0, "Adjustments & Wastage"), (1, "Expiring Soon")])
                    Expanded(
                      child: GestureDetector(
                        onTap: () => setState(() => _selectedTab = entry.$1),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 180),
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          decoration: BoxDecoration(
                            color: _selectedTab == entry.$1
                                ? (isDark ? const Color(0xFF2C2C2E) : Colors.white)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            entry.$2,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: _selectedTab == entry.$1 ? FontWeight.bold : FontWeight.w500,
                              color: _selectedTab == entry.$1
                                  ? (isDark ? Colors.white : const Color(0xFF111827))
                                  : (isDark ? Colors.white54 : Colors.black54),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),

          Expanded(
            child: _selectedTab == 0
                ? _buildAdjustmentsTab(isDark)
                : _buildExpiringTab(isDark),
          ),
        ],
      ),
    );
  }

  Widget _buildAdjustmentsTab(bool isDark) {
    final adjAsync = ref.watch(stockAdjustmentsStreamProvider);

    return adjAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (err, _) => Center(child: Text("Error: $err")),
      data: (list) {
        final double totalWastageCost = list
            .where((a) => a.quantityChange < 0)
            .fold(0.0, (sum, a) => sum + a.costImpact);

        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 100),
          children: [
            GlassCard(
              padding: const EdgeInsets.all(16),
              borderRadius: 16,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        "Total Adjustments",
                        style: TextStyle(fontSize: 12, color: isDark ? Colors.white60 : Colors.black54),
                      ),
                      Text(
                        "${list.length}",
                        style: TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.bold,
                          color: isDark ? Colors.white : const Color(0xFF111827),
                        ),
                      ),
                    ],
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        "Wastage Cost Impact",
                        style: TextStyle(fontSize: 12, color: isDark ? Colors.white60 : Colors.black54),
                      ),
                      Text(
                        "Rs. ${NumberFormat('#,##0.00').format(totalWastageCost)}",
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: Colors.redAccent,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            if (list.isEmpty)
              GlassCard(
                padding: const EdgeInsets.all(32),
                child: Column(
                  children: [
                    Icon(Icons.fact_check_outlined, size: 48, color: isDark ? Colors.white38 : Colors.black26),
                    const SizedBox(height: 12),
                    Text(
                      "No stock adjustments logged yet.",
                      style: TextStyle(color: isDark ? Colors.white60 : Colors.black54),
                    ),
                  ],
                ),
              )
            else
              ...list.map((adj) {
                final isPositive = adj.quantityChange > 0;
                final color = isPositive ? const Color(0xFF10B981) : Colors.redAccent;
                final sign = isPositive ? "+" : "";
                final qtyStr = adj.quantityChange % 1 == 0
                    ? adj.quantityChange.toInt().toString()
                    : adj.quantityChange.toStringAsFixed(2);

                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: GlassCard(
                    padding: const EdgeInsets.all(14),
                    borderRadius: 16,
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          decoration: BoxDecoration(
                            color: color.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            "$sign$qtyStr",
                            style: TextStyle(color: color, fontWeight: FontWeight.bold, fontSize: 14),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                adj.productName,
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 14,
                                  color: isDark ? Colors.white : const Color(0xFF111827),
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                "${adj.reason} • ${DateFormat('MMM d, hh:mm a').format(adj.adjustedAt)}${adj.adjustedByName != null ? ' • ${adj.adjustedByName}' : ''}",
                                style: TextStyle(fontSize: 11, color: isDark ? Colors.white54 : Colors.black54),
                              ),
                              if (adj.notes != null && adj.notes!.isNotEmpty)
                                Text(
                                  adj.notes!,
                                  style: TextStyle(fontSize: 11, fontStyle: FontStyle.italic, color: isDark ? Colors.white38 : Colors.black45),
                                ),
                            ],
                          ),
                        ),
                        if (adj.costImpact > 0)
                          Text(
                            "Rs. ${adj.costImpact.toStringAsFixed(0)}",
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              color: isDark ? Colors.white70 : Colors.black87,
                            ),
                          ),
                      ],
                    ),
                  ),
                );
              }),
          ],
        );
      },
    );
  }

  Widget _buildExpiringTab(bool isDark) {
    final expAsync = ref.watch(expiringBatchesProvider);

    return expAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (err, _) => Center(child: Text("Error: $err")),
      data: (items) {
        if (items.isEmpty) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.verified_outlined, size: 56, color: Color(0xFF10B981)),
                  const SizedBox(height: 12),
                  Text(
                    "No expired or expiring batches in the next 30 days.",
                    textAlign: TextAlign.center,
                    style: TextStyle(color: isDark ? Colors.white70 : Colors.black54, fontSize: 15),
                  ),
                ],
              ),
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 100),
          itemCount: items.length,
          itemBuilder: (ctx, idx) {
            final info = items[idx];
            final isExpired = info.isExpired;
            final badgeColor = isExpired ? Colors.redAccent : Colors.amber.shade700;
            final badgeText = isExpired
                ? "EXPIRED ${info.daysUntilExpiry.abs()}d ago"
                : (info.daysUntilExpiry == 0 ? "EXPIRES TODAY" : "Expires in ${info.daysUntilExpiry}d");

            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: GlassCard(
                padding: const EdgeInsets.all(14),
                borderRadius: 16,
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Flexible(
                                child: Text(
                                  info.product.name,
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 14,
                                    color: isDark ? Colors.white : const Color(0xFF111827),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(
                                  color: badgeColor.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  badgeText,
                                  style: TextStyle(color: badgeColor, fontSize: 10, fontWeight: FontWeight.bold),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            "Remaining: ${UnitFormatter.format(info.batch.currentStock, info.product.baseUnit)}"
                            "${info.batch.batchNumber != null ? ' • Batch: ${info.batch.batchNumber}' : ''}"
                            " • Exp: ${DateFormat('MMM d, yyyy').format(info.batch.expiryDate!)}",
                            style: TextStyle(fontSize: 12, color: isDark ? Colors.white54 : Colors.black54),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.redAccent,
                        side: const BorderSide(color: Colors.redAccent),
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      ),
                      onPressed: () => _showNewAdjustmentSheet(
                        preselectedProduct: info.product,
                        prefilledQty: info.batch.currentStock,
                        preselectedReason: 'Expired',
                        batchId: info.batch.id,
                        preselectedMode: 0,
                      ),
                      child: const Text("Write Off", style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }
}

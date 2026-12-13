import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:sme_buddy/features/procurement/grn_model.dart';
import 'package:sme_buddy/features/procurement/procurement_repository.dart';
import 'package:sme_buddy/features/procurement/create_grn_screen.dart';
import 'package:sme_buddy/features/procurement/suppliers_screen.dart';
import 'package:sme_buddy/utils/glass_scaffold.dart';
import 'package:sme_buddy/utils/glass_card.dart';
import 'package:sme_buddy/utils/responsive_layout.dart';
import 'package:sme_buddy/features/inventory/barcode_print_screen.dart';
import 'package:sme_buddy/features/inventory/product_model.dart';
import 'package:sme_buddy/features/inventory/product_repository.dart';
import 'package:sme_buddy/features/inventory/services/barcode_sticker_service.dart';

class GRNHistoryScreen extends ConsumerStatefulWidget {
  const GRNHistoryScreen({super.key});

  @override
  ConsumerState<GRNHistoryScreen> createState() => _GRNHistoryScreenState();
}

class _GRNHistoryScreenState extends ConsumerState<GRNHistoryScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  String _searchQuery = '';
  String _statusFilter = 'All'; // 'All' | 'Unpaid' | 'Paid'

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _printLabelsForGRN(GRNModel grn) async {
    final prodRepo = ref.read(productRepositoryProvider);
    final List<BarcodeLabelItem> labelItems = [];

    for (final item in grn.items) {
      Product? prod;
      try {
        prod = await prodRepo.getProductById(item.productId);
      } catch (_) {}

      final qty = item.quantity.toInt().clamp(1, 9999);
      if (prod != null) {
        labelItems.add(BarcodeLabelItem.fromProduct(prod, quantity: qty));
      } else {
        labelItems.add(BarcodeLabelItem(
          productId: item.productId,
          productName: item.productName,
          barcode: item.productId,
          price: item.sellingPrice,
          quantity: qty,
        ));
      }
    }

    if (!mounted) return;
    if (labelItems.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text("No items to print in this GRN")),
      );
      return;
    }

    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => BarcodePrintScreen(
          initialItems: labelItems,
        ),
      ),
    );
  }

  void _showRecordPaymentDialog(GRNModel grn) {
    final balanceDue = (grn.totalCost - grn.amountPaid).clamp(0.0, double.infinity);
    final amountCtrl = TextEditingController(text: balanceDue.toStringAsFixed(2));
    final notesCtrl = TextEditingController();
    String selectedMethod = 'CASH';
    bool isSaving = false;

    showDialog(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          return AlertDialog(
            backgroundColor: isDark ? const Color(0xFF1C1C1E) : Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
            title: Text(
              "Pay Supplier • ${grn.grnNumber}",
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 17,
                color: isDark ? Colors.white : const Color(0xFF111827),
              ),
            ),
            content: SizedBox(
              width: 400,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    "Balance Due: Rs. ${balanceDue.toStringAsFixed(2)}",
                    style: const TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold, fontSize: 14),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: amountCtrl,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(
                      labelText: "Payment Amount (Rs.)",
                      prefixText: "Rs. ",
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: selectedMethod,
                    decoration: const InputDecoration(labelText: "Payment Method"),
                    items: const [
                      DropdownMenuItem(value: 'CASH', child: Text("Cash")),
                      DropdownMenuItem(value: 'BANK', child: Text("Bank Transfer")),
                      DropdownMenuItem(value: 'CHEQUE', child: Text("Cheque")),
                    ],
                    onChanged: (v) {
                      if (v != null) setDialogState(() => selectedMethod = v);
                    },
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: notesCtrl,
                    decoration: const InputDecoration(
                      labelText: "Reference / Notes (Optional)",
                      hintText: "e.g., Bank slip # or cheque #",
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: isSaving ? null : () => Navigator.pop(dialogCtx),
                child: const Text("Cancel"),
              ),
              ElevatedButton(
                onPressed: isSaving
                    ? null
                    : () async {
                        final amt = double.tryParse(amountCtrl.text.trim()) ?? 0.0;
                        if (amt <= 0 || amt > balanceDue + 0.01) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text("Enter an amount between 0.01 and ${balanceDue.toStringAsFixed(2)}."),
                              backgroundColor: Colors.redAccent,
                            ),
                          );
                          return;
                        }
                        setDialogState(() => isSaving = true);
                        try {
                          await ref.read(procurementRepositoryProvider).recordSupplierPayment(
                                grn: grn,
                                amount: amt,
                                paymentMethod: selectedMethod,
                                notes: notesCtrl.text,
                              );
                          if (mounted) {
                            Navigator.pop(dialogCtx);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text("Recorded supplier payment of Rs. ${amt.toStringAsFixed(2)}."),
                                backgroundColor: Colors.green,
                              ),
                            );
                          }
                        } catch (e) {
                          setDialogState(() => isSaving = false);
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text("Error: $e"), backgroundColor: Colors.redAccent),
                            );
                          }
                        }
                      },
                child: isSaving
                    ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text("Confirm Payment"),
              ),
            ],
          );
        },
      ),
    );
  }

  void _showGRNDetails(GRNModel grn) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textColor = isDark ? Colors.white : const Color(0xFF111827);
    final subTextColor = isDark ? Colors.white60 : Colors.black54;
    final balanceDue = (grn.totalCost - grn.amountPaid).clamp(0.0, double.infinity);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: isDark ? const Color(0xFF1C1C1E) : Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: isDark ? Colors.white.withValues(alpha: 0.1) : const Color(0xFFE5E7EB)),
        ),
        title: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(grn.grnNumber,
                    style: TextStyle(color: textColor, fontWeight: FontWeight.bold, fontSize: 18)),
                Text(
                  DateFormat('MMM dd, yyyy • hh:mm a').format(grn.receivedAt),
                  style: TextStyle(color: subTextColor, fontSize: 12),
                ),
              ],
            ),
            _buildStatusChip(grn.paymentStatus),
          ],
        ),
        content: SizedBox(
          width: 550,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (grn.supplierName != null) ...[
                  Row(
                    children: [
                      const Icon(Icons.business, size: 16, color: Color(0xFF818CF8)),
                      const SizedBox(width: 6),
                      Text("Supplier: ${grn.supplierName}",
                          style: TextStyle(color: textColor, fontSize: 14)),
                    ],
                  ),
                  const SizedBox(height: 6),
                ],
                if (grn.invoiceNumber != null && grn.invoiceNumber!.isNotEmpty) ...[
                  Row(
                    children: [
                      Icon(Icons.receipt_long, size: 16, color: subTextColor),
                      const SizedBox(width: 6),
                      Text("Invoice Ref: ${grn.invoiceNumber}",
                          style: TextStyle(color: subTextColor, fontSize: 13)),
                    ],
                  ),
                  const SizedBox(height: 12),
                ],
                Divider(color: isDark ? Colors.white12 : Colors.black12),
                Text("Received Items",
                    style: TextStyle(color: textColor, fontWeight: FontWeight.bold, fontSize: 14)),
                const SizedBox(height: 8),
                ...grn.items.map((item) => Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(item.productName,
                                    style: TextStyle(color: textColor, fontSize: 13)),
                                Text(
                                  "${item.quantity} units @ Rs. ${item.unitCostPrice.toStringAsFixed(2)}",
                                  style: TextStyle(color: subTextColor, fontSize: 11),
                                ),
                              ],
                            ),
                          ),
                          Text(
                            "Rs. ${item.subTotal.toStringAsFixed(2)}",
                            style: TextStyle(
                                color: isDark ? Colors.cyanAccent : const Color(0xFF4F46E5),
                                fontWeight: FontWeight.bold,
                                fontSize: 13),
                          ),
                        ],
                      ),
                    )),
                Divider(color: isDark ? Colors.white12 : Colors.black12, height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text("Total Inward Cost:",
                        style: TextStyle(color: textColor, fontWeight: FontWeight.bold)),
                    Text(
                      "Rs. ${grn.totalCost.toStringAsFixed(2)}",
                      style: const TextStyle(
                          color: Color(0xFF10B981), fontWeight: FontWeight.bold, fontSize: 16),
                    ),
                  ],
                ),
                if (grn.amountPaid > 0) ...[
                  const SizedBox(height: 4),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text("Amount Paid:", style: TextStyle(color: subTextColor, fontSize: 13)),
                      Text(
                        "Rs. ${grn.amountPaid.toStringAsFixed(2)}",
                        style: TextStyle(color: textColor, fontSize: 13),
                      ),
                    ],
                  ),
                ],
                if (balanceDue > 0.01) ...[
                  const SizedBox(height: 4),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text("Balance Due:", style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold, fontSize: 13)),
                      Text(
                        "Rs. ${balanceDue.toStringAsFixed(2)}",
                        style: const TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                    ],
                  ),
                ],
                if (grn.notes != null && grn.notes!.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text("Notes: ${grn.notes!}",
                      style: TextStyle(color: subTextColor, fontSize: 12, fontStyle: FontStyle.italic)),
                ],
                Consumer(
                  builder: (c, ref, _) {
                    final paymentsAsync = ref.watch(supplierPaymentsStreamProvider);
                    final grnPayments = (paymentsAsync.value ?? []).where((p) => p.grnId == grn.id).toList();
                    if (grnPayments.isEmpty) return const SizedBox.shrink();
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Divider(color: isDark ? Colors.white12 : Colors.black12, height: 20),
                        Text("Payment History", style: TextStyle(color: textColor, fontWeight: FontWeight.bold, fontSize: 13)),
                        const SizedBox(height: 6),
                        ...grnPayments.map((p) => Padding(
                              padding: const EdgeInsets.symmetric(vertical: 3),
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    "${DateFormat('MMM d, yyyy').format(p.paidAt)} • ${p.paymentMethod}",
                                    style: TextStyle(color: subTextColor, fontSize: 12),
                                  ),
                                  Text(
                                    "Rs. ${p.amount.toStringAsFixed(2)}",
                                    style: const TextStyle(color: Color(0xFF10B981), fontWeight: FontWeight.bold, fontSize: 12),
                                  ),
                                ],
                              ),
                            )),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
        ),
        actions: [
          if (balanceDue > 0.01)
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF10B981),
                foregroundColor: Colors.white,
              ),
              icon: const Icon(Icons.payments_outlined, size: 16),
              label: const Text("Record Payment"),
              onPressed: () {
                Navigator.pop(ctx);
                _showRecordPaymentDialog(grn);
              },
            ),
          OutlinedButton.icon(
            icon: const Icon(Icons.qr_code_2, size: 16),
            label: const Text("Print Labels"),
            onPressed: () {
              Navigator.pop(ctx);
              _printLabelsForGRN(grn);
            },
          ),
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF6366F1),
              foregroundColor: Colors.white,
            ),
            icon: const Icon(Icons.edit, size: 16),
            label: const Text("Edit GRN"),
            onPressed: () {
              Navigator.pop(ctx);
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => CreateGRNScreen(existingGRN: grn)),
              );
            },
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text("Close"),
          ),
        ],
      ),
    );
  }

  Widget _buildStatusChip(String status) {
    Color bg;
    Color text;
    String label = status;

    switch (status) {
      case 'PAID':
        bg = Colors.green.withOpacity(0.2);
        text = Colors.greenAccent;
        label = "PAID";
        break;
      case 'CREDIT':
        bg = Colors.red.withOpacity(0.2);
        text = Colors.redAccent;
        label = "CREDIT";
        break;
      case 'PARTIAL':
        bg = Colors.amber.withOpacity(0.2);
        text = Colors.amberAccent;
        label = "PARTIAL";
        break;
      default:
        bg = Colors.white12;
        text = Colors.white70;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
      child: Text(label, style: TextStyle(color: text, fontWeight: FontWeight.bold, fontSize: 11)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final grnAsync = ref.watch(grnListStreamProvider);
    final isDesktop = ResponsiveLayout.isDesktop(context);

    return GlassScaffold(
      appBar: AppBar(
        title: const Text("Procurement & GRN Inward", style: TextStyle(fontWeight: FontWeight.bold)),
        backgroundColor: Colors.transparent,
        actions: [
          IconButton(
            onPressed: () {
              Navigator.push(context, MaterialPageRoute(builder: (_) => const SuppliersScreen()));
            },
            icon: const Icon(Icons.people_outline),
            tooltip: "Suppliers Directory",
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: const Color(0xFF6366F1),
        onPressed: () {
          Navigator.push(context, MaterialPageRoute(builder: (_) => const CreateGRNScreen()));
        },
        icon: const Icon(Icons.add_shopping_cart, color: Colors.white),
        label: const Text("NEW GRN (INWARD)", style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
      ),
      body: Column(
        children: [
          // Top search & action banner
          Padding(
            padding: const EdgeInsets.all(16.0),
            child: Row(
              children: [
                Expanded(
                  child: GlassCard(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    child: TextField(
                      controller: _searchCtrl,
                      style: TextStyle(color: Theme.of(context).brightness == Brightness.dark ? Colors.white : const Color(0xFF0F172A)),
                      decoration: InputDecoration(
                        hintText: "Search by GRN #, Supplier, or Invoice #...",
                        hintStyle: TextStyle(color: Theme.of(context).brightness == Brightness.dark ? Colors.white38 : Colors.black38),
                        prefixIcon: Icon(Icons.search, color: Theme.of(context).brightness == Brightness.dark ? Colors.white54 : Colors.black45),
                        suffixIcon: _searchQuery.isNotEmpty
                            ? IconButton(
                                icon: Icon(Icons.clear, color: Theme.of(context).brightness == Brightness.dark ? Colors.white54 : Colors.black45),
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() => _searchQuery = '');
                                },
                              )
                            : null,
                        border: InputBorder.none,
                      ),
                      onChanged: (val) => setState(() => _searchQuery = val.trim().toLowerCase()),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF1E293B),
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(color: Colors.white.withOpacity(0.1)),
                    ),
                  ),
                  onPressed: () {
                    Navigator.push(context, MaterialPageRoute(builder: (_) => const SuppliersScreen()));
                  },
                  icon: const Icon(Icons.business, color: Color(0xFF818CF8), size: 18),
                  label: const Text("Suppliers", style: TextStyle(color: Colors.white)),
                ),
              ],
            ),
          ),

          // GRN List / Grid
          Expanded(
            child: grnAsync.when(
              loading: () => const Center(child: CircularProgressIndicator(color: Color(0xFF6366F1))),
              error: (err, _) => Center(
                child: Text("Error: $err", style: const TextStyle(color: Colors.redAccent)),
              ),
              data: (grnList) {
                double totalPayable = 0.0;
                int unpaidCount = 0;
                for (final g in grnList) {
                  final due = (g.totalCost - g.amountPaid).clamp(0.0, double.infinity);
                  if (due > 0.01 && g.paymentStatus != 'PAID') {
                    totalPayable += due;
                    unpaidCount++;
                  }
                }

                final filtered = grnList.where((g) {
                  final due = (g.totalCost - g.amountPaid).clamp(0.0, double.infinity);
                  if (_statusFilter == 'Unpaid' && (due <= 0.01 || g.paymentStatus == 'PAID')) return false;
                  if (_statusFilter == 'Paid' && due > 0.01 && g.paymentStatus != 'PAID') return false;
                  if (_searchQuery.isEmpty) return true;
                  final matchGrn = g.grnNumber.toLowerCase().contains(_searchQuery);
                  final matchSupplier = g.supplierName?.toLowerCase().contains(_searchQuery) ?? false;
                  final matchInv = g.invoiceNumber?.toLowerCase().contains(_searchQuery) ?? false;
                  return matchGrn || matchSupplier || matchInv;
                }).toList();

                return Column(
                  children: [
                    // Accounts Payable Summary + Filter Chips
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: Column(
                        children: [
                          GlassCard(
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                            borderRadius: 16,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Expanded(
                                      child: Text(
                                        "Outstanding Payables ($unpaidCount GRNs)",
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: Theme.of(context).brightness == Brightness.dark ? Colors.white60 : Colors.black54,
                                        ),
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      "Rs. ${NumberFormat('#,##0.00').format(totalPayable)}",
                                      style: TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.bold,
                                        color: totalPayable > 0 ? Colors.redAccent : const Color(0xFF10B981),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: ['All', 'Unpaid', 'Paid'].map((status) {
                                    final selected = _statusFilter == status;
                                    return ChoiceChip(
                                      label: Text(status, style: const TextStyle(fontSize: 12)),
                                      selected: selected,
                                      onSelected: (_) => setState(() => _statusFilter = status),
                                    );
                                  }).toList(),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 8),
                        ],
                      ),
                    ),
                    Expanded(
                      child: filtered.isEmpty
                          ? Center(
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    Icons.inventory_2_outlined,
                                    size: 64,
                                    color: Theme.of(context).brightness == Brightness.dark ? Colors.white30 : Colors.black26,
                                  ),
                                  const SizedBox(height: 16),
                                  Text(
                                    _searchQuery.isEmpty ? "No GRN records match filter" : "No GRN records match '$_searchQuery'",
                                    style: TextStyle(
                                      color: Theme.of(context).brightness == Brightness.dark ? Colors.white70 : Colors.black54,
                                      fontSize: 16,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  ElevatedButton.icon(
                                    style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF6366F1)),
                                    onPressed: () {
                                      Navigator.push(context, MaterialPageRoute(builder: (_) => const CreateGRNScreen()));
                                    },
                                    icon: const Icon(Icons.add, color: Colors.white),
                                    label: const Text("Receive First Shipment", style: TextStyle(color: Colors.white)),
                                  ),
                                ],
                              ),
                            )
                          : (isDesktop
                              ? GridView.builder(
                                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                                    maxCrossAxisExtent: 450,
                                    mainAxisExtent: 180,
                                    crossAxisSpacing: 16,
                                    mainAxisSpacing: 16,
                                  ),
                                  itemCount: filtered.length,
                                  itemBuilder: (ctx, i) => _buildGRNCard(filtered[i]),
                                )
                              : ListView.builder(
                                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
                                  itemCount: filtered.length,
                                  itemBuilder: (ctx, i) => Padding(
                                    padding: const EdgeInsets.only(bottom: 12),
                                    child: _buildGRNCard(filtered[i]),
                                  ),
                                )),
                    ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildGRNCard(GRNModel grn) {
    return InkWell(
      onTap: () => _showGRNDetails(grn),
      borderRadius: BorderRadius.circular(16),
      child: GlassCard(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFF6366F1).withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Icon(Icons.inventory, color: Color(0xFF818CF8), size: 18),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              grn.grnNumber,
                              style: TextStyle(color: Theme.of(context).brightness == Brightness.dark ? Colors.white : const Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 15),
                              overflow: TextOverflow.ellipsis,
                            ),
                            Text(
                              DateFormat('MMM dd, yyyy').format(grn.receivedAt),
                              style: TextStyle(color: Theme.of(context).brightness == Brightness.dark ? Colors.white54 : const Color(0xFF64748B), fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                _buildStatusChip(grn.paymentStatus),
                const SizedBox(width: 4),
                IconButton(
                  icon: Icon(
                    Icons.qr_code_2,
                    size: 18,
                    color: Theme.of(context).brightness == Brightness.dark ? Colors.cyanAccent : Colors.cyan.shade700,
                  ),
                  tooltip: "Print Barcode Labels",
                  constraints: const BoxConstraints(),
                  padding: const EdgeInsets.all(4),
                  onPressed: () => _printLabelsForGRN(grn),
                ),
                const SizedBox(width: 2),
                IconButton(
                  icon: Icon(Icons.edit_outlined, size: 18, color: Theme.of(context).brightness == Brightness.dark ? Colors.white70 : Colors.black54),
                  tooltip: "Edit GRN",
                  constraints: const BoxConstraints(),
                  padding: const EdgeInsets.all(4),
                  onPressed: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => CreateGRNScreen(existingGRN: grn)),
                    );
                  },
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Icon(Icons.business, size: 14, color: Colors.white.withValues(alpha: 0.5)),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    grn.supplierName ?? "Direct / Internal",
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.8), fontSize: 13),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (grn.invoiceNumber != null && grn.invoiceNumber!.isNotEmpty) ...[
                  const SizedBox(width: 8),
                  Text(
                    "Inv: ${grn.invoiceNumber}",
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.4), fontSize: 11),
                  ),
                ],
              ],
            ),
            const Divider(color: Colors.white12, height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    "${grn.items.length} items received",
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  "Rs. ${grn.totalCost.toStringAsFixed(2)}",
                  style: const TextStyle(
                      color: Colors.cyanAccent, fontWeight: FontWeight.bold, fontSize: 16),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

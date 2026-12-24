import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:sme_buddy/features/reports/sale_model.dart';
import 'package:sme_buddy/features/reports/sales_repository.dart';
import 'package:sme_buddy/features/reports/profit_repository.dart';
import 'package:sme_buddy/features/reports/reports_screen.dart';
import 'package:sme_buddy/features/settings/printer_settings_service.dart';
import 'package:sme_buddy/features/settings/printer_settings_screen.dart';
import 'package:sme_buddy/features/users/user_repository.dart';
import 'package:sme_buddy/features/users/user_model.dart';
import 'package:sme_buddy/utils/responsive_layout.dart';
import 'package:url_launcher/url_launcher_string.dart';
import 'package:sme_buddy/utils/glass_card.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

class ReceiptScreen extends ConsumerStatefulWidget {
  final Sale sale;

  const ReceiptScreen({super.key, required this.sale});

  @override
  ConsumerState<ReceiptScreen> createState() => _ReceiptScreenState();
}

class _ReceiptScreenState extends ConsumerState<ReceiptScreen> {
  final FocusNode _keyboardFocusNode = FocusNode();
  bool _hasAutoPrinted = false;
  late Sale _currentSale;

  @override
  void initState() {
    super.initState();
    _currentSale = widget.sale;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_hasAutoPrinted) {
        final settings = ref.read(printerSettingsProvider);
        if (settings.autoPrint) {
          _hasAutoPrinted = true;
          final user = ref.read(shopOwnerProfileProvider).value ?? ref.read(userProfileProvider).value;
          _printReceipt(context, user);
        }
      }
    });
  }

  @override
  void dispose() {
    _keyboardFocusNode.dispose();
    super.dispose();
  }

  void _handleKey(KeyEvent event) {
    if (event is KeyDownEvent) {
      if (event.logicalKey == LogicalKeyboardKey.enter ||
          event.logicalKey == LogicalKeyboardKey.numpadEnter ||
          event.logicalKey == LogicalKeyboardKey.keyP) {
        final user = ref.read(shopOwnerProfileProvider).value ?? ref.read(userProfileProvider).value;
        _printReceipt(context, user);
      } else if (event.logicalKey == LogicalKeyboardKey.escape ||
          event.logicalKey == LogicalKeyboardKey.keyN) {
        Navigator.pop(context);
      }
    }
  }

  void _showVoidOrReturnDialog(BuildContext context) {
    bool isFullVoid = false;
    bool restockItems = true;
    String selectedReason = 'Customer Return';
    final customReasonCtrl = TextEditingController();
    bool isProcessing = false;

    final Map<String, double> returnQtys = {
      for (final item in _currentSale.items) item.productId: 0.0,
    };

    const reasons = [
      'Customer Return',
      'Wrong Item',
      'Damaged',
      'Price Error',
      'Other',
    ];

    showDialog(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          final surfaceColor = isDark ? const Color(0xFF1C1C1E) : Colors.white;
          final subSurfaceColor = isDark ? const Color(0xFF141416) : const Color(0xFFF3F4F6);

          double previewRefund = 0.0;
          if (isFullVoid) {
            previewRefund = _currentSale.netAmount;
          } else {
            for (final item in _currentSale.items) {
              previewRefund += (returnQtys[item.productId] ?? 0.0) * item.unitPrice;
            }
            previewRefund = previewRefund.clamp(0.0, _currentSale.netAmount);
          }

          return AlertDialog(
            backgroundColor: surfaceColor,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
            title: const Row(
              children: [
                Icon(Icons.assignment_return_outlined, color: Colors.redAccent),
                SizedBox(width: 8),
                Text("Return / Void Bill", style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              ],
            ),
            content: SizedBox(
              width: 460,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Segmented Toggle: Partial Return vs Full Void
                    Container(
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(
                        color: subSurfaceColor,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: GestureDetector(
                              onTap: () => setDialogState(() => isFullVoid = false),
                              child: Container(
                                padding: const EdgeInsets.symmetric(vertical: 10),
                                decoration: BoxDecoration(
                                  color: !isFullVoid ? const Color(0xFF6366F1) : Colors.transparent,
                                  borderRadius: BorderRadius.circular(9),
                                ),
                                child: Text(
                                  "Partial Return",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 13,
                                    color: !isFullVoid ? Colors.white : (isDark ? Colors.white70 : Colors.black54),
                                  ),
                                ),
                              ),
                            ),
                          ),
                          Expanded(
                            child: GestureDetector(
                              onTap: () => setDialogState(() => isFullVoid = true),
                              child: Container(
                                padding: const EdgeInsets.symmetric(vertical: 10),
                                decoration: BoxDecoration(
                                  color: isFullVoid ? Colors.redAccent : Colors.transparent,
                                  borderRadius: BorderRadius.circular(9),
                                ),
                                child: Text(
                                  "Full Void",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 13,
                                    color: isFullVoid ? Colors.white : (isDark ? Colors.white70 : Colors.black54),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),

                    if (!isFullVoid) ...[
                      Text(
                        "Select quantities to return:",
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                          color: isDark ? Colors.white70 : Colors.black87,
                        ),
                      ),
                      const SizedBox(height: 8),
                      ..._currentSale.items.map((item) {
                        final alreadyRet = _currentSale.returnedQuantityFor(item.productId);
                        final maxRet = (item.quantity - alreadyRet).clamp(0.0, double.infinity);
                        final currRet = returnQtys[item.productId] ?? 0.0;
                        final step = (maxRet % 1 == 0) ? 1.0 : 0.5;

                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                          decoration: BoxDecoration(
                            color: subSurfaceColor,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      item.productName,
                                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                    Text(
                                      "Avail: ${maxRet % 1 == 0 ? maxRet.toInt() : maxRet.toStringAsFixed(2)} • Rs. ${item.unitPrice.toStringAsFixed(2)}",
                                      style: TextStyle(fontSize: 11, color: isDark ? Colors.white54 : Colors.black54),
                                    ),
                                  ],
                                ),
                              ),
                              IconButton(
                                icon: const Icon(Icons.remove_circle_outline, size: 20),
                                onPressed: currRet <= 0
                                    ? null
                                    : () => setDialogState(() {
                                          returnQtys[item.productId] = (currRet - step).clamp(0.0, maxRet);
                                        }),
                              ),
                              Text(
                                currRet % 1 == 0 ? currRet.toInt().toString() : currRet.toStringAsFixed(2),
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                              ),
                              IconButton(
                                icon: const Icon(Icons.add_circle_outline, size: 20),
                                onPressed: currRet >= maxRet
                                    ? null
                                    : () => setDialogState(() {
                                          returnQtys[item.productId] = (currRet + step).clamp(0.0, maxRet);
                                        }),
                              ),
                            ],
                          ),
                        );
                      }),
                      const SizedBox(height: 8),
                    ],

                    Text(
                      "Reason:",
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                        color: isDark ? Colors.white70 : Colors.black87,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: reasons.map((r) {
                        final selected = selectedReason == r;
                        return ChoiceChip(
                          label: Text(r, style: const TextStyle(fontSize: 12)),
                          selected: selected,
                          onSelected: (_) => setDialogState(() => selectedReason = r),
                        );
                      }).toList(),
                    ),
                    if (selectedReason == 'Other') ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: customReasonCtrl,
                        decoration: const InputDecoration(
                          labelText: "Specify reason",
                          hintText: "Enter reason for return/void",
                        ),
                      ),
                    ],
                    const SizedBox(height: 12),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text("Restock returned items to inventory", style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                      value: restockItems,
                      onChanged: (v) => setDialogState(() => restockItems = v),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.redAccent.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Text("Refund Amount:", style: TextStyle(fontWeight: FontWeight.bold)),
                          Text(
                            "Rs. ${previewRefund.toStringAsFixed(2)}",
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Colors.redAccent),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: isProcessing ? null : () => Navigator.pop(dialogCtx),
                child: const Text("Cancel"),
              ),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: Colors.redAccent, foregroundColor: Colors.white),
                onPressed: (isProcessing || previewRefund <= 0)
                    ? null
                    : () async {
                        final reasonText = selectedReason == 'Other'
                            ? (customReasonCtrl.text.trim().isEmpty ? 'Other' : customReasonCtrl.text.trim())
                            : selectedReason;

                        setDialogState(() => isProcessing = true);
                        try {
                          final updatedSale = await ref.read(salesRepositoryProvider).voidOrReturnSale(
                                sale: _currentSale,
                                returnQuantities: returnQtys,
                                reason: reasonText,
                                isFullVoid: isFullVoid,
                                restockItems: restockItems,
                              );
                          if (mounted) {
                            setState(() => _currentSale = updatedSale);
                            ref.invalidate(pagedSalesProvider);
                            ref.invalidate(salesSummaryProvider);
                            ref.invalidate(profitSummaryProvider);
                            Navigator.pop(dialogCtx);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text(
                                  isFullVoid
                                      ? "Bill voided & Rs. ${previewRefund.toStringAsFixed(2)} reversed."
                                      : "Return processed for Rs. ${previewRefund.toStringAsFixed(2)}.",
                                ),
                                backgroundColor: Colors.green,
                              ),
                            );
                          }
                        } catch (e) {
                          setDialogState(() => isProcessing = false);
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text("Error: $e"), backgroundColor: Colors.redAccent),
                            );
                          }
                        }
                      },
                child: isProcessing
                    ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : Text(isFullVoid ? "Confirm Void" : "Confirm Return"),
              ),
            ],
          );
        },
      ),
    );
  }

  void _showEditCashDialog(BuildContext context) {
    final controller = TextEditingController(
      text: _currentSale.cashTendered % 1 == 0
          ? _currentSale.cashTendered.toInt().toString()
          : _currentSale.cashTendered.toString(),
    );
    final total = _currentSale.totalAmount;
    bool isSaving = false;

    showDialog(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          final double entered = double.tryParse(controller.text) ?? 0.0;
          final double change = (entered - total) > 0 ? (entered - total) : 0.0;

          return AlertDialog(
            backgroundColor: isDark ? const Color(0xFF1E293B) : Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
            title: Row(
              children: [
                const Icon(Icons.edit_note, color: Colors.cyanAccent),
                const SizedBox(width: 8),
                const Text("Correct Cash Tendered", style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
              ],
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  "Bill Total: Rs. ${total.toStringAsFixed(2)}",
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: controller,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  autofocus: true,
                  decoration: InputDecoration(
                    labelText: "Cash Received from Customer",
                    prefixText: "Rs. ",
                    filled: true,
                    fillColor: isDark ? const Color(0xFF0F172A) : Colors.grey.shade100,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onChanged: (_) => setDialogState(() {}),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    ActionChip(
                      label: Text("Exact (${total.toInt()})"),
                      onPressed: () {
                        controller.text = total.toInt().toString();
                        setDialogState(() {});
                      },
                    ),
                    ...[500, 1000, 2000, 5000].where((d) => d >= total || d == 500).map(
                          (denom) => ActionChip(
                            label: Text("Rs. $denom"),
                            onPressed: () {
                              controller.text = denom.toString();
                              setDialogState(() {});
                            },
                          ),
                        ),
                  ],
                ),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.green.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.green.withValues(alpha: 0.3)),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text("Recalculated Change Due:", style: TextStyle(fontWeight: FontWeight.w500)),
                      Text(
                        "Rs. ${change.toStringAsFixed(2)}",
                        style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.greenAccent, fontSize: 16),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialogCtx),
                child: const Text("Cancel"),
              ),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.cyanAccent,
                  foregroundColor: Colors.black,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                onPressed: isSaving
                    ? null
                    : () async {
                        final val = double.tryParse(controller.text);
                        if (val == null || val < total) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text("Cash given must be at least the bill total"),
                              backgroundColor: Colors.redAccent,
                            ),
                          );
                          return;
                        }
                        setDialogState(() => isSaving = true);
                        try {
                          final updated = await ref.read(salesRepositoryProvider).updateSalePaymentDetails(
                                saleId: _currentSale.id,
                                amountPaid: val,
                              );
                          if (mounted) {
                            setState(() {
                              _currentSale = updated;
                            });
                            Navigator.pop(dialogCtx);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text("Receipt updated! Change Due: Rs. ${updated.changeDue.toStringAsFixed(2)}"),
                                backgroundColor: const Color(0xFF10B981),
                              ),
                            );
                          }
                        } catch (e) {
                          setDialogState(() => isSaving = false);
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(content: Text("Failed to update: $e"), backgroundColor: Colors.red),
                            );
                          }
                        }
                      },
                child: isSaving
                    ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text("Save & Recalculate", style: TextStyle(fontWeight: FontWeight.bold)),
              ),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final sale = _currentSale;
    final currentUser = ref.watch(userProfileProvider).value;
    final user = ref.watch(shopOwnerProfileProvider).value ?? currentUser;
    final printerSettings = ref.watch(printerSettingsProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isDesktopOrTablet = context.isTabletOrDesktop;

    return Focus(
      autofocus: true,
      focusNode: _keyboardFocusNode,
      onKeyEvent: (node, event) {
        _handleKey(event);
        return KeyEventResult.handled;
      },
      child: Scaffold(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        extendBodyBehindAppBar: true,
        appBar: AppBar(
          title: Text(
            "Transaction Complete",
            style: TextStyle(
              fontWeight: FontWeight.bold,
              color: isDark ? Colors.white : Colors.black,
            ),
          ),
          backgroundColor: Colors.transparent,
          elevation: 0,
          centerTitle: true,
          automaticallyImplyLeading: false,
          actions: [
            if (!_currentSale.isVoided &&
                currentUser != null &&
                (currentUser.role == 'owner' || currentUser.uid == currentUser.shopId))
              Padding(
                padding: const EdgeInsets.only(right: 4),
                child: TextButton.icon(
                  onPressed: () => _showVoidOrReturnDialog(context),
                  icon: const Icon(Icons.assignment_return_outlined, size: 18, color: Colors.redAccent),
                  label: const Text(
                    "Return / Void",
                    style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                ),
              ),
            IconButton(
              icon: Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: isDark ? Colors.white10 : Colors.black12,
                  shape: BoxShape.circle,
                ),
                child: Icon(Icons.close, color: isDark ? Colors.white : Colors.black),
              ),
              onPressed: () => Navigator.pop(context),
            ),
            const SizedBox(width: 8),
          ],
        ),
        body: Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: isDark
                  ? [
                      Theme.of(context).primaryColorDark.withValues(alpha: 0.8),
                      Colors.black87,
                    ]
                  : [
                      Colors.white,
                      Colors.blue.shade50,
                    ],
            ),
          ),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 650),
              child: Column(
                children: [
                  SizedBox(height: kToolbarHeight + MediaQuery.of(context).padding.top + 8),

                  // Quick printer status badge
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 4),
                    child: InkWell(
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => const PrinterSettingsScreen()),
                        );
                      },
                      borderRadius: BorderRadius.circular(20),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        decoration: BoxDecoration(
                          color: isDark ? Colors.white10 : Colors.black.withValues(alpha: 0.05),
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(
                            color: isDark ? Colors.white12 : Colors.black12,
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.print, size: 14, color: Colors.cyanAccent),
                            const SizedBox(width: 6),
                            Text(
                              "Paper: ${printerSettings.paperSize} • ${printerSettings.autoPrint ? 'Auto-Print ON' : 'Manual Print'}${printerSettings.directPrint ? ' • Direct' : ''}",
                              style: TextStyle(
                                fontSize: 12,
                                color: isDark ? Colors.white70 : Colors.black54,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                            const SizedBox(width: 6),
                            const Icon(Icons.settings, size: 12, color: Colors.cyanAccent),
                          ],
                        ),
                      ),
                    ),
                  ),

                  Expanded(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 8),
                      child: GlassCard(
                        borderRadius: 24,
                        border: Border.all(color: isDark ? Colors.white24 : Colors.black12),
                        child: Padding(
                          padding: const EdgeInsets.all(24.0),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (sale.isVoided || sale.hasReturns) ...[
                                Container(
                                  padding: const EdgeInsets.all(14),
                                  margin: const EdgeInsets.only(bottom: 16),
                                  decoration: BoxDecoration(
                                    color: (sale.isVoided ? Colors.redAccent : Colors.amber).withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                      color: (sale.isVoided ? Colors.redAccent : Colors.amber).withValues(alpha: 0.5),
                                    ),
                                  ),
                                  child: Column(
                                    children: [
                                      Text(
                                        sale.isVoided
                                            ? "VOIDED BILL"
                                            : "PARTIALLY RETURNED • Refunded Rs. ${sale.refundedAmount.toStringAsFixed(2)}",
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 14,
                                          color: sale.isVoided ? Colors.redAccent : Colors.amber.shade700,
                                        ),
                                      ),
                                      if (sale.voidReason != null && sale.voidReason!.isNotEmpty) ...[
                                        const SizedBox(height: 4),
                                        Text(
                                          "Reason: ${sale.voidReason}${sale.voidedBy != null ? ' • By ${sale.voidedBy}' : ''}",
                                          textAlign: TextAlign.center,
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: isDark ? Colors.white70 : Colors.black87,
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ],
                              // SUCCESS ICON
                              Container(
                                width: 72,
                                height: 72,
                                decoration: BoxDecoration(
                                  color: Colors.green.withValues(alpha: 0.2),
                                  shape: BoxShape.circle,
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.green.withValues(alpha: 0.4),
                                      blurRadius: 20,
                                      spreadRadius: 5,
                                    ),
                                  ],
                                ),
                                child: const Icon(Icons.check_circle, color: Colors.greenAccent, size: 46),
                              ),
                              const SizedBox(height: 16),
                              const Center(
                                child: Text(
                                  "PAYMENT SUCCESSFUL",
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 18,
                                    color: Colors.green,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 24),

                              Text(
                                "Total Paid",
                                style: TextStyle(color: isDark ? Colors.white70 : Colors.black54),
                                textAlign: TextAlign.center,
                              ),
                              Text(
                                "Rs. ${sale.totalAmount.toStringAsFixed(2)}",
                                style: TextStyle(
                                  fontSize: 38,
                                  fontWeight: FontWeight.bold,
                                  color: isDark ? Colors.white : Colors.black,
                                ),
                                textAlign: TextAlign.center,
                              ),
                              const SizedBox(height: 8),
                              Text(
                                DateFormat('dd MMM yyyy, hh:mm a').format(sale.timestamp),
                                textAlign: TextAlign.center,
                                style: TextStyle(color: isDark ? Colors.white38 : Colors.grey),
                              ),
                              if (sale.paymentMethod == 'CREDIT' && sale.customerId != null)
                                const Padding(
                                  padding: EdgeInsets.only(top: 8),
                                  child: Text(
                                    "Added to Credit (Potha)",
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      color: Colors.redAccent,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),

                              if (sale.paymentMethod == 'CASH') ...[
                                const SizedBox(height: 16),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                                  decoration: BoxDecoration(
                                    color: isDark ? Colors.white.withValues(alpha: 0.05) : Colors.black.withValues(alpha: 0.03),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(color: isDark ? Colors.white10 : Colors.black12),
                                  ),
                                  child: Column(
                                    children: [
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Row(
                                            children: [
                                              Text(
                                                "Cash Tendered:",
                                                style: TextStyle(
                                                  fontSize: 14,
                                                  color: isDark ? Colors.white70 : Colors.black54,
                                                ),
                                              ),
                                              const SizedBox(width: 4),
                                              InkWell(
                                                onTap: () => _showEditCashDialog(context),
                                                borderRadius: BorderRadius.circular(6),
                                                child: Container(
                                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                                  decoration: BoxDecoration(
                                                    color: Colors.cyanAccent.withValues(alpha: 0.15),
                                                    borderRadius: BorderRadius.circular(6),
                                                  ),
                                                  child: const Row(
                                                    mainAxisSize: MainAxisSize.min,
                                                    children: [
                                                      Icon(Icons.edit, size: 13, color: Colors.cyanAccent),
                                                      SizedBox(width: 3),
                                                      Text(
                                                        "Edit",
                                                        style: TextStyle(fontSize: 11, color: Colors.cyanAccent, fontWeight: FontWeight.bold),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                          Text(
                                            "Rs. ${sale.cashTendered.toStringAsFixed(2)}",
                                            style: TextStyle(
                                              fontWeight: FontWeight.bold,
                                              fontSize: 15,
                                              color: isDark ? Colors.white : Colors.black,
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 8),
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          const Text(
                                            "Change Due:",
                                            style: TextStyle(
                                              fontSize: 15,
                                              fontWeight: FontWeight.bold,
                                              color: Color(0xFF10B981),
                                            ),
                                          ),
                                          Text(
                                            "Rs. ${sale.changeDue.toStringAsFixed(2)}",
                                            style: const TextStyle(
                                              fontSize: 18,
                                              fontWeight: FontWeight.bold,
                                              color: Color(0xFF10B981),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              ],

                              const SizedBox(height: 12),
                              // Receipt Barcode & ID Badge
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                decoration: BoxDecoration(
                                  color: isDark ? Colors.white.withValues(alpha: 0.04) : Colors.grey.shade100,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: isDark ? Colors.white10 : Colors.black12),
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(Icons.qr_code_2, size: 18, color: Colors.cyanAccent),
                                    const SizedBox(width: 8),
                                    Flexible(
                                      child: Text(
                                        "Bill #: ${sale.id}",
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontFamily: 'monospace',
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                          color: isDark ? Colors.white70 : Colors.black87,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    IconButton(
                                      icon: const Icon(Icons.copy, size: 15),
                                      tooltip: "Copy Bill ID",
                                      padding: EdgeInsets.zero,
                                      constraints: const BoxConstraints(),
                                      onPressed: () {
                                        Clipboard.setData(ClipboardData(text: sale.id));
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          const SnackBar(
                                            content: Text("Bill ID copied to clipboard"),
                                            duration: Duration(seconds: 1),
                                          ),
                                        );
                                      },
                                    ),
                                  ],
                                ),
                              ),

                              const SizedBox(height: 16),
                              Divider(color: isDark ? Colors.white12 : Colors.black12),

                              // Shop Info Preview
                              if (user != null) ...[
                                Text(
                                  user.shopName ?? "POS Podda",
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    color: isDark ? Colors.white : Colors.black,
                                  ),
                                ),
                                if (user.shopAddress != null)
                                  Text(
                                    user.shopAddress!,
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: isDark ? Colors.white54 : Colors.black54,
                                    ),
                                  ),
                                if (user.shopMobile != null && user.shopMobile!.isNotEmpty)
                                  Text(
                                    "Tel: ${user.shopMobile!}",
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: isDark ? Colors.white54 : Colors.black54,
                                    ),
                                  ),
                                if (user.isVatRegistered) ...[
                                  const SizedBox(height: 8),
                                  Center(
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                                      decoration: BoxDecoration(
                                        color: Colors.cyanAccent.withValues(alpha: 0.15),
                                        borderRadius: BorderRadius.circular(8),
                                        border: Border.all(color: Colors.cyanAccent.withValues(alpha: 0.5)),
                                      ),
                                      child: Column(
                                        children: [
                                          const Text(
                                            "TAX INVOICE",
                                            style: TextStyle(
                                              fontWeight: FontWeight.bold,
                                              fontSize: 14,
                                              letterSpacing: 1.5,
                                              color: Colors.cyanAccent,
                                            ),
                                          ),
                                          if (user.vatNumber != null && user.vatNumber!.isNotEmpty)
                                            Padding(
                                              padding: const EdgeInsets.only(top: 2),
                                              child: Text(
                                                "VAT Reg No: ${user.vatNumber}",
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.bold,
                                                  color: isDark ? Colors.white70 : Colors.black87,
                                                ),
                                              ),
                                            ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ] else if (user.vatNumber != null && user.vatNumber!.isNotEmpty) ...[
                                  const SizedBox(height: 4),
                                  Center(
                                    child: Text(
                                      "Reg No: ${user.vatNumber}",
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        color: isDark ? Colors.white70 : Colors.black87,
                                      ),
                                    ),
                                  ),
                                ],

                              if (sale.paymentMethod == 'SPLIT' && sale.splitPayments != null) ...[
                                const SizedBox(height: 16),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                                  decoration: BoxDecoration(
                                    color: isDark ? Colors.white.withValues(alpha: 0.05) : Colors.black.withValues(alpha: 0.03),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(color: isDark ? Colors.white10 : Colors.black12),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.stretch,
                                    children: [
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          const Text(
                                            "Split Breakdown",
                                            style: TextStyle(
                                              fontWeight: FontWeight.bold,
                                              fontSize: 14,
                                              color: Colors.purpleAccent,
                                            ),
                                          ),
                                          if ((sale.splitPayments!['CREDIT'] ?? 0) > 0)
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                              decoration: BoxDecoration(
                                                color: Colors.redAccent.withValues(alpha: 0.15),
                                                borderRadius: BorderRadius.circular(6),
                                              ),
                                              child: const Text(
                                                "Credit Due",
                                                style: TextStyle(color: Colors.redAccent, fontSize: 11, fontWeight: FontWeight.bold),
                                              ),
                                            ),
                                        ],
                                      ),
                                      const SizedBox(height: 10),
                                      if ((sale.splitPayments!['CASH'] ?? 0) > 0)
                                        Padding(
                                          padding: const EdgeInsets.only(bottom: 6.0),
                                          child: Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Row(
                                                children: const [
                                                  Icon(Icons.money, size: 16, color: Colors.greenAccent),
                                                  SizedBox(width: 6),
                                                  Text("Cash Paid:"),
                                                ],
                                              ),
                                              Text(
                                                "Rs. ${sale.splitPayments!['CASH']!.toStringAsFixed(2)}",
                                                style: const TextStyle(fontWeight: FontWeight.bold),
                                              ),
                                            ],
                                          ),
                                        ),
                                      if ((sale.splitPayments!['CARD'] ?? 0) > 0)
                                        Padding(
                                          padding: const EdgeInsets.only(bottom: 6.0),
                                          child: Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Row(
                                                children: const [
                                                  Icon(Icons.credit_card, size: 16, color: Colors.blueAccent),
                                                  SizedBox(width: 6),
                                                  Text("Card / Digital:"),
                                                ],
                                              ),
                                              Text(
                                                "Rs. ${sale.splitPayments!['CARD']!.toStringAsFixed(2)}",
                                                style: const TextStyle(fontWeight: FontWeight.bold),
                                              ),
                                            ],
                                          ),
                                        ),
                                      if ((sale.splitPayments!['CREDIT'] ?? 0) > 0)
                                        Padding(
                                          padding: const EdgeInsets.only(bottom: 6.0),
                                          child: Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Row(
                                                children: const [
                                                  Icon(Icons.person, size: 16, color: Colors.redAccent),
                                                  SizedBox(width: 6),
                                                  Text("Credit (Potha):", style: TextStyle(color: Colors.redAccent)),
                                                ],
                                              ),
                                              Text(
                                                "Rs. ${sale.splitPayments!['CREDIT']!.toStringAsFixed(2)}",
                                                style: const TextStyle(color: Colors.redAccent, fontWeight: FontWeight.bold),
                                              ),
                                            ],
                                          ),
                                        ),
                                      if (sale.changeDue > 0) ...[
                                        const Divider(height: 12),
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              "Cash Handed:",
                                              style: TextStyle(fontSize: 12, color: isDark ? Colors.white60 : Colors.black54),
                                            ),
                                            Text(
                                              "Rs. ${sale.cashTendered.toStringAsFixed(2)}",
                                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            const Text(
                                              "Change Due:",
                                              style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF10B981)),
                                            ),
                                            Text(
                                              "Rs. ${sale.changeDue.toStringAsFixed(2)}",
                                              style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF10B981), fontSize: 15),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ],
                                const SizedBox(height: 16),
                              ],

                              Text(
                                "Items Purchased",
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  color: isDark ? Colors.white70 : Colors.black54,
                                ),
                              ),
                              const SizedBox(height: 12),

                              // Items List UI
                              ...sale.items.map((item) => Padding(
                                    padding: const EdgeInsets.symmetric(vertical: 4),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.stretch,
                                      children: [
                                        Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Expanded(
                                              child: Text(
                                                "${item.quantity} x ${item.productName}",
                                                style: TextStyle(
                                                  fontSize: 15,
                                                  color: isDark ? Colors.white : Colors.black87,
                                                ),
                                              ),
                                            ),
                                            Text(
                                              "Rs. ${item.subTotal.toStringAsFixed(2)}",
                                              style: TextStyle(
                                                fontSize: 15,
                                                fontWeight: FontWeight.w500,
                                                color: isDark ? Colors.white : Colors.black87,
                                              ),
                                            ),
                                          ],
                                        ),
                                        if (item.description != null && item.description!.isNotEmpty)
                                          Padding(
                                            padding: const EdgeInsets.only(left: 16),
                                            child: Text(
                                              item.description!,
                                              style: TextStyle(
                                                fontSize: 13,
                                                fontStyle: FontStyle.italic,
                                                color: isDark ? Colors.white54 : Colors.black45,
                                              ),
                                            ),
                                          ),
                                      ],
                                    ),
                                  )),

                              const SizedBox(height: 12),
                              Divider(color: isDark ? Colors.white12 : Colors.black12),

                              // --- VAT & TOTAL SUMMARY ON SCREEN ---
                              if (user != null && user.isVatRegistered) ...[
                                () {
                                  final vatRate = user.vatPercentage;
                                  double taxableTotalInc = 0;
                                  double exemptTotal = 0;
                                  for (var item in sale.items) {
                                    if (item.isTaxable) {
                                      taxableTotalInc += item.subTotal;
                                    } else {
                                      exemptTotal += item.subTotal;
                                    }
                                  }
                                  final taxableBase = taxableTotalInc / (1 + (vatRate / 100));
                                  final vatAmount = taxableTotalInc - taxableBase;

                                  return Column(
                                    children: [
                                      if (exemptTotal > 0)
                                        Padding(
                                          padding: const EdgeInsets.symmetric(vertical: 2),
                                          child: Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Text("Exempt Items Total:", style: TextStyle(fontSize: 13, color: isDark ? Colors.white60 : Colors.black54)),
                                              Text("Rs. ${exemptTotal.toStringAsFixed(2)}", style: TextStyle(fontSize: 13, color: isDark ? Colors.white60 : Colors.black54)),
                                            ],
                                          ),
                                        ),
                                      if (taxableTotalInc > 0) ...[
                                        Padding(
                                          padding: const EdgeInsets.symmetric(vertical: 2),
                                          child: Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Text("Subtotal (Exc. VAT):", style: TextStyle(fontSize: 13, color: isDark ? Colors.white60 : Colors.black54)),
                                              Text("Rs. ${taxableBase.toStringAsFixed(2)}", style: TextStyle(fontSize: 13, color: isDark ? Colors.white60 : Colors.black54)),
                                            ],
                                          ),
                                        ),
                                        Padding(
                                          padding: const EdgeInsets.symmetric(vertical: 2),
                                          child: Row(
                                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                            children: [
                                              Text("VAT (${vatRate.toStringAsFixed(0)}%):", style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Colors.cyanAccent)),
                                              Text("Rs. ${vatAmount.toStringAsFixed(2)}", style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Colors.cyanAccent)),
                                            ],
                                          ),
                                        ),
                                      ],
                                      const SizedBox(height: 6),
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text("TOTAL (Inc. VAT):", style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: isDark ? Colors.white : Colors.black)),
                                          Text("Rs. ${sale.totalAmount.toStringAsFixed(2)}", style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: isDark ? Colors.cyanAccent : Colors.blueAccent)),
                                        ],
                                      ),
                                    ],
                                  );
                                }(),
                              ] else ...[
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Text("TOTAL:", style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: isDark ? Colors.white : Colors.black)),
                                    Text("Rs. ${sale.totalAmount.toStringAsFixed(2)}", style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: isDark ? Colors.cyanAccent : Colors.blueAccent)),
                                  ],
                                ),
                              ],
                              if (user?.invoiceFooterMessage != null)
                                Padding(
                                  padding: const EdgeInsets.only(top: 16),
                                  child: Text(
                                    user!.invoiceFooterMessage!,
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontStyle: FontStyle.italic,
                                      color: isDark ? Colors.white38 : Colors.black45,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),

                  // Actions
                  Container(
                    padding: const EdgeInsets.all(16),
                    child: Row(
                      children: [
                        Expanded(
                          child: ElevatedButton.icon(
                            onPressed: () => _printReceipt(context, user),
                            icon: const Icon(Icons.print),
                            label: Text(
                              isDesktopOrTablet ? "PRINT [Enter]" : "PRINT",
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                            ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.cyanAccent,
                              foregroundColor: Colors.black,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                              padding: const EdgeInsets.symmetric(vertical: 16),
                              elevation: 2,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: ElevatedButton.icon(
                            onPressed: () => _sharePdf(context, user),
                            icon: const Icon(Icons.share),
                            label: const Text("PDF", style: TextStyle(fontSize: 12)),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.blueAccent,
                              foregroundColor: Colors.white,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                              padding: const EdgeInsets.symmetric(vertical: 16),
                              elevation: 2,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        IconButton.filled(
                          onPressed: () => _shareSms(context, user),
                          icon: const Icon(Icons.message),
                          style: IconButton.styleFrom(
                            backgroundColor: Colors.orange,
                            foregroundColor: Colors.white,
                          ),
                          tooltip: "SMS",
                        ),
                      ],
                    ),
                  ),

                  // Close Big Button
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                    child: SizedBox(
                      width: double.infinity,
                      child: OutlinedButton(
                        onPressed: () => Navigator.pop(context),
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          side: BorderSide(
                            color: isDark
                                ? Colors.cyanAccent.withValues(alpha: 0.5)
                                : Colors.blue.withValues(alpha: 0.5),
                          ),
                          foregroundColor: isDark ? Colors.cyanAccent : Colors.blue,
                        ),
                        child: Text(
                          isDesktopOrTablet ? "START NEW SALE [Esc]" : "START NEW SALE",
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _printReceipt(BuildContext context, UserModel? user) async {
    final settings = ref.read(printerSettingsProvider);
    final pdf = await _generatePdf(user, paperSize: settings.paperSize);
    await ref.read(printerSettingsProvider.notifier).printDocument(
          doc: pdf,
          name: 'receipt_${_currentSale.id}',
        );
  }

  String _generateReceiptText(UserModel? user) {
    final sb = StringBuffer();
    sb.writeln("*${user?.shopName ?? "POS Podda Receipt"}*");
    if (user?.shopAddress != null && user!.shopAddress!.isNotEmpty) sb.writeln(user!.shopAddress!);
    if (user?.shopMobile != null && user!.shopMobile!.isNotEmpty) sb.writeln("Tel: ${user!.shopMobile}");
    if (user?.vatNumber != null && user!.vatNumber!.isNotEmpty) {
      if (user.isVatRegistered) {
        sb.writeln("VAT Reg No: ${user.vatNumber}");
      } else {
        sb.writeln("Reg No: ${user.vatNumber}");
      }
    }
    sb.writeln("Bill #: ${_currentSale.id}");
    sb.writeln("Date: ${DateFormat('dd MMM yyyy, hh:mm a').format(_currentSale.timestamp)}");
    sb.writeln("----------------");
    for (var item in _currentSale.items) {
      sb.writeln("${item.productName} x ${item.quantity} = ${item.subTotal}");
      if (item.description != null && item.description!.isNotEmpty) {
        sb.writeln("  (${item.description})");
      }
    }
    sb.writeln("----------------");
    if (user != null && user.isVatRegistered) {
      final vatRate = user.vatPercentage;
      
      double taxableTotalInc = 0;
      double exemptTotal = 0;
      for (var item in _currentSale.items) {
        if (item.isTaxable) {
          taxableTotalInc += item.subTotal;
        } else {
          exemptTotal += item.subTotal;
        }
      }
      
      final taxableBase = taxableTotalInc / (1 + (vatRate / 100));
      final vatAmount = taxableTotalInc - taxableBase;
      
      if (exemptTotal > 0) sb.writeln("Exempt Items Total: Rs. ${exemptTotal.toStringAsFixed(2)}");
      if (taxableTotalInc > 0) {
        sb.writeln("Taxable Base: Rs. ${taxableBase.toStringAsFixed(2)}");
        sb.writeln("VAT (${vatRate.toStringAsFixed(0)}%): Rs. ${vatAmount.toStringAsFixed(2)}");
      }
      sb.writeln("*TOTAL (Inc. VAT): Rs. ${_currentSale.totalAmount.toStringAsFixed(2)}*");
    } else {
      sb.writeln("*TOTAL: Rs. ${_currentSale.totalAmount.toStringAsFixed(2)}*");
    }
    if (_currentSale.paymentMethod == 'CASH') {
      sb.writeln("Cash Tendered: Rs. ${_currentSale.cashTendered.toStringAsFixed(2)}");
      sb.writeln("Change Due: Rs. ${_currentSale.changeDue.toStringAsFixed(2)}");
    } else if (_currentSale.paymentMethod == 'SPLIT' && _currentSale.splitPayments != null) {
      sb.writeln("Payment: SPLIT BILL");
      final splits = _currentSale.splitPayments!;
      if ((splits['CASH'] ?? 0) > 0) sb.writeln("  Cash: Rs. ${splits['CASH']!.toStringAsFixed(2)}");
      if ((splits['CARD'] ?? 0) > 0) sb.writeln("  Card: Rs. ${splits['CARD']!.toStringAsFixed(2)}");
      if ((splits['CREDIT'] ?? 0) > 0) sb.writeln("  Credit: Rs. ${splits['CREDIT']!.toStringAsFixed(2)}");
      if (_currentSale.changeDue > 0) {
        sb.writeln("  Cash Tendered: Rs. ${_currentSale.cashTendered.toStringAsFixed(2)}");
        sb.writeln("  Change Due: Rs. ${_currentSale.changeDue.toStringAsFixed(2)}");
      }
    }
    if (user?.invoiceFooterMessage != null) sb.writeln("\n${user!.invoiceFooterMessage}");
    return sb.toString();
  }

  Future<void> _sharePdf(BuildContext context, UserModel? user) async {
    final settings = ref.read(printerSettingsProvider);
    final pdf = await _generatePdf(user, paperSize: settings.paperSize);
    await Printing.sharePdf(
      bytes: await pdf.save(),
      filename: 'receipt_${_currentSale.timestamp.millisecondsSinceEpoch}.pdf',
    );
  }

  Future<void> _shareSms(BuildContext context, UserModel? user) async {
    final text = Uri.encodeComponent(_generateReceiptText(user));
    final url = "sms:?body=$text";

    try {
      if (await canLaunchUrlString(url)) {
        await launchUrlString(url);
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text("Cannot launch SMS"), backgroundColor: Colors.red),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text("Error: $e"), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<pw.Document> _generatePdf(UserModel? user, {String paperSize = '80mm'}) async {
    final pdf = pw.Document();
    final is58 = paperSize == '58mm';
    final pageFormat = is58 ? PdfPageFormat.roll57 : PdfPageFormat.roll80;
    final margin = is58 ? 4.0 : 8.0;
    final titleSize = is58 ? 13.0 : 16.0;
    final bodySize = is58 ? 8.0 : 9.5;
    final totalSize = is58 ? 11.5 : 14.0;

    pw.ThemeData? theme;
    try {
      final baseFont = await PdfGoogleFonts.robotoRegular();
      final boldFont = await PdfGoogleFonts.robotoBold();
      final sinhalaFont = await PdfGoogleFonts.notoSansSinhalaRegular();
      final sinhalaBold = await PdfGoogleFonts.notoSansSinhalaBold();
      theme = pw.ThemeData.withFont(
        base: baseFont,
        bold: boldFont,
        fontFallback: [sinhalaFont, sinhalaBold],
      );
    } catch (e) {
      debugPrint("PdfGoogleFonts note: $e");
    }

    pw.ImageProvider? logoImage;
    if (user?.shopLogo != null && user!.shopLogo!.isNotEmpty) {
      try {
        logoImage = await networkImage(user.shopLogo!);
      } catch (e) {
        debugPrint("Logo Error: $e");
      }
    }

    pdf.addPage(
      pw.Page(
        pageFormat: pageFormat,
        margin: pw.EdgeInsets.all(margin),
        theme: theme,
        build: (pw.Context context) {
          return pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              // --- HEADER ---
              if (logoImage != null)
                pw.Center(
                  child: pw.Image(logoImage, width: is58 ? 35 : 45, height: is58 ? 35 : 45),
                ),

              pw.Center(
                child: pw.Text(
                  user?.shopName ?? "POS Podda Store",
                  style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: titleSize),
                  textAlign: pw.TextAlign.center,
                ),
              ),

              if (user?.shopAddress != null)
                pw.Center(
                  child: pw.Text(
                    user!.shopAddress!,
                    style: pw.TextStyle(fontSize: bodySize - 1),
                    textAlign: pw.TextAlign.center,
                  ),
                ),

              if (user?.shopMobile != null)
                pw.Center(
                  child: pw.Text(
                    "Tel: ${user!.shopMobile}",
                    style: pw.TextStyle(fontSize: bodySize - 1),
                    textAlign: pw.TextAlign.center,
                  ),
                ),

              if (user != null && user.isVatRegistered) ...[
                pw.SizedBox(height: 4),
                pw.Center(
                  child: pw.Text(
                    "TAX INVOICE",
                    style: pw.TextStyle(fontSize: titleSize - 2, fontWeight: pw.FontWeight.bold),
                  ),
                ),
                if (user.vatNumber != null && user.vatNumber!.isNotEmpty)
                  pw.Center(
                    child: pw.Text(
                      "VAT Reg No: ${user.vatNumber}",
                      style: pw.TextStyle(fontSize: bodySize - 1, fontWeight: pw.FontWeight.bold),
                    ),
                  ),
                pw.SizedBox(height: 2),
              ] else if (user != null && user.vatNumber != null && user.vatNumber!.isNotEmpty) ...[
                pw.SizedBox(height: 2),
                pw.Center(
                  child: pw.Text(
                    "Reg No: ${user.vatNumber}",
                    style: pw.TextStyle(fontSize: bodySize - 1, fontWeight: pw.FontWeight.bold),
                  ),
                ),
                pw.SizedBox(height: 2),
              ],
              pw.SizedBox(height: 3),
              pw.Center(
                child: pw.Text(
                  "Bill #: ${_currentSale.id}",
                  style: pw.TextStyle(fontSize: bodySize - 1, fontWeight: pw.FontWeight.bold),
                ),
              ),
              pw.Center(
                child: pw.Text(
                  DateFormat('yyyy-MM-dd HH:mm').format(_currentSale.timestamp),
                  style: pw.TextStyle(fontSize: bodySize - 1),
                ),
              ),
              pw.Divider(thickness: 0.5),

              // --- ITEMS ---
              ..._currentSale.items.map((item) => pw.Container(
                    margin: const pw.EdgeInsets.symmetric(vertical: 1.5),
                    child: pw.Column(
                      crossAxisAlignment: pw.CrossAxisAlignment.start,
                      children: [
                        pw.Row(
                          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: pw.CrossAxisAlignment.start,
                          children: [
                            pw.Expanded(
                              child: pw.Text(
                                "${item.quantity} x ${item.productName}",
                                style: pw.TextStyle(fontSize: bodySize),
                              ),
                            ),
                            pw.Text(
                              item.subTotal.toStringAsFixed(2),
                              style: pw.TextStyle(fontSize: bodySize),
                            ),
                          ],
                        ),
                        if (item.description != null && item.description!.isNotEmpty)
                          pw.Padding(
                            padding: const pw.EdgeInsets.only(left: 8),
                            child: pw.Text(
                              item.description!,
                              style: pw.TextStyle(
                                fontSize: bodySize - 1.5,
                                fontStyle: pw.FontStyle.italic,
                                color: PdfColors.grey700,
                              ),
                            ),
                          ),
                      ],
                    ),
                  )),

              pw.Divider(thickness: 0.5),

              // --- TOTALS ---
              if (user != null && user.isVatRegistered) ...[
                // IIFE to calculate variables inside the list literal
                () {
                  final vatRate = user.vatPercentage;
                  
                  double taxableTotalInc = 0;
                  double exemptTotal = 0;
                  for (var item in _currentSale.items) {
                    if (item.isTaxable) {
                      taxableTotalInc += item.subTotal;
                    } else {
                      exemptTotal += item.subTotal;
                    }
                  }
                  
                  final taxableBase = taxableTotalInc / (1 + (vatRate / 100));
                  final vatAmount = taxableTotalInc - taxableBase;
                  
                  return pw.Column(
                    children: [
                      if (exemptTotal > 0)
                        pw.Row(
                          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                          children: [
                            pw.Text("Exempt Items Total:", style: pw.TextStyle(fontSize: bodySize - 1)),
                            pw.Text("Rs. ${exemptTotal.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 1)),
                          ],
                        ),
                      if (taxableTotalInc > 0) ...[
                        pw.Row(
                          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                          children: [
                            pw.Text("Taxable Base:", style: pw.TextStyle(fontSize: bodySize - 1)),
                            pw.Text("Rs. ${taxableBase.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 1)),
                          ],
                        ),
                        pw.Row(
                          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                          children: [
                            pw.Text("VAT (${vatRate.toStringAsFixed(0)}%):", style: pw.TextStyle(fontSize: bodySize - 1)),
                            pw.Text("Rs. ${vatAmount.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 1)),
                          ],
                        ),
                      ],
                      pw.Divider(thickness: 0.5),
                      pw.Row(
                        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                        children: [
                          pw.Text("TOTAL (Inc. VAT)", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: totalSize - 2)),
                          pw.Text("Rs. ${_currentSale.totalAmount.toStringAsFixed(2)}", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: totalSize)),
                        ],
                      ),
                    ]
                  );
                }(),
              ] else ...[
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text("TOTAL", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: totalSize - 2)),
                    pw.Text("Rs. ${_currentSale.totalAmount.toStringAsFixed(2)}", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: totalSize)),
                  ],
                ),
              ],

              // Payment Method Info
              pw.SizedBox(height: 3),
              pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Text("Payment Method:", style: pw.TextStyle(fontSize: bodySize - 1.5)),
                  pw.Text(_currentSale.paymentMethod, style: pw.TextStyle(fontSize: bodySize - 1.5)),
                ],
              ),

              if (_currentSale.paymentMethod == 'CASH') ...[
                pw.SizedBox(height: 2),
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text("Cash Tendered:", style: pw.TextStyle(fontSize: bodySize - 1.5)),
                    pw.Text("Rs. ${_currentSale.cashTendered.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 1.5)),
                  ],
                ),
                pw.Row(
                  mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                  children: [
                    pw.Text("Change Due:", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: bodySize)),
                    pw.Text("Rs. ${_currentSale.changeDue.toStringAsFixed(2)}", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: bodySize)),
                  ],
                ),
              ],

              if (_currentSale.paymentMethod == 'SPLIT' && _currentSale.splitPayments != null) ...[
                pw.SizedBox(height: 2),
                if ((_currentSale.splitPayments!['CASH'] ?? 0) > 0)
                  pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Text("  • Cash:", style: pw.TextStyle(fontSize: bodySize - 2)),
                      pw.Text("Rs. ${_currentSale.splitPayments!['CASH']!.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 2)),
                    ],
                  ),
                if ((_currentSale.splitPayments!['CARD'] ?? 0) > 0)
                  pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Text("  • Card:", style: pw.TextStyle(fontSize: bodySize - 2)),
                      pw.Text("Rs. ${_currentSale.splitPayments!['CARD']!.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 2)),
                    ],
                  ),
                if ((_currentSale.splitPayments!['CREDIT'] ?? 0) > 0)
                  pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Text("  • Credit:", style: pw.TextStyle(fontSize: bodySize - 2)),
                      pw.Text("Rs. ${_currentSale.splitPayments!['CREDIT']!.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 2)),
                    ],
                  ),
                if (_currentSale.changeDue > 0) ...[
                  pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Text("Cash Handed:", style: pw.TextStyle(fontSize: bodySize - 2)),
                      pw.Text("Rs. ${_currentSale.cashTendered.toStringAsFixed(2)}", style: pw.TextStyle(fontSize: bodySize - 2)),
                    ],
                  ),
                  pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Text("Change Due:", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: bodySize)),
                      pw.Text("Rs. ${_currentSale.changeDue.toStringAsFixed(2)}", style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: bodySize)),
                    ],
                  ),
                ],
              ],

              if (_currentSale.paymentMethod == 'CREDIT')
                pw.Center(
                  child: pw.Text(
                    "(CREDIT SALE - UNPAID)",
                    style: pw.TextStyle(fontSize: bodySize - 1.5, fontWeight: pw.FontWeight.bold),
                  ),
                ),

              // --- RECEIPT BARCODE (Code128 for verification & returns) ---
              pw.SizedBox(height: 6),
              pw.Center(
                child: pw.BarcodeWidget(
                  barcode: pw.Barcode.code128(),
                  data: _currentSale.id,
                  width: is58 ? 130 : 160,
                  height: 32,
                  drawText: true,
                  textStyle: pw.TextStyle(fontSize: 7),
                ),
              ),
              pw.SizedBox(height: 6),

              // --- FOOTER ---
              if (user?.invoiceFooterMessage != null)
                pw.Center(
                  child: pw.Text(
                    user!.invoiceFooterMessage!,
                    style: pw.TextStyle(fontSize: bodySize - 1, fontStyle: pw.FontStyle.italic),
                    textAlign: pw.TextAlign.center,
                  ),
                ),

              if (user?.invoiceContactInfo != null) ...[
                pw.SizedBox(height: 2),
                pw.Center(
                  child: pw.Text(
                    user!.invoiceContactInfo!,
                    style: pw.TextStyle(fontSize: bodySize - 1.5),
                    textAlign: pw.TextAlign.center,
                  ),
                ),
              ],

              pw.SizedBox(height: 6),
              pw.Center(
                child: pw.Text(
                  "Powered by POS Podda",
                  style: pw.TextStyle(fontSize: bodySize - 3, color: PdfColors.grey),
                ),
              ),
            ],
          );
        },
      ),
    );
    return pdf;
  }
}

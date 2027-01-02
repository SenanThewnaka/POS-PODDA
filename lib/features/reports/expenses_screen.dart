import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:sme_buddy/features/reports/expense_model.dart';
import 'package:sme_buddy/features/reports/expense_repository.dart';
import 'package:sme_buddy/features/reports/profit_repository.dart';
import 'package:sme_buddy/utils/glass_card.dart';
import 'package:sme_buddy/utils/glass_scaffold.dart';

class ExpensesScreen extends ConsumerStatefulWidget {
  const ExpensesScreen({super.key});

  @override
  ConsumerState<ExpensesScreen> createState() => _ExpensesScreenState();
}

class _ExpensesScreenState extends ConsumerState<ExpensesScreen> {
  String _period = 'This Month'; // 'Today' | 'Last 7 Days' | 'This Month' | 'All Time'
  String _categoryFilter = 'All';

  IconData _categoryIcon(String category) {
    switch (category) {
      case 'Rent':
        return Icons.home_work_outlined;
      case 'Utilities':
        return Icons.bolt_outlined;
      case 'Salaries':
        return Icons.people_outline;
      case 'Transport':
        return Icons.local_shipping_outlined;
      case 'Packaging':
        return Icons.inventory_2_outlined;
      case 'Maintenance':
        return Icons.build_outlined;
      case 'Marketing':
        return Icons.campaign_outlined;
      default:
        return Icons.receipt_long_outlined;
    }
  }

  List<ExpenseModel> _filterExpenses(List<ExpenseModel> all) {
    final now = DateTime.now();
    DateTime? start;
    if (_period == 'Today') {
      start = DateTime(now.year, now.month, now.day);
    } else if (_period == 'Last 7 Days') {
      start = DateTime(now.year, now.month, now.day).subtract(const Duration(days: 6));
    } else if (_period == 'This Month') {
      start = DateTime(now.year, now.month, 1);
    }

    return all.where((e) {
      final matchesPeriod = start == null || !e.date.isBefore(start);
      final matchesCat = _categoryFilter == 'All' || e.category == _categoryFilter;
      return matchesPeriod && matchesCat;
    }).toList();
  }

  void _showAddExpenseSheet(BuildContext context) {
    final titleCtrl = TextEditingController();
    final amountCtrl = TextEditingController();
    final notesCtrl = TextEditingController();
    String selectedCategory = ExpenseCategories.all.first;
    String selectedMethod = 'CASH';
    DateTime selectedDate = DateTime.now();
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          final bg = isDark ? const Color(0xFF1C1C1E) : Colors.white;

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
                          "Record Business Expense",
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
                    TextField(
                      controller: titleCtrl,
                      decoration: const InputDecoration(
                        labelText: "Expense Title",
                        hintText: "e.g., Shop Rent, Electricity Bill",
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: amountCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(
                        labelText: "Amount (Rs.)",
                        prefixText: "Rs. ",
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      "Category",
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
                      children: ExpenseCategories.all.map((cat) {
                        final selected = selectedCategory == cat;
                        return ChoiceChip(
                          label: Text(cat, style: const TextStyle(fontSize: 12)),
                          selected: selected,
                          onSelected: (_) => setSheetState(() => selectedCategory = cat),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Expanded(
                          child: DropdownButtonFormField<String>(
                            value: selectedMethod,
                            decoration: const InputDecoration(labelText: "Payment Method"),
                            items: const [
                              DropdownMenuItem(value: 'CASH', child: Text("Cash")),
                              DropdownMenuItem(value: 'BANK', child: Text("Bank Transfer")),
                              DropdownMenuItem(value: 'CARD', child: Text("Card")),
                            ],
                            onChanged: (v) {
                              if (v != null) setSheetState(() => selectedMethod = v);
                            },
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: InkWell(
                            onTap: () async {
                              final picked = await showDatePicker(
                                context: ctx,
                                initialDate: selectedDate,
                                firstDate: DateTime(2020),
                                lastDate: DateTime.now(),
                              );
                              if (picked != null) {
                                setSheetState(() => selectedDate = picked);
                              }
                            },
                            child: InputDecorator(
                              decoration: const InputDecoration(labelText: "Date"),
                              child: Text(DateFormat('MMM d, yyyy').format(selectedDate)),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: notesCtrl,
                      decoration: const InputDecoration(
                        labelText: "Notes (Optional)",
                        hintText: "Invoice ref or details",
                      ),
                    ),
                    const SizedBox(height: 18),
                    ElevatedButton(
                      onPressed: isSaving
                          ? null
                          : () async {
                              final title = titleCtrl.text.trim();
                              final amt = double.tryParse(amountCtrl.text.trim()) ?? 0.0;
                              if (title.isEmpty || amt <= 0) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text("Please enter a valid title and amount."),
                                    backgroundColor: Colors.redAccent,
                                  ),
                                );
                                return;
                              }
                              setSheetState(() => isSaving = true);
                              try {
                                await ref.read(expenseRepositoryProvider).addExpense(
                                      ExpenseModel(
                                        id: '',
                                        title: title,
                                        category: selectedCategory,
                                        amount: amt,
                                        paymentMethod: selectedMethod,
                                        date: selectedDate,
                                        notes: notesCtrl.text.trim().isEmpty ? null : notesCtrl.text.trim(),
                                      ),
                                    );
                                ref.invalidate(profitSummaryProvider);
                                if (mounted) {
                                  Navigator.pop(sheetCtx);
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(
                                      content: Text("Expense recorded!"),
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
                          : const Text("Save Expense"),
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
    final expensesAsync = ref.watch(expensesStreamProvider);

    return GlassScaffold(
      appBar: AppBar(
        title: const Text("Business Expenses", style: TextStyle(fontWeight: FontWeight.bold)),
        backgroundColor: Colors.transparent,
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: FilledButton.icon(
              onPressed: () => _showAddExpenseSheet(context),
              icon: const Icon(Icons.add, size: 18),
              label: const Text("Add"),
            ),
          ),
        ],
      ),
      body: expensesAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => Center(child: Text("Error loading expenses: $err")),
        data: (allExpenses) {
          final filtered = _filterExpenses(allExpenses);
          final total = filtered.fold<double>(0.0, (sum, e) => sum + e.amount);

          final Map<String, double> byCat = {};
          for (final e in filtered) {
            byCat[e.category] = (byCat[e.category] ?? 0.0) + e.amount;
          }
          final topCats = byCat.entries.toList()..sort((a, b) => b.value.compareTo(a.value));

          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 100),
            children: [
              // Hero Summary Card
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFF4F46E5), Color(0xFF7C3AED)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      "Total Expenses ($_period)",
                      style: const TextStyle(color: Colors.white70, fontSize: 13, fontWeight: FontWeight.w500),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      "Rs. ${NumberFormat('#,##0.00').format(total)}",
                      style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold),
                    ),
                    if (topCats.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: topCats.take(3).map((entry) {
                          return Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              "${entry.key}: Rs. ${NumberFormat('#,##0').format(entry.value)}",
                              style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
                            ),
                          );
                        }).toList(),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Period Filter Chips
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: ['Today', 'Last 7 Days', 'This Month', 'All Time'].map((p) {
                    final selected = _period == p;
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(p),
                        selected: selected,
                        onSelected: (_) => setState(() => _period = p),
                      ),
                    );
                  }).toList(),
                ),
              ),
              const SizedBox(height: 8),

              // Category Filter Chips
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: ['All', ...ExpenseCategories.all].map((c) {
                    final selected = _categoryFilter == c;
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: FilterChip(
                        label: Text(c, style: const TextStyle(fontSize: 12)),
                        selected: selected,
                        onSelected: (_) => setState(() => _categoryFilter = c),
                      ),
                    );
                  }).toList(),
                ),
              ),
              const SizedBox(height: 16),

              if (filtered.isEmpty)
                GlassCard(
                  padding: const EdgeInsets.all(32),
                  child: Column(
                    children: [
                      Icon(Icons.receipt_long_outlined, size: 48, color: isDark ? Colors.white38 : Colors.black26),
                      const SizedBox(height: 12),
                      Text(
                        "No expenses recorded for this period.",
                        style: TextStyle(color: isDark ? Colors.white60 : Colors.black54),
                      ),
                    ],
                  ),
                )
              else
                ...filtered.map((expense) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: GlassCard(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        borderRadius: 16,
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: const Color(0xFF6366F1).withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Icon(_categoryIcon(expense.category), color: const Color(0xFF6366F1), size: 20),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    expense.title,
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 14,
                                      color: isDark ? Colors.white : const Color(0xFF111827),
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    "${expense.category} • ${DateFormat('MMM d, yyyy').format(expense.date)} • ${expense.paymentMethod}",
                                    style: TextStyle(fontSize: 12, color: isDark ? Colors.white54 : Colors.black54),
                                  ),
                                ],
                              ),
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  "Rs. ${NumberFormat('#,##0.00').format(expense.amount)}",
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Colors.redAccent),
                                ),
                                IconButton(
                                  icon: Icon(Icons.delete_outline, size: 18, color: isDark ? Colors.white38 : Colors.black38),
                                  padding: EdgeInsets.zero,
                                  constraints: const BoxConstraints(),
                                  tooltip: "Delete Expense",
                                  onPressed: () async {
                                    final confirm = await showDialog<bool>(
                                      context: context,
                                      builder: (dCtx) => AlertDialog(
                                        title: const Text("Delete Expense?"),
                                        content: Text("Remove '${expense.title}' (Rs. ${expense.amount.toStringAsFixed(2)})?"),
                                        actions: [
                                          TextButton(onPressed: () => Navigator.pop(dCtx, false), child: const Text("Cancel")),
                                          TextButton(
                                            onPressed: () => Navigator.pop(dCtx, true),
                                            child: const Text("Delete", style: TextStyle(color: Colors.redAccent)),
                                          ),
                                        ],
                                      ),
                                    );
                                    if (confirm == true) {
                                      await ref.read(expenseRepositoryProvider).deleteExpense(expense.id);
                                      ref.invalidate(profitSummaryProvider);
                                    }
                                  },
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    )),
            ],
          );
        },
      ),
    );
  }
}

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:sme_buddy/features/users/user_repository.dart';
import 'package:sme_buddy/features/users/user_model.dart';
import 'package:sme_buddy/features/reports/sale_model.dart';
import 'package:sme_buddy/features/reports/expense_model.dart';
import 'package:sme_buddy/features/shifts/shift_model.dart';

class ProductProfitItem {
  final String productId;
  final String productName;
  final double quantitySold;
  final double revenue;
  final double cost;
  final double profit;
  final double marginPercent;

  ProductProfitItem({
    required this.productId,
    required this.productName,
    required this.quantitySold,
    required this.revenue,
    required this.cost,
    required this.profit,
    required this.marginPercent,
  });
}

class ProfitSummary {
  final double totalRevenue;
  final double totalCOGS;
  final double grossProfit;
  final double grossMarginPercent;
  final double operatingExpenses;
  final double shiftPayouts;
  final double standaloneExpenses;
  final double totalRefunds;
  final double netProfit;
  final double netMarginPercent;
  final int transactionCount;
  final List<ProductProfitItem> topProducts;

  ProfitSummary({
    required this.totalRevenue,
    required this.totalCOGS,
    required this.grossProfit,
    required this.grossMarginPercent,
    required this.operatingExpenses,
    this.shiftPayouts = 0.0,
    this.standaloneExpenses = 0.0,
    this.totalRefunds = 0.0,
    required this.netProfit,
    required this.netMarginPercent,
    required this.transactionCount,
    required this.topProducts,
  });

  factory ProfitSummary.empty() {
    return ProfitSummary(
      totalRevenue: 0,
      totalCOGS: 0,
      grossProfit: 0,
      grossMarginPercent: 0,
      operatingExpenses: 0,
      netProfit: 0,
      netMarginPercent: 0,
      transactionCount: 0,
      topProducts: [],
    );
  }
}

final profitRepositoryProvider = Provider<ProfitRepository>((ref) {
  final userProfile = ref.watch(userProfileProvider).value;
  if (userProfile == null) {
    throw Exception("ProfitRepository accessed without user profile");
  }
  return ProfitRepository(userProfile);
});

final profitSummaryProvider =
    FutureProvider.family.autoDispose<ProfitSummary, DateTimeRange>((ref, range) {
  return ref.watch(profitRepositoryProvider).getProfitSummary(range.start, range.end);
});

class ProfitRepository {
  final UserModel currentUser;

  ProfitRepository(this.currentUser);

  CollectionReference get _salesCollection => FirebaseFirestore.instance
      .collection('shops')
      .doc(currentUser.shopId)
      .collection('sales');

  CollectionReference get _shiftsCollection => FirebaseFirestore.instance
      .collection('shops')
      .doc(currentUser.shopId)
      .collection('shifts');

  CollectionReference get _expensesCollection => FirebaseFirestore.instance
      .collection('shops')
      .doc(currentUser.shopId)
      .collection('expenses');

  Future<ProfitSummary> getProfitSummary(DateTime start, DateTime end) async {
    // 1. Fetch sales in date range
    final salesSnap = await _salesCollection
        .where('timestamp', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
        .where('timestamp', isLessThanOrEqualTo: Timestamp.fromDate(end))
        .get();

    double totalRev = 0.0;
    double totalCost = 0.0;
    double totalRefunds = 0.0;
    int validTxCount = 0;
    final Map<String, _ProductAccumulator> productMap = {};

    for (final doc in salesSnap.docs) {
      final sale = Sale.fromMap(doc.data() as Map<String, dynamic>);
      if (sale.isVoided) {
        totalRefunds += sale.totalAmount;
        continue;
      }

      validTxCount++;
      totalRev += sale.netAmount;
      totalRefunds += sale.refundedAmount;

      for (final item in sale.items) {
        final returnedQty = sale.returnedQuantityFor(item.productId);
        final netQty = (item.quantity - returnedQty).clamp(0.0, double.infinity);
        if (netQty <= 0.0001) continue;

        final lineRev = netQty * item.unitPrice;
        final lineCost = netQty * item.costPrice;
        totalCost += lineCost;

        final acc = productMap.putIfAbsent(
          item.productId,
          () => _ProductAccumulator(productId: item.productId, productName: item.productName),
        );
        acc.quantity += netQty;
        acc.revenue += lineRev;
        acc.cost += lineCost;
      }
    }

    // 2. Fetch shifts in date range to calculate shift cash payouts
    double shiftPayouts = 0.0;
    try {
      final shiftsSnap = await _shiftsCollection
          .where('openedAt', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
          .where('openedAt', isLessThanOrEqualTo: Timestamp.fromDate(end))
          .get();

      for (final doc in shiftsSnap.docs) {
        final shift = ShiftModel.fromMap(doc.data() as Map<String, dynamic>);
        shiftPayouts += shift.cashOutTotal;
      }
    } catch (_) {
      // Fallback if index or shift query fails
    }

    // 3. Fetch standalone business expenses in date range
    double standaloneExpenses = 0.0;
    try {
      final expSnap = await _expensesCollection
          .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
          .where('date', isLessThanOrEqualTo: Timestamp.fromDate(end))
          .get();

      for (final doc in expSnap.docs) {
        final exp = ExpenseModel.fromMap(doc.data() as Map<String, dynamic>, id: doc.id);
        standaloneExpenses += exp.amount;
      }
    } catch (_) {
      // Fallback if expenses collection query fails
    }

    final totalExpenses = shiftPayouts + standaloneExpenses;
    final grossProfit = totalRev - totalCost;
    final grossMargin = totalRev > 0 ? (grossProfit / totalRev) * 100 : 0.0;
    final netProfit = grossProfit - totalExpenses;
    final netMargin = totalRev > 0 ? (netProfit / totalRev) * 100 : 0.0;

    final List<ProductProfitItem> productList = productMap.values.map((p) {
      final pProfit = p.revenue - p.cost;
      final pMargin = p.revenue > 0 ? (pProfit / p.revenue) * 100 : 0.0;
      return ProductProfitItem(
        productId: p.productId,
        productName: p.productName,
        quantitySold: p.quantity,
        revenue: p.revenue,
        cost: p.cost,
        profit: pProfit,
        marginPercent: pMargin,
      );
    }).toList();

    // Sort by most profitable
    productList.sort((a, b) => b.profit.compareTo(a.profit));

    return ProfitSummary(
      totalRevenue: totalRev,
      totalCOGS: totalCost,
      grossProfit: grossProfit,
      grossMarginPercent: grossMargin,
      operatingExpenses: totalExpenses,
      shiftPayouts: shiftPayouts,
      standaloneExpenses: standaloneExpenses,
      totalRefunds: totalRefunds,
      netProfit: netProfit,
      netMarginPercent: netMargin,
      transactionCount: validTxCount,
      topProducts: productList,
    );
  }
}

class _ProductAccumulator {
  final String productId;
  final String productName;
  double quantity = 0.0;
  double revenue = 0.0;
  double cost = 0.0;

  _ProductAccumulator({required this.productId, required this.productName});
}

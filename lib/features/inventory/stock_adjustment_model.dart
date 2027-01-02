import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:sme_buddy/features/inventory/product_model.dart';
import 'package:sme_buddy/features/inventory/stock_batch_model.dart';

class StockAdjustmentReasons {
  static const List<String> all = [
    'Damaged',
    'Expired',
    'Shrinkage / Theft',
    'Stocktake Count',
    'Internal Use',
    'Other',
  ];
}

class StockAdjustment {
  final String id;
  final String productId;
  final String productName;
  final String? batchId;
  final double quantityChange;
  final double previousStock;
  final double newStock;
  final String reason;
  final String? notes;
  final double costImpact;
  final DateTime adjustedAt;
  final String? adjustedById;
  final String? adjustedByName;

  StockAdjustment({
    required this.id,
    required this.productId,
    required this.productName,
    this.batchId,
    required this.quantityChange,
    required this.previousStock,
    required this.newStock,
    required this.reason,
    this.notes,
    this.costImpact = 0.0,
    required this.adjustedAt,
    this.adjustedById,
    this.adjustedByName,
  });

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'productId': productId,
      'productName': productName,
      'batchId': batchId,
      'quantityChange': quantityChange,
      'previousStock': previousStock,
      'newStock': newStock,
      'reason': reason,
      'notes': notes,
      'costImpact': costImpact,
      'adjustedAt': Timestamp.fromDate(adjustedAt),
      'adjustedById': adjustedById,
      'adjustedByName': adjustedByName,
    };
  }

  factory StockAdjustment.fromMap(Map<String, dynamic> map, {String? id}) {
    DateTime parseDate(dynamic val) {
      if (val is Timestamp) return val.toDate();
      if (val is int) return DateTime.fromMillisecondsSinceEpoch(val);
      if (val is String) return DateTime.tryParse(val) ?? DateTime.now();
      return DateTime.now();
    }

    return StockAdjustment(
      id: id ?? map['id'] ?? '',
      productId: map['productId'] ?? '',
      productName: map['productName'] ?? '',
      batchId: map['batchId'],
      quantityChange: (map['quantityChange'] ?? 0.0).toDouble(),
      previousStock: (map['previousStock'] ?? 0.0).toDouble(),
      newStock: (map['newStock'] ?? 0.0).toDouble(),
      reason: map['reason'] ?? 'Other',
      notes: map['notes'],
      costImpact: (map['costImpact'] ?? 0.0).toDouble(),
      adjustedAt: parseDate(map['adjustedAt']),
      adjustedById: map['adjustedById'],
      adjustedByName: map['adjustedByName'],
    );
  }
}

class ExpiringBatchInfo {
  final Product product;
  final StockBatch batch;
  final int daysUntilExpiry;

  ExpiringBatchInfo({
    required this.product,
    required this.batch,
    required this.daysUntilExpiry,
  });

  bool get isExpired => daysUntilExpiry < 0;
}
